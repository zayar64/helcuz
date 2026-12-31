from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from api.models import Tournament
from api.services.lifecycle import start_tournament
from api.tests.helpers import S, add_stage, make_organizer, make_tournament


def rows(res):
  body = res.json()
  return body["results"] if isinstance(body, dict) else body


class PublicApiTests(TestCase):
  def setUp(self):
    self.client = APIClient()
    self.org = make_organizer()

  def live(self, n):
    t = make_tournament(self.org, n)
    add_stage(t, S.SINGLE_ELIM, best_of=3)
    start_tournament(t)
    return t

  def test_drafts_are_hidden(self):
    t = make_tournament(self.org, 2)
    self.assertEqual(rows(self.client.get(reverse("public-tournament-list"))), [])
    self.assertEqual(
      self.client.get(
        reverse("public-tournament-detail", kwargs={"slug": t.slug})
      ).status_code,
      404,
    )

  def test_live_tournament_is_public_and_read_only(self):
    t = self.live(4)
    url = reverse("public-tournament-detail", kwargs={"slug": t.slug})
    body = self.client.get(url).json()
    self.assertEqual(body["status"], "live")
    self.assertEqual((len(body["teams"]), len(body["stages"])), (4, 1))
    self.assertEqual(
      len(
        self.client.get(
          reverse("public-tournament-matches", kwargs={"slug": t.slug})
        ).json()
      ),
      3,
    )
    self.assertEqual(self.client.post(url, {}).status_code, 405)

  def test_public_queries_do_not_grow_with_team_count(self):
    def count(url_name, t):
      with CaptureQueriesContext(connection) as ctx:
        self.assertEqual(
          self.client.get(reverse(url_name, kwargs={"slug": t.slug})).status_code, 200
        )
      return len(ctx)

    small, big = self.live(4), self.live(16)
    self.assertEqual(
      count("public-tournament-detail", small), count("public-tournament-detail", big)
    )
    self.assertEqual(
      count("public-tournament-matches", small), count("public-tournament-matches", big)
    )


class OrganizerApiTests(TestCase):
  def setUp(self):
    self.client = APIClient()
    self.owner, self.other = make_organizer("owner"), make_organizer("other")
    self.t = make_tournament(self.owner, 4)
    add_stage(self.t, S.SINGLE_ELIM)
    self.start_url = reverse("org-tournament-start", kwargs={"slug": self.t.slug})

  def test_anonymous_is_rejected(self):
    self.assertIn(self.client.post(self.start_url).status_code, (401, 403))

  def test_other_organizers_cannot_touch_it(self):
    self.client.force_authenticate(self.other)
    self.assertEqual(self.client.post(self.start_url).status_code, 404)

  def test_owner_can_start_exactly_once(self):
    self.client.force_authenticate(self.owner)
    self.assertEqual(self.client.post(self.start_url).status_code, 200)
    self.t.refresh_from_db()
    self.assertEqual(self.t.status, Tournament.Status.LIVE)
    self.assertEqual(self.client.post(self.start_url).status_code, 400)

  def test_invalid_setup_returns_400_and_stays_draft(self):
    t = make_tournament(self.owner, 1)
    add_stage(t, S.SINGLE_ELIM)
    self.client.force_authenticate(self.owner)
    res = self.client.post(reverse("org-tournament-start", kwargs={"slug": t.slug}))
    self.assertEqual(res.status_code, 400)
    t.refresh_from_db()
    self.assertEqual(t.status, Tournament.Status.DRAFT)


class StageSettingsApiTests(TestCase):
  """grand_final_best_of only applies to double-elimination stages."""

  def setUp(self):
    self.client = APIClient()
    self.owner = make_organizer("owner")
    self.t = make_tournament(self.owner, 4)
    self.client.force_authenticate(self.owner)
    self.url = f"/api/organizer/tournaments/{self.t.slug}/stages/"

  def post(self, **body):
    return self.client.post(self.url, body, format="json")

  def test_double_elim_stage_keeps_grand_final_best_of(self):
    res = self.post(
      order=1, name="Playoffs", format="double_elim", best_of=3,
      grand_final_best_of=5,
    )
    self.assertEqual(res.status_code, 201, res.content)
    self.assertEqual(res.json()["grand_final_best_of"], 5)

  def test_round_robin_stage_drops_grand_final_best_of(self):
    res = self.post(
      order=1, name="Groups", format="round_robin", best_of=1, group_count=2,
      grand_final_best_of=5,
    )
    self.assertEqual(res.status_code, 201, res.content)
    self.assertIsNone(res.json()["grand_final_best_of"])
    self.assertEqual(res.json()["group_count"], 2)

  def test_group_format_is_gone(self):
    res = self.post(order=1, name="Groups", format="group", best_of=1, group_count=2)
    self.assertEqual(res.status_code, 400)
    self.assertIn("format", res.json())

  def test_elimination_stage_ignores_group_count(self):
    res = self.post(
      order=1, name="Playoffs", format="double_elim", best_of=3, group_count=4,
    )
    self.assertEqual(res.status_code, 201, res.content)
    self.assertEqual(res.json()["group_count"], 1)

  def test_even_grand_final_best_of_is_rejected(self):
    res = self.post(
      order=1, name="Playoffs", format="double_elim", best_of=3,
      grand_final_best_of=4,
    )
    self.assertEqual(res.status_code, 400)

  def test_null_grand_final_best_of_means_same_as_stage(self):
    res = self.post(order=1, name="Playoffs", format="double_elim", best_of=3)
    self.assertEqual(res.status_code, 201, res.content)
    self.assertIsNone(res.json()["grand_final_best_of"])


class MatchScheduleApiTests(TestCase):
  """A kickoff is a date, not a timestamp."""

  def setUp(self):
    self.client = APIClient()
    self.owner = make_organizer("owner")
    self.t = make_tournament(self.owner, 4)
    add_stage(self.t, S.SINGLE_ELIM)
    start_tournament(self.t)
    self.client.force_authenticate(self.owner)
    listed = self.client.get(f"/api/organizer/tournaments/{self.t.slug}/matches/")
    rows = listed.json()
    rows = rows["results"] if isinstance(rows, dict) else rows
    self.match = rows[0]
    self.url = (
      f"/api/organizer/tournaments/{self.t.slug}/matches/{self.match['id']}/"
    )

  def test_date_is_stored_as_a_date_and_marks_the_match_scheduled(self):
    res = self.client.patch(self.url, {"scheduled_at": "2026-05-01"}, format="json")
    self.assertEqual(res.status_code, 200, res.content)
    self.assertEqual(res.json()["scheduled_at"], "2026-05-01")
    from api.models import Match

    match = Match.objects.get(pk=self.match["id"])
    self.assertEqual(str(match.scheduled_at), "2026-05-01")
    self.assertEqual(match.status, Match.Status.SCHEDULED)

  def test_null_clears_the_date(self):
    self.client.patch(self.url, {"scheduled_at": "2026-05-01"}, format="json")
    res = self.client.patch(self.url, {"scheduled_at": None}, format="json")
    self.assertEqual(res.status_code, 200, res.content)
    self.assertIsNone(res.json()["scheduled_at"])

  def test_datetime_is_rejected(self):
    res = self.client.patch(
      self.url, {"scheduled_at": "2026-05-01T18:30:00Z"}, format="json"
    )
    self.assertEqual(res.status_code, 400)
    self.assertIn("scheduled_at", res.json())


class RosterApiTests(TestCase):
  """A roster is a plain player list: no captain and no substitute flag."""

  def setUp(self):
    self.client = APIClient()
    self.owner = make_organizer("owner")
    self.t = make_tournament(self.owner, 0)
    self.url = f"/api/organizer/tournaments/{self.t.slug}/teams/"
    self.client.force_authenticate(self.owner)

  def register(self, size):
    return self.client.post(
      self.url,
      {
        "sq_id": "70001234",
        "name": "Crimson Vanguard",
        "tag": "CRV",
        "players": [
          {"user_id": str(50000 + i), "zone_id": "2001", "ign": f"CRV.P{i}"}
          for i in range(size)
        ],
      },
      format="json",
    )

  def test_roster_carries_no_captain_or_substitute_flag(self):
    res = self.register(6)
    self.assertEqual(res.status_code, 201, res.content)
    roster = res.data["roster"]
    self.assertEqual(len(roster), 6)
    for player in roster:
      self.assertEqual(set(player), {"id", "ign", "real_name", "photo"})

  def test_roster_size_limits(self):
    self.assertEqual(self.register(4).status_code, 400)
    self.assertEqual(self.register(8).status_code, 400)
