from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from .models import (
  Tournament,
  Team,
  Player,
  TournamentTeam,
  TournamentPlayer,
  Stage,
  Group,
  GroupStanding,
  AdvancementRule,
  Match,
  Game,
  GameScreenShot,
)


# ================= PUBLIC (read-only) =================


class EntryMiniSerializer(serializers.ModelSerializer):
  """Slim team shape used inside matches and standings."""

  sq_id = serializers.CharField(source="team.sq_id")
  name = serializers.CharField(source="team.name")
  tag = serializers.CharField(source="team.tag")
  logo = serializers.ImageField(source="team.logo")

  class Meta:
    model = TournamentTeam
    fields = ["id", "sq_id", "name", "tag", "logo", "seed", "active"]


class RosterPlayerSerializer(serializers.ModelSerializer):
  ign = serializers.CharField(source="player.ign")
  real_name = serializers.CharField(source="player.real_name")
  photo = serializers.ImageField(source="player.photo")

  class Meta:
    model = TournamentPlayer
    fields = ["id", "ign", "real_name", "photo", "is_substitute", "is_captain"]


class EntryDetailSerializer(EntryMiniSerializer):
  roster = RosterPlayerSerializer(many=True, read_only=True)

  class Meta(EntryMiniSerializer.Meta):
    fields = EntryMiniSerializer.Meta.fields + ["roster"]


class GameScreenShotSerializer(serializers.ModelSerializer):
  class Meta:
    model = GameScreenShot
    fields = ["draft", "result"]


class GameSerializer(serializers.ModelSerializer):
  screenshots = GameScreenShotSerializer(many=True, read_only=True)

  class Meta:
    model = Game
    fields = [
      "id",
      "game_number",
      "winner",
      "duration_seconds",
      "team_a_kills",
      "team_b_kills",
      "team_a_blue_side",
      "screenshots",
    ]


class MatchSerializer(serializers.ModelSerializer):
  team_a = EntryMiniSerializer(read_only=True)
  team_b = EntryMiniSerializer(read_only=True)
  games = GameSerializer(many=True, read_only=True)
  score_a = serializers.SerializerMethodField()
  score_b = serializers.SerializerMethodField()

  class Meta:
    model = Match
    fields = [
      "id",
      "stage",
      "group",
      "bracket",
      "round_number",
      "match_number",
      "team_a",
      "team_b",
      "best_of",
      "status",
      "scheduled_at",
      "winner",
      "next_match_winner",
      "next_slot_winner",
      "next_match_loser",
      "next_slot_loser",
      "score_a",
      "score_b",
      "games",
    ]

  def _score(self, obj, team_id):
    # uses prefetched games, so no extra queries
    return sum(1 for g in obj.games.all() if g.winner_id and g.winner_id == team_id)

  def get_score_a(self, obj):
    return self._score(obj, obj.team_a_id)

  def get_score_b(self, obj):
    return self._score(obj, obj.team_b_id)


class GroupStandingSerializer(serializers.ModelSerializer):
  entry = EntryMiniSerializer(read_only=True)

  class Meta:
    model = GroupStanding
    fields = [
      "rank",
      "entry",
      "played",
      "match_wins",
      "match_losses",
      "game_wins",
      "game_losses",
      "points",
    ]


class GroupSerializer(serializers.ModelSerializer):
  standings = GroupStandingSerializer(many=True, read_only=True)

  class Meta:
    model = Group
    fields = ["id", "name", "standings"]


class AdvancementRuleSerializer(serializers.ModelSerializer):
  class Meta:
    model = AdvancementRule
    fields = ["id", "from_stage", "rank_from", "rank_to", "outcome", "to_stage"]

  def validate(self, attrs):
    # DRF doesn't call Model.clean(), so run it ourselves
    rule = AdvancementRule(**attrs)
    try:
      rule.clean()
    except DjangoValidationError as e:
      raise serializers.ValidationError(e.messages)
    return attrs


class StageSerializer(serializers.ModelSerializer):
  groups = GroupSerializer(many=True, read_only=True)
  advancement_rules = AdvancementRuleSerializer(many=True, read_only=True)

  class Meta:
    model = Stage
    fields = [
      "id",
      "order",
      "name",
      "format",
      "best_of",
      "group_count",
      "groups",
      "advancement_rules",
    ]


class TournamentListSerializer(serializers.ModelSerializer):
  team_count = serializers.IntegerField(source="entries.count", read_only=True)

  class Meta:
    model = Tournament
    fields = [
      "id",
      "slug",
      "name",
      "banner",
      "status",
      "scheduled_start",
      "started_at",
      "team_count",
    ]


class TournamentDetailSerializer(TournamentListSerializer):
  stages = StageSerializer(many=True, read_only=True)
  teams = EntryDetailSerializer(source="entries", many=True, read_only=True)

  class Meta(TournamentListSerializer.Meta):
    fields = TournamentListSerializer.Meta.fields + [
      "description",
      "default_best_of",
      "max_teams",
      "completed_at",
      "stages",
      "teams",
    ]


# ================= ORGANIZER (write) =================


class TournamentWriteSerializer(serializers.ModelSerializer):
  class Meta:
    model = Tournament
    fields = [
      "id",
      "slug",
      "name",
      "description",
      "banner",
      "default_best_of",
      "max_teams",
      "scheduled_start",
      "status",
    ]
    read_only_fields = [
      "id",
      "slug",
      "status",
    ]  # status changes via start/complete actions

  def validate_default_best_of(self, v):
    if v % 2 == 0:
      raise serializers.ValidationError("best_of must be odd.")
    return v


class StageWriteSerializer(serializers.ModelSerializer):
  class Meta:
    model = Stage
    fields = ["id", "order", "name", "format", "best_of", "group_count"]

  def validate_best_of(self, v):
    if v % 2 == 0:
      raise serializers.ValidationError("best_of must be odd.")
    return v


class MatchScheduleSerializer(serializers.ModelSerializer):
  class Meta:
    model = Match
    fields = ["scheduled_at"]

    def validate_scheduled_at(self, value):
      if value is not None and self.instance and self.instance.status in (
        Match.Status.COMPLETED,
      ):
        raise serializers.ValidationError("This match is already finished.")
      return value

class RegisterPlayerSerializer(serializers.Serializer):
  user_id = serializers.CharField(max_length=20)
  zone_id = serializers.CharField(max_length=10)
  ign = serializers.CharField(max_length=40)
  is_substitute = serializers.BooleanField(default=False)
  is_captain = serializers.BooleanField(default=False)


class RegisterTeamSerializer(serializers.Serializer):
  sq_id = serializers.CharField(max_length=20)
  name = serializers.CharField(max_length=80)
  tag = serializers.CharField(
    max_length=6, required=False, allow_blank=True, default=""
  )
  players = RegisterPlayerSerializer(many=True)

  def validate_players(self, players):
    starters = [p for p in players if not p["is_substitute"]]
    if len(starters) != 5:
      raise serializers.ValidationError("A team needs exactly 5 starting players.")
    if len(players) - len(starters) > 2:  # adjust to your rules
      raise serializers.ValidationError("At most 2 substitutes.")
    if sum(p["is_captain"] for p in players) > 1:
      raise serializers.ValidationError("Only one captain allowed.")
    keys = [(p["user_id"], p["zone_id"]) for p in players]
    if len(keys) != len(set(keys)):
      raise serializers.ValidationError("Duplicate player (same user ID + zone ID).")
    return players


class GameResultSerializer(serializers.ModelSerializer):
  """Organizer submits a game result; the service then recomputes match winner + advances bracket."""

  draft = serializers.ImageField(write_only=True, required=False)
  result = serializers.ImageField(write_only=True, required=False)

  class Meta:
    model = Game
    fields = [
      "game_number",
      "winner",
      "duration_seconds",
      "team_a_kills",
      "team_b_kills",
      "team_a_blue_side",
      "draft",
      "result",
    ]

  def validate(self, attrs):
    match = self.context["match"]
    winner = attrs.get("winner")
    if winner and winner.id not in (match.team_a_id, match.team_b_id):
      raise serializers.ValidationError(
        {"winner": "Winner must be one of the two teams in this match."}
      )
    if attrs["game_number"] > match.best_of:
      raise serializers.ValidationError(
        {"game_number": "Exceeds best_of for this match."}
      )
    return attrs
