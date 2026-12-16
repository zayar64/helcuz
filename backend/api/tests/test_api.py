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
