from django.shortcuts import get_object_or_404
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from .models import Tournament, Match
from .serializers import (
  TournamentListSerializer, TournamentDetailSerializer, MatchSerializer,
)

PUBLIC_STATUSES = (Tournament.Status.LIVE, Tournament.Status.COMPLETED)


class PublicTournamentViewSet(viewsets.ReadOnlyModelViewSet):
  authentication_classes = []          # anonymous only: no session/CSRF baggage
  permission_classes = [AllowAny]
  throttle_classes = [AnonRateThrottle]
  lookup_field = "slug"

  def get_queryset(self):
    qs = Tournament.objects.filter(status__in=PUBLIC_STATUSES)
    if self.action == "retrieve":
      qs = qs.prefetch_related(
        "entries__team",
        "entries__roster__player",
        "stages__advancement_rules",
        "stages__groups__standings__entry__team",
      )
    return qs

  def get_serializer_class(self):
    return TournamentDetailSerializer if self.action == "retrieve" else TournamentListSerializer

  @action(detail=True, methods=["get"])
  def matches(self, request, slug=None):
    tournament = self.get_object()  # 404 if draft/cancelled
    qs = (
      Match.objects.filter(stage__tournament=tournament)
      .select_related("team_a__team", "team_b__team")
      .prefetch_related("games__screenshots")
    )
    for param, field in (("stage", "stage_id"), ("group", "group_id"), ("status", "status")):
      value = request.query_params.get(param)
      if value:
        qs = qs.filter(**{field: value})
    return Response(MatchSerializer(qs, many=True, context={"request": request}).data)