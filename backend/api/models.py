import uuid
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone
from django.utils.text import slugify


class TimeStamped(models.Model):
  created_at = models.DateTimeField(auto_now_add=True)
  updated_at = models.DateTimeField(auto_now=True)

  class Meta:
    abstract = True


class Tournament(TimeStamped):
  class Status(models.TextChoices):
    DRAFT = "draft", "Draft"  # organizer editing, hidden
    LIVE = "live", "Live"  # public can view, rosters locked
    COMPLETED = "completed", "Completed"
    CANCELLED = "cancelled", "Cancelled"

  id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
  organizer = models.ForeignKey(
    settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="tournaments"
  )
  name = models.CharField(max_length=120)
  slug = models.SlugField(max_length=140, unique=True, blank=True)
  description = models.TextField(blank=True)
  banner = models.ImageField(upload_to="tournaments/", blank=True)
  default_best_of = models.PositiveSmallIntegerField(default=3)  # BO1/3/5/7
  max_teams = models.PositiveSmallIntegerField(default=8)
  status = models.CharField(
    max_length=12, choices=Status.choices, default=Status.DRAFT, db_index=True
  )
  scheduled_start = models.DateTimeField(null=True, blank=True)
  started_at = models.DateTimeField(null=True, blank=True)
  completed_at = models.DateTimeField(null=True, blank=True)

  class Meta:
    ordering = ["-created_at"]

  def __str__(self):
    return self.name

  def save(self, *args, **kwargs):
    if not self.slug:
      base = slugify(self.name)[:120]
      self.slug = f"{base}-{uuid.uuid4().hex[:6]}"
    super().save(*args, **kwargs)

  @property
  def is_public(self):
    return self.status in (self.Status.LIVE, self.Status.COMPLETED)

  @property
  def rosters_locked(self):
    return self.status != self.Status.DRAFT

  def mark_live(self):
    self.status = self.Status.LIVE
    self.started_at = timezone.now()
    self.save(update_fields=["status", "started_at", "updated_at"])


# ---------- Global identity ----------
class Team(TimeStamped):
  sq_id = models.CharField("MLBB squad ID", max_length=20, unique=True)
  name = models.CharField(max_length=80)  # latest known name
  tag = models.CharField(max_length=6, blank=True)
  logo = models.ImageField(upload_to="teams/", blank=True)


class Player(TimeStamped):
  game_id = models.CharField(max_length=20)
  zone_id = models.CharField(max_length=10)
  ign = models.CharField(max_length=40)  # latest known IGN
  real_name = models.CharField(max_length=80, blank=True)
  photo = models.ImageField(upload_to="players/", blank=True)

  class Meta:
    constraints = [
      models.UniqueConstraint(
        fields=["game_id", "zone_id"], name="uniq_mlbb_account"
      )
    ]


# ---------- Per-tournament entries ----------
class TournamentTeam(TimeStamped):
  id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
  tournament = models.ForeignKey(
    Tournament, on_delete=models.CASCADE, related_name="entries"
  )
  team = models.ForeignKey(Team, on_delete=models.PROTECT, related_name="entries")

  seed = models.PositiveSmallIntegerField(null=True, blank=True)
  active = models.BooleanField(default=True)

  class Meta:
    ordering = ["seed"]
    constraints = [
      models.UniqueConstraint(
        fields=["tournament", "team"], name="uniq_team_per_tournament"
      )
    ]


class TournamentPlayer(TimeStamped):
  tournament = models.ForeignKey(
    Tournament, on_delete=models.CASCADE, related_name="roster_entries"
  )
  entry = models.ForeignKey(
    TournamentTeam, on_delete=models.CASCADE, related_name="roster"
  )
  player = models.ForeignKey(Player, on_delete=models.PROTECT, related_name="entries")
  is_substitute = models.BooleanField(default=False)
  is_captain = models.BooleanField(default=False)

  class Meta:
    constraints = [
      # a player can only be on one team per tournament
      models.UniqueConstraint(
        fields=["tournament", "player"], name="uniq_player_per_tournament"
      ),
      models.UniqueConstraint(
        fields=["entry"],
        condition=models.Q(is_captain=True),
        name="one_captain_per_entry",
      ),
    ]


# ---------- Stages, groups, advancement ----------
class Stage(TimeStamped):
  class Format(models.TextChoices):
    GROUP = "group", "Group stage (round robin)"
    ROUND_ROBIN = "round_robin", "Round robin"
    SINGLE_ELIM = "single_elim", "Single elimination"
    DOUBLE_ELIM = "double_elim", "Double elimination"

  tournament = models.ForeignKey(
    Tournament, on_delete=models.CASCADE, related_name="stages"
  )
  order = models.PositiveSmallIntegerField()
  name = models.CharField(max_length=60)
  format = models.CharField(max_length=20, choices=Format.choices)
  best_of = models.PositiveSmallIntegerField(default=3)
  group_count = models.PositiveSmallIntegerField(default=1)  # used by GROUP

  class Meta:
    ordering = ["order"]
    unique_together = [("tournament", "order")]


class Group(TimeStamped):
  stage = models.ForeignKey(Stage, on_delete=models.CASCADE, related_name="groups")
  name = models.CharField(max_length=30)  # "Group A"

  class Meta:
    unique_together = [("stage", "name")]


class GroupStanding(TimeStamped):
  group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="standings")
  entry = models.ForeignKey(
    TournamentTeam, on_delete=models.CASCADE, related_name="standings"
  )
  played = models.PositiveSmallIntegerField(default=0)
  match_wins = models.PositiveSmallIntegerField(default=0)
  match_losses = models.PositiveSmallIntegerField(default=0)
  game_wins = models.PositiveSmallIntegerField(default=0)
  game_losses = models.PositiveSmallIntegerField(default=0)
  points = models.SmallIntegerField(default=0)
  rank = models.PositiveSmallIntegerField(null=True, blank=True)

  class Meta:
    unique_together = [("group", "entry")]
    ordering = ["group", "rank"]


class AdvancementRule(TimeStamped):
  """Applied to EVERY group in from_stage: ranks rank_from..rank_to go to `outcome`."""

  class Outcome(models.TextChoices):
    UPPER = "upper", "Advance to upper bracket"
    LOWER = "lower", "Advance to lower bracket"
    ELIMINATED = "eliminated", "Eliminated"

  from_stage = models.ForeignKey(
    Stage, on_delete=models.CASCADE, related_name="advancement_rules"
  )
  rank_from = models.PositiveSmallIntegerField()
  rank_to = models.PositiveSmallIntegerField(
    null=True, blank=True
  )  # null = "and below"
  outcome = models.CharField(max_length=12, choices=Outcome.choices)
  to_stage = models.ForeignKey(
    Stage,
    null=True,
    blank=True,
    on_delete=models.CASCADE,
    related_name="incoming_rules",
  )

  def clean(self):
    if self.outcome != self.Outcome.ELIMINATED and not self.to_stage_id:
      raise ValidationError("to_stage is required unless eliminated.")
    if (
      self.outcome == self.Outcome.LOWER
      and self.to_stage.format != Stage.Format.DOUBLE_ELIM
    ):
      raise ValidationError("Lower bracket needs a double-elimination stage.")
    if self.rank_to and self.rank_to < self.rank_from:
      raise ValidationError("rank_to must be >= rank_from.")


class Match(TimeStamped):
  class Status(models.TextChoices):
    PENDING = "pending", "Waiting for teams"
    SCHEDULED = "scheduled", "Scheduled"
    LIVE = "live", "In progress"
    COMPLETED = "completed", "Completed"

  class Bracket(models.TextChoices):
    UPPER = "upper", "Upper / main"
    LOWER = "lower", "Lower"
    GRAND_FINAL = "grand_final", "Grand final"

  id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
  stage = models.ForeignKey(Stage, on_delete=models.CASCADE, related_name="matches")
  group = models.ForeignKey(
    Group, null=True, blank=True, on_delete=models.CASCADE, related_name="matches"
  )
  bracket = models.CharField(
    max_length=12, choices=Bracket.choices, default=Bracket.UPPER
  )
  round_number = models.PositiveSmallIntegerField()
  match_number = models.PositiveSmallIntegerField()  # position within the round

  team_a = models.ForeignKey(
    TournamentTeam, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
  )
  team_b = models.ForeignKey(
    TournamentTeam, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
  )

  status = models.CharField(
    max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True
  )
  scheduled_at = models.DateTimeField(null=True, blank=True)
  best_of = models.PositiveSmallIntegerField(default=3)
  winner = models.ForeignKey(
    TournamentTeam,
    null=True,
    blank=True,
    on_delete=models.SET_NULL,
    related_name="matches_won",
  )

  # Bracket graph: where the winner / loser goes next, and into which slot.
  SLOT_CHOICES = [("a", "Team A"), ("b", "Team B")]
  next_match_winner = models.ForeignKey(
    "self",
    null=True,
    blank=True,
    on_delete=models.SET_NULL,
    related_name="feeders_winner",
  )
  next_slot_winner = models.CharField(max_length=1, choices=SLOT_CHOICES, blank=True)
  next_match_loser = models.ForeignKey(
    "self",
    null=True,
    blank=True,
    on_delete=models.SET_NULL,
    related_name="feeders_loser",
  )
  next_slot_loser = models.CharField(max_length=1, choices=SLOT_CHOICES, blank=True)

  class Meta:
    ordering = ["stage", "bracket", "round_number", "match_number"]
    verbose_name_plural = "matches"
    constraints = [
      models.UniqueConstraint(
        fields=["stage", "bracket", "round_number", "match_number"],
        condition=models.Q(group__isnull=True),
        name="uniq_match_position_bracket",
      ),
      models.UniqueConstraint(
        fields=["group", "round_number", "match_number"],
        condition=models.Q(group__isnull=False),
        name="uniq_match_position_group",
      ),
    ]

  def clean(self):
    if self.team_a_id and self.team_a_id == self.team_b_id:
      raise ValidationError("A team cannot play itself.")
    if self.best_of % 2 == 0:
      raise ValidationError("best_of must be odd.")

  def __str__(self):
    return f"R{self.round_number} M{self.match_number}"


class Game(TimeStamped):
  """One map within a match (game 1, 2, 3 of a BO3). Source of truth for results."""

  match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name="games")
  game_number = models.PositiveSmallIntegerField()
  winner = models.ForeignKey(
    TournamentTeam,
    null=True,
    blank=True,
    on_delete=models.SET_NULL,
    related_name="games_won",
  )
  duration_seconds = models.PositiveIntegerField(null=True, blank=True)
  team_a_kills = models.PositiveSmallIntegerField(default=0)
  team_b_kills = models.PositiveSmallIntegerField(default=0)
  team_a_blue_side = models.BooleanField(default=True)

  class Meta:
    ordering = ["match", "game_number"]
    unique_together = [("match", "game_number")]


class GameScreenShot(TimeStamped):
  game = models.ForeignKey(
    Game, on_delete=models.CASCADE, related_name="screenshots"
  )
  draft = models.ImageField(upload_to="games/screenshots/draft", blank=True)
  result = models.ImageField(upload_to="games/screenshots/result", blank=True)
