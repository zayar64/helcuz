# Nexus — MLBB tournament maker

Django REST backend plus a Next.js organizer dashboard for Mobile Legends: Bang Bang events: manually drawn groups, round robin, double-elimination playoffs, live scoring, public pages.

- `backend/` — Django 5 API, Django admin, demo seeder. See `backend/README.md`.
- `frontend/` — Next.js 16 App Router dashboard. See `frontend/README.md`.

## Quick start

    cd backend
    pip install -r requirements.txt
    python manage.py migrate          # applies 0005_elimination_per_group
    python manage.py seed_demo --username YOUR_STAFF_USERNAME
    python manage.py runserver

    cd ../frontend
    npm install
    npm run dev                       # http://localhost:3000

http://localhost:3000 is public: any viewer sees the active tournaments and can open `/tournaments/{id}`. Organizers sign in at http://localhost:3000/admin with the Django user that owns the seeded tournaments, then:

1. Teams tab → register rosters (five starters, up to two subs) and set seeds.
2. Groups tab → place every team in a group; Settings → groups count, teams eliminated per group.
3. Matches tab → schedule kickoff times and report final scores.
4. Share `/tournaments/{id}` — a read-only public page with standings, bracket, rosters and kickoff times. Drafts stay hidden.

Catalogs (`/admin?view=teams`, `/admin?view=players`) hold reusable teams, logos and MLBB accounts across events.

## Notes

- Back up `backend/db.sqlite3` before migrating an existing database. Migration 0002 is one-way; 0003, 0004 and 0005 are additive.
- Rosters, settings and the group draw lock once the group stage starts. Scores are final.
- The workspace used to build this has no shell; run `python manage.py test tournaments`, `npm run check` and `npm run build` locally to verify.
# helcuz
