from django.core.exceptions import ValidationError
from django.test import TestCase

from api.models import Player, Team, Tournament, TournamentPlayer, TournamentTeam
from api.services.lifecycle import start_tournament
from api.services.registration import register_team
from api.tests.helpers import S, add_stage, make_organizer, make_tournament, roster


class RegistrationTests(TestCase):
  def setUp(self):
    self.org = make_organizer()
    self.t1 = Tournament.objects.create(organizer=self.org, name="A")
    self.t2 = Tournament.objects.create(organizer=self.org, name="B")

  def test_team_and_players_are_reused_across_tournaments(self):
    register_team(self.t1, "SQ9", "Old Name", players=roster(1))
    register_team(self.t2, "SQ9", "New Name", players=roster(1))
    self.assertEqual(Team.objects.filter(sq_id="SQ9").count(), 1)
    self.assertEqual(Team.objects.get(sq_id="SQ9").name, "New Name")
    self.assertEqual(TournamentTeam.objects.filter(team__sq_id="SQ9").count(), 2)
    self.assertEqual(Player.objects.count(), 5)

  def test_registering_twice_is_idempotent(self):
    register_team(self.t1, "SQ9", "Team", players=roster(1))
    register_team(self.t1, "SQ9", "Team", players=roster(1))
    self.assertEqual(self.t1.entries.count(), 1)
    self.assertEqual(TournamentPlayer.objects.filter(tournament=self.t1).count(), 5)

  def test_player_cannot_be_on_two_teams_in_one_tournament(self):
    register_team(self.t1, "SQ1", "One", players=roster(1))
    clash = roster(2)
    clash[0] = roster(1)[0]  # same user_id + zone_id as a player on team One
    with self.assertRaises(ValidationError):
      register_team(self.t1, "SQ2", "Two", players=clash)
    self.assertFalse(TournamentTeam.objects.filter(team__sq_id="SQ2").exists())  # rolled back

  def test_a_team_can_field_more_than_five_players(self):
    t = make_tournament(self.org, 2)
    add_stage(t, S.SINGLE_ELIM)
    entry = t.entries.first()
    register_team(
      t, entry.team.sq_id, entry.team.name, players=roster(0, size=7)
    )
    self.assertEqual(entry.roster.count(), 7)
    start_tournament(t)
    t.refresh_from_db()
    self.assertEqual(t.status, Tournament.Status.LIVE)

  def test_registration_closes_when_tournament_starts(self):
    t = make_tournament(self.org, 2)
    add_stage(t, S.SINGLE_ELIM)
    start_tournament(t)
    with self.assertRaises(ValidationError):
      register_team(t, "SQ99", "Late", players=roster(99))