import random
from collections import Counter

from django.core.exceptions import ValidationError
from django.db.models import Sum
from django.test import TestCase

from api.models import GroupStanding, Match, Tournament, TournamentPlayer
from api.services.lifecycle import start_tournament
from api.services.results import submit_game_result
from api.tests.helpers import (
  R,
  S,
  add_rule,
  add_stage,
  lowest_seed,
  make_organizer,
  make_tournament,
  playable,
  simulate,
)

Status = Match.Status


class SingleElimTests(TestCase):
  def setUp(self):
    self.org = make_organizer()

  def start(self, n, **stage_kw):
    t = make_tournament(self.org, n)
    stage = add_stage(t, S.SINGLE_ELIM, **stage_kw)
    start_tournament(t)
    return t, stage

  def test_shape_and_seeding(self):
    t, stage = self.start(8)
    self.assertEqual(stage.matches.count(), 7)
    r1 = (
      stage.matches.filter(round_number=1)
      .order_by("match_number")
      .select_related("team_a", "team_b")
    )
    self.assertEqual(
      [(m.team_a.seed, m.team_b.seed) for m in r1], [(1, 8), (4, 5), (2, 7), (3, 6)]
    )
    t.refresh_from_db()
    self.assertEqual(t.status, Tournament.Status.LIVE)
    self.assertIsNotNone(t.started_at)

  def test_favourites_win_and_tournament_completes(self):
    t, stage = self.start(8)
    simulate(t)
    t.refresh_from_db()
    self.assertEqual(t.status, Tournament.Status.COMPLETED)
    self.assertIsNotNone(t.completed_at)
    self.assertEqual(stage.matches.get(round_number=3).winner.seed, 1)
    self.assertEqual(
      list(t.entries.filter(active=True).values_list("seed", flat=True)), [1]
    )

  def test_underdogs_winning_everything(self):
    t, stage = self.start(8)
    simulate(t, pick=lambda m: max((m.team_a, m.team_b), key=lambda e: e.seed))
    self.assertEqual(stage.matches.get(round_number=3).winner.seed, 8)

  def test_byes_advance_without_games(self):
    t, stage = self.start(6)
    byes = list(stage.matches.filter(round_number=1, status=Status.COMPLETED))
    self.assertEqual(sorted(m.winner.seed for m in byes), [1, 2])
    self.assertTrue(all(m.games.count() == 0 for m in byes))
    r2 = stage.matches.filter(round_number=2).order_by("match_number")
    self.assertEqual([m.team_a.seed for m in r2], [1, 2])  # already waiting
    simulate(t)
    t.refresh_from_db()
    self.assertEqual(t.status, Tournament.Status.COMPLETED)
    self.assertEqual(stage.matches.get(round_number=3).winner.seed, 1)


class MatchFlowTests(TestCase):
  def setUp(self):
    self.t = make_tournament(make_organizer(), 4)
    self.stage = add_stage(self.t, S.SINGLE_ELIM, best_of=3)
    start_tournament(self.t)

  def test_best_of_three_lifecycle(self):
    m = self.stage.matches.get(round_number=1, match_number=1)
    a, b = m.team_a, m.team_b
    submit_game_result(m, {"game_number": 1, "winner": b})
    m.refresh_from_db()
    self.assertEqual((m.status, m.winner_id), (Status.LIVE, None))

    with self.assertRaises(ValidationError):  # skipped game 2
      submit_game_result(m, {"game_number": 3, "winner": a})

    submit_game_result(m, {"game_number": 2, "winner": a})
    m.refresh_from_db()
    self.assertEqual(m.status, Status.LIVE)  # 1-1
    submit_game_result(m, {"game_number": 3, "winner": a})
    m.refresh_from_db()
    self.assertEqual((m.status, m.winner_id), (Status.COMPLETED, a.pk))

    with self.assertRaises(ValidationError):  # already finished
      submit_game_result(m, {"game_number": 4, "winner": a})
    self.assertEqual(Match.objects.get(pk=m.next_match_winner_id).team_a_id, a.pk)

  def test_cannot_play_a_match_whose_teams_are_undecided(self):
    final = self.stage.matches.get(round_number=2)
    with self.assertRaises(ValidationError):
      submit_game_result(
        final, {"game_number": 1, "winner": self.stage.matches.first().team_a}
      )


class GroupStageTests(TestCase):
  def setUp(self):
    self.org = make_organizer()

  def test_random_draw_and_fixtures(self):
    t = make_tournament(self.org, 8)
    stage = add_stage(t, S.ROUND_ROBIN, groups=2)
    start_tournament(t)
    drawn = {
      g.name: [s.entry.seed for s in g.standings.select_related("entry")]
      for g in stage.groups.all()
    }
    # every team lands in exactly one group, and the groups are balanced
    self.assertEqual(sorted(sum(drawn.values(), [])), [1, 2, 3, 4, 5, 6, 7, 8])
    self.assertEqual(
      sorted(len(seeds) for seeds in drawn.values()), [4, 4]
    )
    self.assertEqual(stage.matches.count(), 12)

  def test_standings_and_group_only_completion(self):
    t = make_tournament(self.org, 4)
    stage = add_stage(t, S.ROUND_ROBIN)
    start_tournament(t)
    simulate(t)
    rows = list(
      GroupStanding.objects.filter(group__stage=stage)
      .select_related("entry")
      .order_by("rank")
    )
    self.assertEqual([r.entry.seed for r in rows], [1, 2, 3, 4])
    self.assertEqual([r.points for r in rows], [3, 2, 1, 0])
    self.assertEqual([r.match_wins for r in rows], [3, 2, 1, 0])
    t.refresh_from_db()
    self.assertEqual(t.status, Tournament.Status.COMPLETED)

  def test_kills_and_deaths_break_a_three_way_tie(self):
    """A 1-1 cycle falls through points, game difference and game wins to K/D."""
    t = make_tournament(self.org, 3)
    stage = add_stage(t, S.ROUND_ROBIN)
    start_tournament(t)
    # frozenset(seeds) -> (winner seed, {seed: kills}) so each team goes 1-1.
    script = {
      frozenset([1, 2]): (2, {1: 20, 2: 10}),
      frozenset([1, 3]): (3, {1: 10, 3: 30}),
      frozenset([2, 3]): (1, {2: 15, 3: 25}),
    }
    for _ in range(3):
      m = playable(t).first()
      self.assertIsNotNone(m)
      winner_seed, kills = script[frozenset([m.team_a.seed, m.team_b.seed])]
      winner = m.team_a if m.team_a.seed == winner_seed else m.team_b
      submit_game_result(m, {
        "game_number": 1,
        "winner": winner,
        "team_a_kills": kills[m.team_a.seed],
        "team_b_kills": kills[m.team_b.seed],
      })
    rows = list(
      GroupStanding.objects.filter(group__stage=stage)
      .select_related("entry")
      .order_by("rank")
    )
    self.assertEqual([r.points for r in rows], [1, 1, 1])
    self.assertEqual([r.game_wins for r in rows], [1, 1, 1])
    self.assertEqual(
      [(r.kills, r.deaths) for r in rows], [(55, 25), (30, 40), (25, 45)])
    self.assertEqual([r.entry.seed for r in rows], [3, 1, 2])

  def test_best_of_three_totals_balance(self):
    t = make_tournament(self.org, 4)
    stage = add_stage(t, S.ROUND_ROBIN, best_of=3)
    start_tournament(t)
    simulate(t, drop=1)  # every match finishes 2-1
    agg = GroupStanding.objects.filter(group__stage=stage).aggregate(
      gw=Sum("game_wins"),
      gl=Sum("game_losses"),
      mw=Sum("match_wins"),
      ml=Sum("match_losses"),
    )
    self.assertEqual((agg["gw"], agg["gl"]), (18, 18))
    self.assertEqual((agg["mw"], agg["ml"]), (6, 6))


class GroupsIntoPlayoffsTests(TestCase):
  def setUp(self):
    self.org = make_organizer()

  def test_groups_into_single_elim(self):
    t = make_tournament(self.org, 8)
    groups = add_stage(t, S.ROUND_ROBIN, groups=2)
    playoffs = add_stage(t, S.SINGLE_ELIM)
    add_rule(groups, R.UPPER, 1, 2, playoffs)
    add_rule(groups, R.ELIMINATED, 3)
    start_tournament(t)

    self.assertEqual(playoffs.matches.count(), 3)  # skeleton exists from day one
    self.assertFalse(playoffs.matches.filter(team_a__isnull=False).exists())

    simulate(t, stage=groups)
    ranks = {
      s.entry.seed: (s.group.name, s.rank)
      for s in GroupStanding.objects.filter(group__stage=groups).select_related(
        "entry", "group"
      )
    }
    advance = {seed for seed, (_, rank) in ranks.items() if rank <= 2}
    r1 = (
      playoffs.matches.filter(round_number=1)
      .order_by("match_number")
      .select_related("team_a", "team_b")
    )
    # the draw is random, so check the pairing shape: a group winner meets the
    # runner-up of the other group
    for m in r1:
      (ga, ra), (gb, rb) = ranks[m.team_a.seed], ranks[m.team_b.seed]
      self.assertEqual(sorted((ra, rb)), [1, 2])
      self.assertNotEqual(ga, gb)
    self.assertEqual(
      sorted(t.entries.filter(active=False).values_list("seed", flat=True)),
      sorted(set(ranks) - advance),
    )

    simulate(t)
    t.refresh_from_db()
    self.assertEqual(t.status, Tournament.Status.COMPLETED)
    self.assertIn(playoffs.matches.get(round_number=2).winner.seed, advance)

  def test_groups_into_double_elim_upper_and_lower(self):
    t = make_tournament(self.org, 8)
    groups = add_stage(t, S.ROUND_ROBIN, groups=2)
    playoffs = add_stage(t, S.DOUBLE_ELIM)
    add_rule(groups, R.UPPER, 1, 2, playoffs)
    add_rule(groups, R.LOWER, 3, 3, playoffs)
    add_rule(groups, R.ELIMINATED, 4)
    start_tournament(t)
    self.assertEqual(playoffs.matches.count(), 8)

    simulate(t, stage=groups)
    ranks = {
      s.entry.seed: (s.group.name, s.rank)
      for s in GroupStanding.objects.filter(group__stage=groups).select_related(
        "entry", "group"
      )
    }
    ub = playoffs.matches.filter(bracket=Match.Bracket.UPPER, round_number=1).order_by(
      "match_number"
    )
    for m in ub:
      (ga, ra), (gb, rb) = ranks[m.team_a.seed], ranks[m.team_b.seed]
      self.assertEqual(sorted((ra, rb)), [1, 2])
      self.assertNotEqual(ga, gb)
    lb = list(
      playoffs.matches.filter(bracket=Match.Bracket.LOWER, round_number=1).order_by(
        "match_number"
      )
    )
    # 3rd placers wait for an upper loser
    self.assertEqual(
      sorted(m.team_a.seed for m in lb),
      sorted(seed for seed, (_, rank) in ranks.items() if rank == 3),
    )
    self.assertTrue(all(m.team_b_id is None for m in lb))
    self.assertEqual(
      sorted(t.entries.filter(active=False).values_list("seed", flat=True)),
      sorted(seed for seed, (_, rank) in ranks.items() if rank == 4),
    )

    simulate(t)
    t.refresh_from_db()
    self.assertEqual(t.status, Tournament.Status.COMPLETED)
    self.assertEqual(
      Match.objects.filter(stage__tournament=t).count(), 20
    )  # 12 group + 8 playoff
    self.assertEqual(
      playoffs.matches.get(bracket=Match.Bracket.GRAND_FINAL).winner.seed, 1
    )


class DoubleElimTests(TestCase):
  def setUp(self):
    self.org = make_organizer()

  def start(self, n):
    t = make_tournament(self.org, n)
    stage = add_stage(t, S.DOUBLE_ELIM)
    start_tournament(t)
    return t, stage

  def test_four_team_flow(self):
    t, stage = self.start(4)
    self.assertEqual(stage.matches.count(), 6)
    simulate(t)
    gf = stage.matches.get(bracket=Match.Bracket.GRAND_FINAL)
    self.assertEqual((gf.team_a.seed, gf.team_b.seed, gf.winner.seed), (1, 2, 1))
    t.refresh_from_db()
    self.assertEqual(t.status, Tournament.Status.COMPLETED)
    self.assertEqual(
      list(t.entries.filter(active=True).values_list("seed", flat=True)), [1]
    )

  def test_grand_final_inherits_stage_best_of(self):
    t = make_tournament(self.org, 4)
    stage = add_stage(t, S.DOUBLE_ELIM, best_of=3)
    start_tournament(t)
    gf = stage.matches.get(bracket=Match.Bracket.GRAND_FINAL)
    self.assertEqual(gf.best_of, 3)

  def test_grand_final_best_of_override(self):
    t = make_tournament(self.org, 4)
    stage = add_stage(t, S.DOUBLE_ELIM, best_of=3)
    stage.grand_final_best_of = 5
    stage.save()
    start_tournament(t)
    gf = stage.matches.get(bracket=Match.Bracket.GRAND_FINAL)
    self.assertEqual(gf.best_of, 5)
    self.assertEqual(
      set(stage.matches.exclude(pk=gf.pk).values_list("best_of", flat=True)), {3}
    )
    simulate(t, stage=stage)
    gf = Match.objects.get(pk=gf.pk)
    self.assertEqual(gf.status, Match.Status.COMPLETED)
    self.assertEqual(gf.games.count(), 3)  # favourites sweep a BO5 3-0

  def test_graph_wiring_has_no_slot_collisions(self):
    for n in (4, 8, 16):
      _, stage = self.start(n)
      matches = list(stage.matches.all())
      self.assertEqual(len(matches), 2 * n - 2, n)
      feeds = []
      for m in matches:
        if m.next_match_winner_id:
          feeds.append((m.next_match_winner_id, m.next_slot_winner))
        if m.next_match_loser_id:
          feeds.append((m.next_match_loser_id, m.next_slot_loser))
      self.assertEqual(len(feeds), len(set(feeds)), f"slot collision with {n} teams")
      self.assertEqual(
        [m for m in matches if not m.next_match_winner_id][0].bracket,
        Match.Bracket.GRAND_FINAL,
      )
      self.assertEqual(sum(1 for m in matches if not m.next_match_winner_id), 1)
      # every upper-bracket match drops its loser somewhere; nothing else does
      for m in matches:
        self.assertEqual(
          bool(m.next_match_loser_id), m.bracket == Match.Bracket.UPPER, (n, m)
        )

  def test_random_results_always_finish_cleanly(self):
    for seed in range(10):
      rng = random.Random(seed)
      t, stage = self.start(8)
      simulate(t, pick=lambda m: rng.choice([m.team_a, m.team_b]))
      t.refresh_from_db()
      self.assertEqual(t.status, Tournament.Status.COMPLETED, seed)
      self.assertFalse(stage.matches.exclude(status=Status.COMPLETED).exists(), seed)
      self.assertEqual(stage.matches.count(), 14)

      active = list(t.entries.filter(active=True))
      self.assertEqual(len(active), 1, seed)
      gf = stage.matches.get(bracket=Match.Bracket.GRAND_FINAL)
      self.assertEqual(gf.winner_id, active[0].pk, seed)

      losses = Counter()
      for m in stage.matches.all():
        losses[m.team_b_id if m.winner_id == m.team_a_id else m.team_a_id] += 1
      self.assertTrue(all(v <= 2 for v in losses.values()), seed)


class StartValidationTests(TestCase):
  def setUp(self):
    self.org = make_organizer()

  def assert_rejected(self, t):
    with self.assertRaises(ValidationError):
      start_tournament(t)
    t.refresh_from_db()
    self.assertEqual(t.status, Tournament.Status.DRAFT)
    self.assertFalse(Match.objects.filter(stage__tournament=t).exists())

  def test_too_few_teams(self):
    t = make_tournament(self.org, 1)
    add_stage(t, S.SINGLE_ELIM)
    self.assert_rejected(t)

  def test_too_many_teams(self):
    t = make_tournament(self.org, 6, max_teams=4)
    add_stage(t, S.SINGLE_ELIM)
    self.assert_rejected(t)

  def test_incomplete_roster(self):
    t = make_tournament(self.org, 4)
    add_stage(t, S.SINGLE_ELIM)
    TournamentPlayer.objects.filter(tournament=t).first().delete()
    self.assert_rejected(t)

  def test_no_stages(self):
    self.assert_rejected(make_tournament(self.org, 4))

  def test_double_elim_needs_power_of_two(self):
    t = make_tournament(self.org, 6)
    add_stage(t, S.DOUBLE_ELIM)
    self.assert_rejected(t)

  def test_group_followed_by_stage_without_rules(self):
    t = make_tournament(self.org, 4)
    add_stage(t, S.ROUND_ROBIN)
    add_stage(t, S.SINGLE_ELIM)
    self.assert_rejected(t)

  def test_rules_leave_a_rank_uncovered(self):
    t = make_tournament(self.org, 4)
    groups, playoffs = add_stage(t, S.ROUND_ROBIN), add_stage(t, S.SINGLE_ELIM)
    add_rule(groups, R.UPPER, 1, 2, playoffs)  # ranks 3-4 have no rule
    self.assert_rejected(t)

  def test_rules_send_fewer_than_two_upper_teams(self):
    t = make_tournament(self.org, 4)
    groups, playoffs = add_stage(t, S.ROUND_ROBIN), add_stage(t, S.SINGLE_ELIM)
    add_rule(groups, R.UPPER, 1, 1, playoffs)
    add_rule(groups, R.ELIMINATED, 2)
    self.assert_rejected(t)
