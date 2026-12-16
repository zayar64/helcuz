from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers, viewsets, generics, status
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
import functools

from .models import (
  Tournament,
  TournamentTeam,
  Stage,
  AdvancementRule,
  Match,
  GameScreenShot,
)
from .serializers import (
  TournamentWriteSerializer,
  TournamentDetailSerializer,
  StageWriteSerializer,
  AdvancementRuleSerializer,
  RegisterTeamSerializer,
  EntryDetailSerializer,
  GameResultSerializer,
  MatchSerializer,
  MatchScheduleSerializer,
)
from .services.registration import register_team
from .services.lifecycle import start_tournament, complete_tournament  # next step
from .services.results import submit_game_result  # next step


def convert_errors(fn):
  """Service layer raises Django ValidationError; the API should return a 400."""
  @functools.wraps(fn)
  def wrapper(*args, **kwargs):
    try:
      return fn(*args, **kwargs)
    except DjangoValidationError as e:
      raise serializers.ValidationError(e.messages)

  return wrapper


def require_draft(tournament):
  if tournament.status != Tournament.Status.DRAFT:
    raise serializers.ValidationError(
      "Tournament has started; this can no longer be edited."
    )


class OrganizerTournamentViewSet(viewsets.ModelViewSet):
  permission_classes = [IsAuthenticated]
  lookup_field = "slug"
  parser_classes = [MultiPartParser, FormParser, JSONParser]

  def get_queryset(self):
    return Tournament.objects.filter(organizer=self.request.user)

  def get_serializer_class(self):
    if self.action == "retrieve":
      return TournamentDetailSerializer
    return TournamentWriteSerializer

  def perform_create(self, serializer):
    serializer.save(organizer=self.request.user)

  def perform_destroy(self, instance):
    require_draft(instance)
    instance.delete()

  @action(detail=True, methods=["post"])
  @convert_errors
  def start(self, request, slug=None):
    tournament = self.get_object()
    require_draft(tournament)
    with transaction.atomic():
      start_tournament(tournament)  # validates setup, builds bracket, sets LIVE
    return Response(TournamentDetailSerializer(tournament).data)

  @action(detail=True, methods=["post"])
  @convert_errors
  def complete(self, request, slug=None):
    tournament = self.get_object()
    complete_tournament(tournament)
    return Response(TournamentDetailSerializer(tournament).data)


class OrganizerBaseView:
  permission_classes = [IsAuthenticated]

  def get_tournament(self):
    return get_object_or_404(
      Tournament, slug=self.kwargs["slug"], organizer=self.request.user
    )


class RegisterTeamView(OrganizerBaseView, APIView):
  def post(self, request, slug):
    tournament = self.get_tournament()
    s = RegisterTeamSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    entry = convert_errors(register_team)(tournament, **s.validated_data)
    return Response(EntryDetailSerializer(entry).data, status=status.HTTP_201_CREATED)


class EntryDeleteView(OrganizerBaseView, APIView):
  def delete(self, request, slug, entry_id):
    tournament = self.get_tournament()
    require_draft(tournament)
    get_object_or_404(TournamentTeam, id=entry_id, tournament=tournament).delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


class StageListCreateView(OrganizerBaseView, generics.ListCreateAPIView):
  serializer_class = StageWriteSerializer

  def get_queryset(self):
    return Stage.objects.filter(tournament=self.get_tournament())

  def perform_create(self, serializer):
    tournament = self.get_tournament()
    require_draft(tournament)
    serializer.save(tournament=tournament)


class StageDetailView(OrganizerBaseView, generics.RetrieveUpdateDestroyAPIView):
  serializer_class = StageWriteSerializer
  lookup_url_kwarg = "stage_id"

  def get_queryset(self):
    return Stage.objects.filter(tournament=self.get_tournament())

  def perform_update(self, serializer):
    require_draft(self.get_tournament())
    serializer.save()

  def perform_destroy(self, instance):
    require_draft(self.get_tournament())
    instance.delete()


class AdvancementRuleCreateView(OrganizerBaseView, generics.CreateAPIView):
  serializer_class = AdvancementRuleSerializer

  def perform_create(self, serializer):
    tournament = self.get_tournament()
    require_draft(tournament)
    stages = Stage.objects.filter(tournament=tournament)
    data = serializer.validated_data
    # both stages must belong to THIS organizer's tournament
    if data["from_stage"] not in stages or (
      data.get("to_stage") and data["to_stage"] not in stages
    ):
      raise serializers.ValidationError("Stage does not belong to this tournament.")
    serializer.save()


class AdvancementRuleDeleteView(OrganizerBaseView, generics.DestroyAPIView):
  lookup_url_kwarg = "rule_id"

  def get_queryset(self):
    return AdvancementRule.objects.filter(from_stage__tournament=self.get_tournament())

  def perform_destroy(self, instance):
    require_draft(self.get_tournament())
    instance.delete()


class OrganizerMatchListView(OrganizerBaseView, generics.ListAPIView):
  """Every fixture of one of the organizer's own tournaments (drafts included)."""

  serializer_class = MatchSerializer

  def get_queryset(self):
    qs = (
      Match.objects.filter(stage__tournament=self.get_tournament())
      .select_related("stage", "team_a__team", "team_b__team")
      .prefetch_related("games__screenshots")
    )
    for param, field in (
      ("stage", "stage_id"),
      ("group", "group_id"),
      ("bracket", "bracket"),
      ("status", "status"),
    ):
      value = self.request.query_params.get(param)
      if value:
        qs = qs.filter(**{field: value})
    return qs


class OrganizerMatchDetailView(OrganizerBaseView, generics.UpdateAPIView):
  """Only the kickoff time is organizer-editable; scores go through /games/."""

  serializer_class = MatchScheduleSerializer
  lookup_url_kwarg = "match_id"
  http_method_names = ["patch", "put", "options", "head"]

  def get_queryset(self):
    return Match.objects.filter(stage__tournament=self.get_tournament())

  def perform_update(self, serializer):
    scheduled_at = serializer.validated_data.get("scheduled_at")
    serializer.save(
      status=Match.Status.SCHEDULED if scheduled_at else serializer.instance.status
    )


class SubmitGameResultView(APIView):
  permission_classes = [IsAuthenticated]
  parser_classes = [MultiPartParser, FormParser, JSONParser]

  def post(self, request, match_id):
    match = get_object_or_404(
      Match,
      id=match_id,
      stage__tournament__organizer=request.user,
      stage__tournament__status=Tournament.Status.LIVE,
    )
    s = GameResultSerializer(data=request.data, context={"match": match})
    s.is_valid(raise_exception=True)
    match = convert_errors(submit_game_result)(match, s.validated_data)
    return Response(MatchSerializer(match).data, status=status.HTTP_201_CREATED)
