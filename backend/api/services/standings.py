from collections import defaultdict
from django.core.exceptions import ValidationError
from ..models import AdvancementRule, Match, TournamentTeam
from .brackets import fill_single_elim, fill_stage

POINTS_PER_WIN = 1  # swap for a scoring function later (e.g. 2-0 = 3pts, 2-1 = 2/1)


def find_rule(rules, rank):
  hits = [r for r in rules if r.rank_from <= rank and (r.rank_to is None or rank <= r.rank_to)]
  if len(hits) != 1:
    raise ValidationError(f"Rank {rank} must match exactly one advancement rule (matched {len(hits)}).")
  return hits[0]


def recompute_group(group):
  """Rebuilds standings from completed matches: idempotent, so safe to re-run."""
  rows = {s.entry_id: s for s in group.standings.select_related("entry")}
  for s in rows.values():
    s.played = s.match_wins = s.match_losses = s.game_wins = s.game_losses = s.points = 0

  for m in group.matches.filter(status=Match.Status.COMPLETED).prefetch_related("games"):
    a, b = rows[m.team_a_id], rows[m.team_b_id]
    wa = sum(1 for g in m.games.all() if g.winner_id == m.team_a_id)
    wb = sum(1 for g in m.games.all() if g.winner_id == m.team_b_id)
    a.played += 1; b.played += 1
    a.game_wins += wa; a.game_losses += wb
    b.game_wins += wb; b.game_losses += wa
    win, lose = (a, b) if m.winner_id == m.team_a_id else (b, a)
    win.match_wins += 1; lose.match_losses += 1
    win.points += POINTS_PER_WIN

  ordered = sorted(rows.values(), key=lambda s: (
    -s.points, -(s.game_wins - s.game_losses), -s.game_wins, s.entry.seed or 9999))
  for rank, s in enumerate(ordered, start=1):
    s.rank = rank
  type(ordered[0]).objects.bulk_update(ordered, [
    "played", "match_wins", "match_losses", "game_wins", "game_losses", "points", "rank"])


def apply_advancement(stage):
  rules = list(stage.advancement_rules.select_related("to_stage"))
  if not rules:
    return
  routed = defaultdict(lambda: {"upper": [], "lower": []})
  for group in stage.groups.prefetch_related("standings__entry"):
    for s in group.standings.all():
      rule = find_rule(rules, s.rank)
      if rule.outcome == AdvancementRule.Outcome.ELIMINATED:
        TournamentTeam.objects.filter(pk=s.entry_id).update(active=False)
      else:
        s.group_name = group.name
        routed[rule.to_stage][rule.outcome].append(s)

  key = lambda s: (s.rank, -s.points, -(s.game_wins - s.game_losses), s.group_name)
  for to_stage, buckets in routed.items():
    fill_stage(
      to_stage,
      [s.entry for s in sorted(buckets["upper"], key=key)],
      [s.entry for s in sorted(buckets["lower"], key=key)],
    )