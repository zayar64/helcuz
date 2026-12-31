# Helcuz — MLBB organizer dashboard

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
| `/` | Public | Live tournaments plus the most recent finished ones; each card links to its public page |
| `/admin` | Organizer | Event switcher, lifecycle (start/complete), tabs for settings, stages, rules, teams, groups, matches and bracket |
| `/tournaments/{slug}` | Public | Banner plus tabbed sections (`?tab=standings\|bracket\|matches\|teams`): group standings, read-only bracket, upcoming matches and results, rosters. `standings` is hidden until groups are drawn |

`/` and `/tournaments/{slug}` read `public/tournaments/`, which only exposes tournaments with status `live` or `completed`; drafts and cancelled events answer 404. The organizer console talks to `organizer/tournaments/`, always filtered to the signed-in owner.

## API mapping

Everything the browser needs comes from server components and server actions, so the Django token never reaches the client.

| Frontend | Django (`backend/api`) |
|---|---|
| `app/api.ts` → `api()` / `upload()` | authenticated calls with the `nexus_session` token |
| `app/api.ts` → `publicApi()` | anonymous `public/...` endpoints |
| `app/actions.ts` → `login` / `logout` | `auth/login/` (token) and `auth/logout/` |
| `tournament` action | `organizer/tournaments/` and `.../{slug}/`, plus the `start` and `complete` actions |
| `stage` action | `organizer/tournaments/{slug}/stages/` and `.../stages/{id}/` |
| `rule` action | `organizer/tournaments/{slug}/rules/` and `.../rules/{id}/` |
| `entry` action | `organizer/tournaments/{slug}/teams/` and `.../teams/{uuid}/` |
| `match` action | `PATCH organizer/tournaments/{slug}/matches/{uuid}/` for kickoff times, `organizer/matches/{uuid}/games/` for results |

IDs follow the backend: tournaments, entries and matches are UUID strings, stages, groups, rules and games are integers, and public/administrator tournament routes are keyed by `slug`. Media fields (`banner`, `logo`, `photo`, game `draft`/`result`) are plain URLs on read and file uploads on write, so every form that uploads is `multipart/form-data`.

## Workflow

1. Create an event in the console; it starts as a draft and stays private.
2. Stages tab → add the round-robin stage (1 group is a single table, more groups split the teams), then the elimination stage that follows it.
3. Rules tab → say which round-robin ranks advance (or drop to the lower bracket) into the elimination stage.
4. Teams tab → register a squad: MLBB team id, name, tag and a lineup of at least five players (up to seven).
5. Settings tab → default best-of, team cap, kickoff time, banner.
6. Start event: fixtures are drawn, lineups lock, and stages, rules and registrations can no longer be edited.
7. Matches tab or bracket → set kickoff times and report each game (winner, kills, duration, side, draft and result screenshots). Scores, standings and the bracket advance automatically.
8. Complete event once every fixture is finished, then share `/tournaments/{slug}`.

Rosters, stage and rule edits are rejected with *"Tournament has started; this can no longer be edited."* after the start. Deleting a draft also removes its stages, fixtures and registrations.

## Configuration

The Next.js server calls Django at `http://127.0.0.1:8000/api` by default. Override with a `.env.local` file:

    DJANGO_API_URL=http://127.0.0.1:8000/api

The Django token lives in the httpOnly `nexus_session` cookie; it is marked `secure` in production, so serve the app over HTTPS there. Never expose the API token through `NEXT_PUBLIC_*` variables.

## Colours

Every colour is a token declared in `app/globals.css` inside Tailwind's `@theme`, so each one is at once a CSS variable (`var(--color-primary)`) and a Tailwind utility (`bg-primary`, `text-success`, `border-error`, plus opacity modifiers such as `bg-primary/15`). Use the tokens instead of hex codes or Tailwind's default palette (`text-lime-300`, `border-white/10`, `bg-[#111729]`, …).

| Token | Example utility | Hex | Where it is used |
|---|---|---|---|
| `--color-primary` | `text-primary` | `#adff57` | brand lime: primary buttons, active tab, focus ring, scores and rank numbers, live status |
| `--color-primary-hover` | `hover:bg-primary-hover` | `#cbff93` | primary button hover |
| `--color-primary-ink` | `text-primary-ink` | `#101b0c` | text on a primary background |
| `--color-secondary` | `bg-secondary` | `#2a5fbc` | blue brand gradient in badges and player cards |
| `--color-success` | `text-success` | `#3be0a6` | success state |
| `--color-info` | `text-info` | `#7dd3fc` | completed-event status |
| `--color-warning` | `text-warning` | `#fde68a` | under-staffed roster, draft status, lower-bracket drop marker |
| `--color-error` | `text-error` | `#fda4af` | delete buttons, cancelled status, error panels |
| `--color-base` | `bg-base` | `#090d18` | page background |
| `--color-surface` | `bg-surface` | `#111729` | panels, page headers, dialog footers |
| `--color-raised` | `bg-raised` | `#1c253e` | secondary buttons, avatars, card gradient start |
| `--color-hover` | `hover:bg-hover` | `#253152` | hover for secondary buttons and event rows |
| `--color-line` | `border-line` | `#ffffff16` | hairlines and borders |
| `--color-ink` | `text-ink` | `#f4f6ff` | default text |
| `--color-muted` | `text-muted` | `#abb6d0` | secondary text (also the `.muted` class) |

In plain CSS and CSS modules use the variable directly; for a translucent tint of a token use `color-mix(in srgb, var(--color-primary) 60%, transparent)`. Change a value in the `@theme` block and the whole app follows.

## Checks

    npm run check
    npm run build

Commit `package-lock.json` for reproducible installs. If your device cannot install Next.js native dependencies, use a supported Linux, macOS or Windows Node environment.

References: https://nextjs.org/docs/app/getting-started/installation and https://tailwindcss.com/docs/installation/framework-guides/nextjs
