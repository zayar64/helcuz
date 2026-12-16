from collections import Counter

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from api.models import Match, Tournament


class TournamentTests(APITestCase):
  def setUp(self):
    self.owner = get_user_model().objects.create_user("owner")
    self.client.force_authenticate(self.owner)

  def create_event(self, size, groups=1):
    response = self.client.post(
      "/api/tournaments/", {"name": "Cup", "group_count": groups}, format="json"
    )
    self.assertEqual(response.status_code, 201)
    self.url = f"/api/tournaments/{response.data['id']}/"
    for seed in range(1, size + 1):
      payload = {
        "name": f"Team {seed}",
        "seed": seed,
        "players": [
          {"ign": f"P{i}", "game_id": str(10 * seed + i), "server_id": "1234"}
          for i in range(5)
        ],
      }
      result = self.client.post(self.url + "teams/", payload, format="json")
      self.assertEqual(result.status_code, 201, result.data)
    return Tournament.objects.get(pk=response.data["id"])

  def score(self, match, a, b):
    return self.client.post(
      self.url + f"matches/{match.pk}/score/",
      {"score_a": a, "score_b": b},
      format="json",
    )

  def test_complete_brackets(self):
    for size, reset in [(2, True), (3, False), (5, True), (8, False), (13, True)]:
      with self.subTest(size=size):
        groups = max(1, size // 4)
        event = self.create_event(size, groups)
        self.assertEqual(self.client.post(self.url + "start/").status_code, 200)
        self.assertEqual(
          self.client.post(self.url + "start-playoffs/").status_code, 400
        )
        fixtures = list(event.matches.all())
        pairs = set()
        for fixture in fixtures:
          self.assertEqual(fixture.stage, "group")
          self.assertEqual(fixture.team_a.group, fixture.team_b.group)
          pairs.add(frozenset((fixture.team_a_id, fixture.team_b_id)))
          self.assertEqual(self.score(fixture, 2, 0).status_code, 200)
        counts = Counter(event.teams.values_list("group", flat=True))
        self.assertEqual(len(counts), groups)
        self.assertEqual(len(pairs), sum(n * (n - 1) // 2 for n in counts.values()))
        self.assertEqual(len(fixtures), len(pairs))
        event.refresh_from_db()
        self.assertEqual(event.status, "review")
        rows = self.client.get(self.url + "standings/").data
        losses = Counter({r["team_id"]: 1 for r in rows if r["placement"] == "lower"})
        self.assertEqual(len(losses), sum(n // 2 for n in counts.values()))
        total = 2 * size - 2 - len(losses) + int(reset)
        self.assertEqual(
          self.client.post(self.url + "start-playoffs/").status_code, 200
        )
        self.assertEqual(
          self.client.post(self.url + "start-playoffs/").status_code, 400
        )
        for index in range(total):
          match = next(m for m in event.matches.all() if m.ready)
          self.assertNotEqual(match.team_a_id, match.team_b_id)
          b_wins = reset if match.stage == "final" else bool(index % 2)
          wins = match.best_of // 2 + 1
          result = self.score(match, 0, wins) if b_wins else self.score(match, wins, 0)
          self.assertEqual(result.status_code, 200, result.data)
          losses[match.team_a_id if b_wins else match.team_b_id] += 1
        event.refresh_from_db()
        self.assertEqual(event.status, "complete")
        self.assertEqual(event.matches.count(), len(fixtures) + total)
        self.assertEqual(losses[event.champion_id], int(reset))
        for team in event.teams.exclude(pk=event.champion_id):
          self.assertEqual(losses[team.pk], 2)

  def test_seed_tiebreak_and_reuse(self):
    first = self.create_event(3)
    self.client.post(self.url + "start/")
    # A three-way cycle with identical game records resolves by seed.
    for match in first.matches.all():
      a_wins = (match.team_a.seed, match.team_b.seed) in {(1, 2), (2, 3), (3, 1)}
      self.score(match, 2, 0) if a_wins else self.score(match, 0, 2)
    rows = self.client.get(self.url + "standings/").data
    self.assertEqual([r["seed"] for r in rows], [1, 2, 3])
    second = self.create_event(3)
    before, after = first.teams.first(), second.teams.first()
    self.assertNotEqual(before.pk, after.pk)
    self.assertEqual(before.team_id, after.team_id)
    self.assertEqual(before.players.first().player_id, after.players.first().player_id)
    self.client.delete(self.url + f"teams/{after.pk}/")
    self.assertEqual(before.players.count(), 5)

  def test_visibility_and_locking(self):
    event = self.create_event(2)
    self.client.force_authenticate(None)
    self.assertEqual(self.client.get(self.url).status_code, 404)
    self.client.force_authenticate(self.owner)
    self.client.post(self.url + "start/")
    self.assertEqual(self.client.delete(self.url).status_code, 400)
    self.assertEqual(self.client.post(self.url + "start/").status_code, 400)
    self.client.force_authenticate(get_user_model().objects.create_user("other"))
    player = self.client.get(self.url + "teams/").data[0]["players"][0]
    self.assertEqual(set(player), {"ign", "substitute"})
    self.assertEqual(self.score(event.matches.first(), 2, 0).status_code, 403)

  def test_scores(self):
    event = self.create_event(2)
    self.client.post(self.url + "start/")
    match = event.matches.first()
    self.assertEqual(self.score(event.matches.last(), 3, 0).status_code, 400)
    for a, b in [(1, 0), (2, 2), (3, 0), (2, -1)]:
      self.assertEqual(self.score(match, a, b).status_code, 400)
    self.assertEqual(self.score(match, 2, 1).status_code, 200)
    self.assertEqual(self.score(match, 2, 0).status_code, 400)

  def test_invalid_rosters(self):
    self.create_event(2)
    teams = self.url + "teams/"
    first, second = self.client.get(teams).data
    url = teams + str(first["id"]) + "/"
    first["players"] = second["players"]
    self.assertEqual(self.client.put(url, first, format="json").status_code, 400)
    first["players"] = []
    self.assertEqual(self.client.put(url, first, format="json").status_code, 200)
    self.assertEqual(self.client.post(self.url + "start/").status_code, 400)


class CatalogTests(APITestCase):
  def setUp(self):
    self.owner = get_user_model().objects.create_user("owner")
    self.other = get_user_model().objects.create_user("other")
    self.client.force_authenticate(self.owner)
    self.event = Tournament.objects.create(organizer=self.owner, name="Cup")
    self.url = f"/api/tournaments/{self.event.pk}/teams/"
    self.team = self.create("/api/teams/", {"name": "Alpha"})
    self.account = {"name": "Private", "ign": "Ace", "game_id": "123", "server_id": "7"}
    self.player = self.create("/api/players/", self.account)
    self.payload = {
      "team_id": self.team["id"],
      "seed": 1,
      "players": [{"player_id": self.player["id"], "substitute": False}],
    }

  def create(self, url, data):
    response = self.client.post(url, data, format="json")
    self.assertEqual(response.status_code, 201, response.data)
    return response.data

  def test_catalog_crud_and_scope(self):
    for url, item in [("/api/teams/", self.team), ("/api/players/", self.player)]:
      detail = f"{url}{item['id']}/"
      self.assertIs(item["locked"], False)
      self.assertIs(item["used"], False)
      self.assertEqual(self.client.get(url).data, [item])
      self.client.force_authenticate(None)
      self.assertIn(self.client.get(url).status_code, (401, 403))
      self.client.force_authenticate(self.other)
      self.assertEqual(self.client.get(url).data, [])
      self.assertEqual(self.client.patch(detail, {"name": "Wrong"}).status_code, 404)
      self.assertEqual(self.client.delete(detail).status_code, 404)
      self.client.force_authenticate(self.owner)
      self.assertEqual(self.client.patch(detail, {"name": "New"}).data["name"], "New")
      self.assertEqual(self.client.delete(detail).status_code, 204)

  def test_catalog_validation(self):
    self.assertEqual(
      self.client.post("/api/teams/", {"name": " alpha "}).status_code, 400
    )
    for changes in [
      {},
      {"game_id": "01"},
      {"server_id": "0"},
      {"ign": "", "game_id": "5"},
    ]:
      self.assertEqual(
        self.client.post("/api/players/", {**self.account, **changes}).status_code, 400
      )
    second = self.create("/api/players/", {**self.account, "game_id": "42"})
    url = f"/api/players/{second['id']}/"
    self.assertEqual(self.client.patch(url, {"game_id": "123"}).status_code, 400)

  def test_registration_flags_and_privacy(self):
    entry = self.create(self.url, self.payload)
    self.assertEqual(entry["team_id"], self.team["id"])
    self.assertEqual(entry["players"][0]["player_id"], self.player["id"])
    detail = f"{self.url}{entry['id']}/"
    self.payload["players"][0]["substitute"] = True
    result = self.client.put(detail, self.payload, format="json")
    self.assertEqual(result.status_code, 200, result.data)
    self.assertIs(result.data["players"][0]["substitute"], True)
    for locked in (False, True):
      if locked:
        self.event.status = "live"
        self.event.save()
      for url in ["/api/teams/", "/api/players/"]:
        (item,) = self.client.get(url).data
        self.assertIs(item["used"], True)
        self.assertIs(item["locked"], locked)
        path = f"{url}{item['id']}/"
        self.assertEqual(self.client.delete(path).status_code, 400)
        self.assertEqual(
          self.client.patch(path, {"name": "Edited"}).status_code,
          400 if locked else 200,
        )
    self.assertEqual(
      self.client.put(detail, self.payload, format="json").status_code, 400
    )
    self.client.force_authenticate(None)
    (public,) = self.client.get(self.url).data
    self.assertNotIn("team_id", public)
    self.assertEqual(public["players"], [{"ign": "Ace", "substitute": True}])

  def test_registration_validation(self):
    self.client.force_authenticate(self.other)
    foreign = self.create("/api/teams/", {"name": "Alpha"})
    account = self.create("/api/players/", self.account)
    self.assertEqual(
      self.client.post(self.url, self.payload, format="json").status_code, 404
    )
    self.client.force_authenticate(self.owner)
    entry = self.create(self.url, self.payload)
    detail = f"{self.url}{entry['id']}/"
    subs = [
      self.create("/api/players/", {**self.account, "game_id": str(i)})
      for i in range(1, 4)
    ]
    for changes in [
      {"team_id": foreign["id"]},
      {"players": [{"player_id": account["id"]}]},
      {"players": self.payload["players"] * 2},
      {"seed": 65},
      {"players": [{"player_id": p["id"], "substitute": True} for p in subs]},
    ]:
      result = self.client.put(detail, {**self.payload, **changes}, format="json")
      self.assertEqual(result.status_code, 400, result.data)
    second = self.create("/api/teams/", {"name": "Beta"})
    for changes in [
      {"seed": 2, "players": []},
      {"team_id": second["id"], "players": []},
      {"team_id": second["id"], "seed": 2},
    ]:
      result = self.client.post(self.url, {**self.payload, **changes}, format="json")
      self.assertEqual(result.status_code, 400, result.data)
    self.assertEqual(self.client.get(self.url).data, [entry])


class PublicDetailsTests(APITestCase):
  def setUp(self):
    self.owner = get_user_model().objects.create_user("host")
    self.client.force_authenticate(self.owner)
    created = self.client.post(
      "/api/tournaments/", {"name": "Open", "group_count": 1}, format="json"
    )
    self.event = created.data
    self.url = f"/api/tournaments/{self.event['id']}/"
    for seed in (1, 2):
      result = self.client.post(
        self.url + "teams/",
        {
          "name": f"Team {seed}",
          "seed": seed,
          "players": [
            {"ign": f"P{seed}-{i}", "game_id": str(10 * seed + i), "server_id": "1"}
            for i in range(5)
          ],
        },
        format="json",
      )
      self.assertEqual(result.status_code, 201, result.data)

  def test_banner_logo_and_public_fields(self):
    result = self.client.patch(
      self.url, {"banner_url": "https://cdn.example.com/banner.jpg"}, format="json"
    )
    self.assertEqual(result.status_code, 200, result.data)
    self.assertEqual(result.data["banner_url"], "https://cdn.example.com/banner.jpg")
    self.assertEqual(
      self.client.patch(
        self.url, {"banner_url": "not-a-url"}, format="json"
      ).status_code,
      400,
    )
    team = self.client.get("/api/teams/").data[0]
    logo = self.client.patch(
      f"/api/teams/{team['id']}/",
      {"logo_url": "https://cdn.example.com/logo.png"},
      format="json",
    )
    self.assertEqual(logo.status_code, 200, logo.data)
    self.client.force_authenticate(None)
    self.assertEqual(self.client.get(self.url).status_code, 404)
    self.client.post(self.url + "start/")
    self.assertEqual(self.client.get(self.url).status_code, 200)
    public = self.client.get(self.url + "teams/").data
    self.assertEqual(public[0]["logo"], "https://cdn.example.com/logo.png")
    self.assertEqual(set(public[0]), {"id", "name", "logo", "seed", "group", "players"})

  def test_schedule_permissions_and_lock(self):
    self.client.post(self.url + "start/")
    match = Match.objects.filter(tournament_id=self.event["id"]).first()
    path = self.url + f"matches/{match.pk}/schedule/"
    saved = self.client.post(
      path, {"scheduled_at": "2026-05-01T18:30:00Z"}, format="json"
    )
    self.assertEqual(saved.status_code, 200, saved.data)
    self.assertIsNotNone(saved.data["scheduled_at"])
    self.assertEqual(
      self.client.get(self.url + "matches/").data[0]["scheduled_at"],
      saved.data["scheduled_at"],
    )
    scored = self.client.post(
      self.url + f"matches/{match.pk}/score/",
      {"score_a": 2, "score_b": 0},
      format="json",
    )
    self.assertEqual(scored.status_code, 200, scored.data)
    self.assertEqual(
      self.client.post(path, {"scheduled_at": None}, format="json").status_code, 400
    )
    self.client.force_authenticate(get_user_model().objects.create_user("intruder"))
    self.assertEqual(
      self.client.post(path, {"scheduled_at": None}, format="json").status_code, 403
    )
