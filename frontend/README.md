# Nexus — MLBB organizer dashboard

Node.js 22 LTS with npm. Run Django from `backend/` first:

    pip install -r requirements.txt
    python manage.py migrate
    python manage.py seed_demo --username YOUR_STAFF_USERNAME
    python manage.py runserver

Then, from `frontend/`:

    npm install
    npm run dev

Open http://localhost:3000 for the public tournament listing, or http://localhost:3000/admin and sign in as the Django user who owns your tournaments.

## Screens

| Route | Audience | Content |
|---|---|---|
| `/` | Public | Active (published, not finished) tournaments; each card links to its public page |
| `/admin` | Organizer | Event sidebar, stats, matches, standings, bracket, teams, groups, settings |
| `/admin?view=teams` | Organizer | Reusable team catalog (create, rename, delete unused) |
| `/admin?view=players` | Organizer | Player catalog with MLBB game/server IDs |
| `/tournaments/{id}` | Public | Banner, upcoming match times, standings, read-only bracket, rosters |

`/` reads `tournaments/` anonymously, so it never shows drafts and never asks for a login. Draft tournaments return 404 on `/tournaments/{id}` until the group stage starts.

## Workflow

1. Create a tournament in the dashboard; it starts as a draft.
2. Add teams and players to your catalogs (sidebar → Catalogs).
3. Register teams per event: Teams tab → Register team, pick a catalog team, seed and a lineup of five starters plus up to two substitutes.
4. Groups tab → pick each team's group by hand (Distribute unplaced evens out the rest); set teams eliminated per group in Settings.
5. Set kickoff times from any unscored fixture (Match list → Schedule kickoff).
6. Start the group stage, report scores, review standings, then start the playoffs.
7. Share `/tournaments/{id}` with players and viewers. Scores, bracket and standings refresh every 45–60 seconds.

Roster, settings and group-draw changes lock once the group stage starts. Deleting a draft also removes its registrations and catalog links, but keeps catalog teams and players.

## Configuration

The Next.js server calls Django at `http://127.0.0.1:8000/api` by default. Override with a `.env.local` file:

    DJANGO_API_URL=http://127.0.0.1:8000/api

The Django token lives in the httpOnly `nexus_session` cookie; it is marked `secure` in production, so serve the app over HTTPS there. Never expose the API token through `NEXT_PUBLIC_*` variables.

## Checks

    npm run check
    npm run build

Commit `package-lock.json` for reproducible installs. If your device cannot install Next.js native dependencies, use a supported Linux, macOS or Windows Node environment.

References: https://nextjs.org/docs/app/getting-started/installation and https://tailwindcss.com/docs/installation/framework-guides/nextjs
