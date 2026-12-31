# Helcuz: MLBB Tournament Maker (Backend)

Django REST API for running Mobile Legends: Bang Bang tournaments. Organizers register teams and players, configure stages, and report results. Spectators follow brackets, standings and rosters with **no account**.

**Stack:** Django, Django REST Framework, PostgreSQL. Frontend: Next.js (separate repo).

---

## Features

- Organizer-only accounts. The public never signs in.
- Teams are identified globally by MLBB **squad ID** (`sq_id`), and players by **user ID + zone ID**. Registration reuses existing records instead of creating duplicates.
- Multi-stage tournaments, such as Group Stage → Double-Elimination Playoffs.
- Per-stage formats: round robin (one table, or several groups via `group_count`), single elimination, double elimination.
- Configurable group advancement: for each rank range, choose **upper bracket**, **lower bracket**, or **eliminated**.
- Per-game results (kills, duration, side, draft and result screenshots). Match winners, standings, and bracket progression are derived automatically.
- Public pages show only **live** and **completed** tournaments. Drafts stay private.

---

## Architecture

The design borrows from game development:

| Idea | How it's used here |
|---|---|
| State machine | A tournament moves `draft → live → completed` (or `cancelled`). Rosters and setup lock when it leaves draft. |
| Bracket as a graph | Every match points to the match its winner (and loser) advances to. The engine only follows pointers, so new formats are new wiring, not new logic. |
| Identity vs. instance | `Team` and `Player` are global profiles. `TournamentTeam` and `TournamentPlayer` are per-event entries, like a save file against a profile. |
| Source of truth + cache | `Game` rows are the truth. `Match.winner` and `GroupStanding` are derived and can be recomputed. |
| Thin views, fat services | Views validate and delegate. Rules live in `services/`. |

### Data model

```
Team (sq_id) ──< TournamentTeam >── Tournament ──< Stage ──< Group ──< GroupStanding
Player (user_id+zone_id) ──< TournamentPlayer >── TournamentTeam      │
                                                  Stage ──< AdvancementRule
Stage ──< Match >── Game ── GameScreenShot
         (team_a, team_b, winner → TournamentTeam;  next_match_winner/loser → Match)
```

### Tournament lifecycle

1. **Draft:** the organizer creates the tournament, adds stages and advancement rules, and registers teams.
2. **Start** (`POST .../start/`): validates the setup, assigns seeds, draws groups, generates fixtures, and builds empty later-stage brackets so the full bracket is visible from day one.
3. **Live:** the organizer submits game results. Each finished match updates standings or advances teams. When the last group match ends, advancement rules route teams to upper bracket, lower bracket, or elimination.
4. **Completed:** set automatically when every match is done.

### Supported setups

- Stage 1 can be `round_robin`, `single_elim`, or `double_elim`.
- `round_robin` plays every team in its table once; `group_count` splits the teams into that many tables (`1` = a single table) and is forced to `1` for elimination formats.
- Stages after a `round_robin` stage can be `single_elim` or `double_elim`.
- Elimination stages must be the last stage.
- **Double elimination** needs a power-of-two upper-bracket count (4, 8, 16). Lower-routed teams must be a power of two and at least half the upper count.
- **Grand final series length** is set by `grand_final_best_of` on a `double_elim` stage; `null` (the default) means it uses the stage's `best_of`. The field is cleared automatically for other formats.
- **Single elimination** supports any team count, with byes.

---

## API

All routes are under `/api/`.

### Public (no auth, read-only)

| Method | Path | Description |
|---|---|---|
| GET | `/public/tournaments/` | Live and completed tournaments |
| GET | `/public/tournaments/<slug>/` | Detail: stages, groups, standings, rules, teams, rosters |
| GET | `/public/tournaments/<slug>/matches/` | Matches. Filters: `?stage=`, `?group=`, `?status=` |

### Organizer (authenticated, scoped to the owner)

| Method | Path | Description |
|---|---|---|
| GET/POST | `/organizer/tournaments/` | List / create |
| GET/PATCH/DELETE | `/organizer/tournaments/<slug>/` | Detail / edit / delete (draft only) |
| POST | `/organizer/tournaments/<slug>/start/` | Generate brackets and go live |
| POST | `/organizer/tournaments/<slug>/complete/` | Manually complete (all matches must be done) |
| POST | `/organizer/tournaments/<slug>/teams/` | Register a team with its roster |
| DELETE | `/organizer/tournaments/<slug>/teams/<entry_id>/` | Remove a team (draft only) |
| GET/POST | `/organizer/tournaments/<slug>/stages/` | List / add stages |
| GET/PATCH/DELETE | `/organizer/tournaments/<slug>/stages/<id>/` | Manage a stage |
| POST | `/organizer/tournaments/<slug>/rules/` | Add an advancement rule |
| DELETE | `/organizer/tournaments/<slug>/rules/<id>/` | Remove a rule |
| POST | `/organizer/matches/<match_id>/games/` | Submit a game result (multipart for screenshots) |

**Register a team**

```json
POST /api/organizer/tournaments/<slug>/teams/
{
  "sq_id": "70001234",
  "name": "Crimson Vanguard",
  "tag": "CRV",
  "players": [
    { "user_id": "123456789", "zone_id": "2001", "ign": "CRV.Blaze" },
    { "user_id": "223456789", "zone_id": "2001", "ign": "CRV.Echo" },
    { "user_id": "323456789", "zone_id": "2001", "ign": "CRV.Frost" },
    { "user_id": "423456789", "zone_id": "2001", "ign": "CRV.Nova" },
    { "user_id": "523456789", "zone_id": "2001", "ign": "CRV.Rift" }
  ]
}
```

Rules: 5 to 7 players per team (at least 5 before the event can start) and no player on two teams in the same tournament. Rosters have no captain or substitute flag. An existing `sq_id` is reused and its name updated. Existing players are matched by user ID + zone ID.

**Advancement rule** (applies to every group in the stage):

```json
{ "from_stage": 1, "rank_from": 1, "rank_to": 2, "outcome": "upper", "to_stage": 2 }
{ "from_stage": 1, "rank_from": 3, "rank_to": 4, "outcome": "lower", "to_stage": 2 }
{ "from_stage": 1, "rank_from": 5, "rank_to": null, "outcome": "eliminated" }
```

Every rank in a group must match exactly one rule (`rank_to: null` means "and below"). This is checked at start.

---

## Setup

```bash
python -m venv .venv && source .venv/bin/activate
pip install django djangorestframework djangorestframework-simplejwt django-cors-headers pillow psycopg[binary]

python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

Required settings:

```python
INSTALLED_APPS += ["rest_framework", "corsheaders", "tournaments"]
MIDDLEWARE.insert(0, "corsheaders.middleware.CorsMiddleware")
CORS_ALLOWED_ORIGINS = ["http://localhost:3000"]   # your Next.js origin

REST_FRAMEWORK = {
  "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework_simplejwt.authentication.JWTAuthentication"],
  "DEFAULT_THROTTLE_RATES": {"anon": "120/min"},
}

MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
```

```python
# project urls.py
urlpatterns += [path("api/", include("tournaments.urls"))]
# serve MEDIA_ROOT in development, and add simplejwt's token endpoints for organizer login
```

Use **PostgreSQL** for development and CI. The engine relies on `select_for_update` and conditional unique constraints, which SQLite doesn't fully support.

---

## Demo data

```bash
python manage.py seed_demo --reset
```

Creates five tournaments through the real services:

| Tournament | State |
|---|---|
| Helcuz Winter Cup | Draft, stages configured, no teams |
| Helcuz Grand Championship | Completed, 32 teams, 4 groups |
| Helcuz Spring Invitational | Live, 32 teams drawn, nothing played |
| Helcuz Community Cup | Live, 16 teams drawn, nothing played |
| Helcuz Rookie Series | Completed, 16 teams, 2 groups |

Options: `--draft` leaves the two "ready" tournaments in draft, and `--seed N` makes the output reproducible.
Organizer login: `demo_organizer` / `demo12345`. **Delete this account before deploying.**

---

## Tests

```bash
python manage.py test tournaments
```

Covers seeding and round-robin math, double-elim graph wiring (slot-collision checks), full simulated tournaments in every format, start-time validation, registration rules, and the public/organizer API, including a check that public query counts don't grow with team count.

---

## Project layout

```
tournaments/
  models.py
  serializers.py
  views_public.py        # anonymous, read-only
  views_organizer.py     # authenticated, owner-scoped
  urls.py
  admin.py
  services/
    registration.py      # get-or-create teams/players, roster rules
    brackets.py          # seeding, fixtures, bracket graph generation, advancement
    standings.py         # group standings, advancement-rule routing
    lifecycle.py         # start / complete tournament
    results.py           # submit game result, match completion cascade
  management/commands/seed_demo.py
  tests/
```

---

## Known limitations

- **No result corrections.** A completed match is locked. Fixing a wrong result currently means a database fix.
- **No grand final reset.** The upper bracket finalist has a single series against the lower bracket winner.
- **Double elimination needs power-of-two sizes**, with no lower-bracket byes.
- **No draws.** `best_of` must be odd.
- **Tiebreakers:** points, then game difference, then game wins, then K/D (kills ÷ deaths over every completed game in the group, 0 deaths counted as 1), then seed. No head-to-head yet.
- Group stage `rank` can't be manually overridden.
- Rematch avoidance isn't implemented when filling playoff brackets from groups.
- Team and player records are global. A rename by any organizer changes the shared record.

## Roadmap

- Next.js public site: tournament list, bracket view, standings, rosters
- Result correction with bracket rollback
- Hero draft (picks/bans) per game
- Head-to-head tiebreakers and manual rank override
- Grand final bracket reset