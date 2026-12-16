from django.contrib.auth import get_user_model

from ..models import AdvancementRule, Match, Stage, Tournament
from ..services.registration import register_team
from ..services.results import submit_game_result

User = get_user_model()
S, R = Stage.Format, AdvancementRule.Outcome


def make_organizer(name="org"):
  return User.objects.create_user(name, password="pw")


def roster(team_idx, starters=5, subs=0):
  return [
    {"user_id": str(10000 + team_idx * 10 + j), "zone_id": "2001", "ign": f"P{team_idx}-{j}",
     "is_substitute": j >= starters, "is_captain": j == 0}
    for j in range(starters + subs)
  ]


def make_tournament(organizer, n_teams, max_teams=32):
  """Teams get seeds 1..n in registration order, so results are deterministic."""
  t = Tournament.objects.create(organizer=organizer, name="Cup", max_teams=max_teams)
  for i in range(n_teams):
    entry = register_team(t, sq_id=f"SQ{i + 1}", name=f"Team {i + 1}", players=roster(i))
    entry.seed = i + 1
    entry.save(update_fields=["seed"])
  return t


def add_stage(t, fmt, best_of=1, groups=1):
  order = t.stages.count() + 1
  return Stage.objects.create(tournament=t, order=order, name=f"Stage {order}",
                              format=fmt, best_of=best_of, group_count=groups)


def add_rule(stage, outcome, rank_from, rank_to=None, to=None):
  return AdvancementRule.objects.create(from_stage=stage, rank_from=rank_from,
                                        rank_to=rank_to, outcome=outcome, to_stage=to)


def lowest_seed(match):
  return min((match.team_a, match.team_b), key=lambda e: e.seed)


def play(match, winner, drop=0):
  """Plays a whole series. drop=1 makes the loser take one game (BO3 goes 2-1)."""
  loser = match.team_b if winner.pk == match.team_a_id else match.team_a
  need = match.best_of // 2 + 1
  for n, w in enumerate([loser] * drop + [winner] * need, start=1):
    submit_game_result(match, {"game_number": n, "winner": w})
  return Match.objects.get(pk=match.pk)


def playable(t, stage=None):
  qs = Match.objects.filter(
    stage__tournament=t, team_a__isnull=False, team_b__isnull=False,
    status__in=[Match.Status.SCHEDULED, Match.Status.LIVE],
  )
  if stage:
    qs = qs.filter(stage=stage)
  return qs.select_related("team_a", "team_b").order_by("stage__order", "round_number", "match_number")


def simulate(t, pick=lowest_seed, stage=None, drop=0, limit=500):
  for _ in range(limit):
    m = playable(t, stage).first()
    if m is None:
      return
    play(m, pick(m), drop)
  raise AssertionError("simulation did not terminate")