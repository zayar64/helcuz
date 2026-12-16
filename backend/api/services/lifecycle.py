import random
from collections import Counter
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone
from ..models import AdvancementRule, Match, Stage, Tournament
from .brackets import (
  build_groups,
  build_single_elim_skeleton,
  fill_single_elim,
  fill_stage,
  build_skeleton
)
from .standings import find_rule

GROUPED = (Stage.Format.GROUP, Stage.Format.ROUND_ROBIN)


def _assign_seeds(entries):
  fixed = sorted((e for e in entries if e.seed), key=lambda e: e.seed)
  loose = [e for e in entries if not e.seed]
  random.shuffle(loose)
  ordered = fixed + loose
  for i, e in enumerate(ordered, start=1):
    e.seed = i
    e.save(update_fields=["seed", "updated_at"])
  return ordered


def _validate(tournament, entries, stages):
  if not 2 <= len(entries) <= tournament.max_teams:
    raise ValidationError(
      f"Need between 2 and {tournament.max_teams} teams (have {len(entries)})."
    )
  for e in entries:
    if sum(1 for p in e.roster.all() if not p.is_substitute) != 5:
      raise ValidationError(f"{e.team.name} needs 5 starting players.")
  if not stages:
    raise ValidationError("Add at least one stage.")

  first, rest = stages[0], stages[1:]
  if first.format in (Stage.Format.SINGLE_ELIM, Stage.Format.DOUBLE_ELIM) and rest:
    raise ValidationError("An elimination stage can't be followed by more stages.")
  if any(
    s.format not in (Stage.Format.SINGLE_ELIM, Stage.Format.DOUBLE_ELIM) for s in rest
  ):
    raise ValidationError("Only elimination stages can follow the first stage.")
  if first.format == Stage.Format.GROUP and len(entries) < 2 * first.group_count:
    raise ValidationError("Each group needs at least 2 teams.")


@transaction.atomic
def start_tournament(tournament):
  entries = list(tournament.entries.select_related("team").prefetch_related("roster"))
  stages = list(tournament.stages.order_by("order"))
  _validate(tournament, entries, stages)
  entries = _assign_seeds(entries)
  first, rest = stages[0], stages[1:]

  if first.format in (Stage.Format.SINGLE_ELIM, Stage.Format.DOUBLE_ELIM):
    build_skeleton(first, len(entries))
    fill_single_elim(first, entries)
  else:
    sizes = build_groups(first, entries)
    rules = list(first.advancement_rules.select_related("to_stage"))
    if rest and not rules:
      raise ValidationError(f"Add advancement rules to {first.name}.")
    counts = Counter()
    for size in sizes:
      for rank in range(1, size + 1):
        rule = find_rule(rules, rank) if rules else None
        if rule and rule.outcome != AdvancementRule.Outcome.ELIMINATED:
          counts[(rule.to_stage_id, rule.outcome)] += 1
    for stage in rest:
      up = counts[(stage.id, AdvancementRule.Outcome.UPPER)]
      low = counts[(stage.id, AdvancementRule.Outcome.LOWER)]
      if up < 2:
        raise ValidationError(f"{stage.name} must receive at least 2 upper-bracket teams.")
      build_skeleton(stage, up, low)

  tournament.mark_live()


def complete_tournament(tournament):
  if tournament.status != Tournament.Status.LIVE:
    raise ValidationError("Tournament is not live.")
  if (
    Match.objects.filter(stage__tournament=tournament)
    .exclude(status=Match.Status.COMPLETED)
    .exists()
  ):
    raise ValidationError("Unfinished matches remain.")
  tournament.status = Tournament.Status.COMPLETED
  tournament.completed_at = timezone.now()
  tournament.save(update_fields=["status", "completed_at", "updated_at"])
