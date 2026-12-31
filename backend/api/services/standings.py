from collections import defaultdict
from fractions import Fraction
from django.core.exceptions import ValidationError
from ..models import AdvancementRule, Match, TournamentTeam
from .brackets import fill_single_elim, fill_stage

POINTS_PER_WIN = 1  # swap for a scoring function later (e.g. 2-0 = 3pts, 2-1 = 2/1)


def kd_ratio(standing):
  """Kills per death as an exact fraction; 0 deaths counts as 1, so K/0 = kills."""
  return Fraction(standing.kills, max(standing.deaths, 1))


def tiebreak_key(standing):
  """Points, game difference, game wins, then K/D; seed is only the last resort.

  Every term is negated so that plain sorted() puts the better team first.
  """
  return (
    -standing.points,
    -(standing.game_wins - standing.game_losses),
    -standing.game_wins,
    -kd_ratio(standing),
    standing.entry.seed or 9999,
  )


def find_rule(rules, rank):
  hits = [r for r in rules if r.rank_from <= rank and (r.rank_to is None or rank <= r.rank_to)]
  if len(hits) != 1:
    raise ValidationError(f"Rank {rank} must match exactly one advancement rule (matched {len(hits)}).")
  return hits[0]


def recompute_group(group):
  """Rebuilds standings from completed matches: idempotent, so safe to re-run."""
  rows = {s.entry_id: s for s in group.standings.select_related("entry")}
  for s in rows.values():
    s.played = s.match_wins = s.match_losses = 0
    s.game_wins = s.game_losses = s.points = 0
    s.kills = s.deaths = 0

  for m in group.matches.filter(status=Match.Status.COMPLETED).prefetch_related("games"):
    a, b = rows[m.team_a_id], rows[m.team_b_id]
    games = list(m.games.all())
    wa = sum(1 for g in games if g.winner_id == m.team_a_id)
    wb = sum(1 for g in games if g.winner_id == m.team_b_id)
    ka = sum(g.team_a_kills for g in games)
    kb = sum(g.team_b_kills for g in games)
    a.played += 1; b.played += 1
    a.game_wins += wa; a.game_losses += wb
    b.game_wins += wb; b.game_losses += wa
    a.kills += ka; a.deaths += kb
    b.kills += kb; b.deaths += ka
    win, lose = (a, b) if m.winner_id == m.team_a_id else (b, a)
    win.match_wins += 1; lose.match_losses += 1
    win.points += POINTS_PER_WIN

  ordered = sorted(rows.values(), key=tiebreak_key)
  for rank, s in enumerate(ordered, start=1):
    s.rank = rank
  type(ordered[0]).objects.bulk_update(ordered, [
    "played", "match_wins", "match_losses", "game_wins", "game_losses",
    "points", "kills", "deaths", "rank"])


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

  key = lambda s: (
    s.rank, -s.points, -(s.game_wins - s.game_losses), -kd_ratio(s), s.group_name)
  for to_stage, buckets in routed.items():
    fill_stage(
      to_stage,
      [s.entry for s in sorted(buckets["upper"], key=key)],
      [s.entry for s in sorted(buckets["lower"], key=key)],
    )