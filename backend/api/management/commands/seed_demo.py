import random
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from api.models import AdvancementRule, Match, Stage, Tournament
from api.services.lifecycle import start_tournament
from api.services.registration import register_team
from api.services.results import submit_game_result

User = get_user_model()

ORGANIZER = ("demo_organizer", "demo12345")

T_EMPTY = "Helcuz Winter Cup"
T_DONE_32 = "Helcuz Grand Championship"
T_READY_32 = "Helcuz Spring Invitational"
T_READY_16 = "Helcuz Community Cup"
T_DONE_16 = "Helcuz Rookie Series"
NAMES = [T_EMPTY, T_DONE_32, T_READY_32, T_READY_16, T_DONE_16]

TEAMS = [
  ("Crimson Vanguard", "CRV"),
  ("Nova Reapers", "NVR"),
  ("Iron Wolves", "IRW"),
  ("Silent Tempest", "SLT"),
  ("Aurora Knights", "AUK"),
  ("Phantom Circuit", "PHC"),
  ("Solar Drakes", "SLD"),
  ("Obsidian Hawks", "OBH"),
  ("Velvet Thunder", "VLT"),
  ("Neon Titans", "NNT"),
  ("Ashen Kings", "ASK"),
  ("Midnight Lotus", "MDL"),
  ("Storm Syndicate", "STS"),
  ("Azure Legion", "AZL"),
  ("Rogue Alchemists", "RGA"),
  ("Titan Forge", "TTF"),
  ("Emerald Serpents", "EMS"),
  ("Cobalt Raiders", "CBR"),
  ("Void Walkers", "VDW"),
  ("Golden Mirage", "GLM"),
  ("Frost Vipers", "FRV"),
  ("Ember Order", "EMO"),
  ("Lunar Sentinels", "LNS"),
  ("Scarlet Tide", "SCT"),
  ("Onyx Harbingers", "ONH"),
  ("Radiant Echo", "RDE"),
  ("Savage Meridian", "SVM"),
  ("Jade Phoenix", "JDP"),
  ("Tidal Bastion", "TDB"),
  ("Rift Wardens", "RFW"),
  ("Sable Comets", "SBC"),
  ("Apex Mirage", "APM"),
]
HANDLES = [
  "Blaze",
  "Echo",
  "Ghost",
  "Hex",
  "Ion",
  "Jinx",
  "Kiro",
  "Lynx",
  "Mako",
  "Nyx",
  "Onyx",
  "Pyro",
  "Quill",
  "Rex",
  "Sage",
  "Taz",
  "Vex",
  "Wraith",
  "Xen",
  "Yuki",
  "Zed",
  "Ace",
  "Bolt",
  "Cinder",
]
ZONES = [2001, 2002, 2003, 2004, 2010]


def build_pool(rng):
  """32 teams x (5 starters + 1 sub). Same pool is reused across tournaments."""
  used, pool = set(), []
  for i, (name, tag) in enumerate(TEAMS):
    players = []
    for j, handle in enumerate(rng.sample(HANDLES, 6)):
      uid = str(rng.randint(10**8, 10**9 - 1))
      while uid in used:
        uid = str(rng.randint(10**8, 10**9 - 1))
      used.add(uid)
      players.append(
        {
          "user_id": uid,
          "zone_id": str(rng.choice(ZONES)),
          "ign": f"{tag}.{handle}",
          "is_substitute": j == 5,
          "is_captain": j == 0,
        }
      )
    pool.append(
      {
        "sq_id": str(70_000_000 + i * 1231 + 17),
        "name": name,
        "tag": tag,
        "players": players,
        "strength": rng.uniform(0.6, 1.4),
      }
    )
  return pool


def slot_time(base, i, per_day=10):
  day, slot = divmod(i, per_day)
  start = base.replace(hour=12, minute=0, second=0, microsecond=0)
  return start + timedelta(days=day, hours=slot)


def make_tournament(organizer, name, description, max_teams, scheduled_start):
  return Tournament.objects.create(
    organizer=organizer,
    name=name,
    description=description,
    max_teams=max_teams,
    default_best_of=3,
    scheduled_start=scheduled_start,
  )


def configure_stages(t, group_count):
  """Groups -> double-elim playoffs. Per group: ranks 1-2 upper, 3-4 lower, 5+ eliminated."""
  groups = Stage.objects.create(
    tournament=t,
    order=1,
    name="Group Stage",
    format=Stage.Format.GROUP,
    best_of=1,
    group_count=group_count,
  )
  playoffs = Stage.objects.create(
    tournament=t, order=2, name="Playoffs", format=Stage.Format.DOUBLE_ELIM, best_of=3
  )
  O = AdvancementRule.Outcome
  AdvancementRule.objects.create(
    from_stage=groups, rank_from=1, rank_to=2, outcome=O.UPPER, to_stage=playoffs
  )
  AdvancementRule.objects.create(
    from_stage=groups, rank_from=3, rank_to=4, outcome=O.LOWER, to_stage=playoffs
  )
  AdvancementRule.objects.create(
    from_stage=groups, rank_from=5, rank_to=None, outcome=O.ELIMINATED
  )
  return groups, playoffs


def register_all(t, teams):
  """Best team gets seed 1, so the draw looks like a real seeded event."""
  for seed, team in enumerate(sorted(teams, key=lambda x: -x["strength"]), start=1):
    entry = register_team(t, team["sq_id"], team["name"], team["tag"], team["players"])
    entry.seed = seed
    entry.save(update_fields=["seed"])


def play_match(match, strengths, rng):
  team_a, team_b = match.team_a, match.team_b
  sa, sb = strengths[team_a.team.sq_id], strengths[team_b.team.sq_id]
  p_a = sa**2 / (sa**2 + sb**2)  # favourites usually win, upsets still happen
  game = 0
  while match.status != Match.Status.COMPLETED:
    game += 1
    a_wins = rng.random() < p_a
    win_kills = rng.randint(14, 38)
    lose_kills = rng.randint(3, win_kills - 2)
    match = submit_game_result(
      match,
      {
        "game_number": game,
        "winner": team_a if a_wins else team_b,
        "duration_seconds": rng.randint(600, 1500),
        "team_a_kills": win_kills if a_wins else lose_kills,
        "team_b_kills": lose_kills if a_wins else win_kills,
        "team_a_blue_side": game % 2 == 1,
      },
    )


def simulate(t, strengths, rng, base):
  played = 0
  while True:
    match = (
      Match.objects.filter(
        stage__tournament=t,
        team_a__isnull=False,
        team_b__isnull=False,
        status__in=[Match.Status.SCHEDULED, Match.Status.LIVE],
      )
      .select_related("team_a__team", "team_b__team")
      .order_by("stage__order", "round_number", "group__name", "match_number")
      .first()
    )
    if match is None:
      return slot_time(base, played)
    Match.objects.filter(pk=match.pk).update(scheduled_at=slot_time(base, played))
    play_match(match, strengths, rng)
    played += 1


def schedule_groups(t, start):
  matches = list(
    Match.objects.filter(stage__tournament=t, group__isnull=False).order_by(
      "round_number", "group__name", "match_number"
    )
  )
  for i, m in enumerate(matches):
    m.scheduled_at = slot_time(start, i)
  Match.objects.bulk_update(matches, ["scheduled_at"])


class Command(BaseCommand):
  help = "Creates five demo tournaments (empty, two completed, two ready to play)."

  def add_arguments(self, parser):
    parser.add_argument(
      "--reset", action="store_true", help="Delete existing demo tournaments first."
    )
    parser.add_argument(
      "--draft",
      action="store_true",
      help="Leave tournaments 3 and 4 in draft instead of drawing their groups.",
    )
    parser.add_argument(
      "--seed", type=int, default=2026, help="Random seed (same seed = same data)."
    )

  @transaction.atomic
  def handle(self, *args, **opts):
    rng = random.Random(opts["seed"])
    now = timezone.now()

    organizer = User.objects.filter(
      username=ORGANIZER[0]
    ).first() or User.objects.create_user(ORGANIZER[0], password=ORGANIZER[1])

    existing = Tournament.objects.filter(organizer=organizer, name__in=NAMES)
    if existing.exists():
      if not opts["reset"]:
        raise CommandError(
          "Demo tournaments already exist. Re-run with --reset to replace them."
        )
      existing.delete()

    pool = build_pool(rng)
    strengths = {t["sq_id"]: t["strength"] for t in pool}

    # 1. empty: format configured, no teams yet
    t1 = make_tournament(
      organizer,
      T_EMPTY,
      "Registration is open. No teams yet.",
      32,
      now + timedelta(days=30),
    )
    configure_stages(t1, group_count=4)

    # 2 & 5. completed
    for name, n, groups, days_ago, desc in [
      (T_DONE_32, 32, 4, 45, "32 teams, 4 groups of 8, double-elimination playoffs."),
      (T_DONE_16, 16, 2, 20, "16 teams, 2 groups of 8, double-elimination playoffs."),
    ]:
      t = make_tournament(organizer, name, desc, n, now - timedelta(days=days_ago))
      configure_stages(t, groups)
      register_all(t, pool[:n])
      start_tournament(t)
      Match.objects.filter(
        stage__tournament=t, bracket=Match.Bracket.GRAND_FINAL
      ).update(best_of=5)
      end = simulate(t, strengths, rng, now - timedelta(days=days_ago))
      t.refresh_from_db()
      if t.status != Tournament.Status.COMPLETED:
        raise CommandError(f"{name} did not complete (status={t.status}).")
      Tournament.objects.filter(pk=t.pk).update(
        started_at=now - timedelta(days=days_ago), completed_at=end + timedelta(hours=2)
      )

    # 3 & 4. full rosters, group stage not played yet
    for name, n, groups, desc in [
      (T_READY_32, 32, 4, "32 teams drawn into 4 groups. Kicks off soon."),
      (T_READY_16, 16, 2, "16 teams drawn into 2 groups. Kicks off soon."),
    ]:
      t = make_tournament(organizer, name, desc, n, now + timedelta(days=3))
      configure_stages(t, groups)
      register_all(t, pool[:n])
      if not opts["draft"]:
        start_tournament(t)
        schedule_groups(t, now + timedelta(days=3))

    self.report()
    self.stdout.write(
      self.style.SUCCESS(f"\nOrganizer login: {ORGANIZER[0]} / {ORGANIZER[1]}")
    )

  def report(self):
    self.stdout.write("")
    for t in Tournament.objects.filter(name__in=NAMES).order_by("created_at"):
      matches = Match.objects.filter(stage__tournament=t)
      done = matches.filter(status=Match.Status.COMPLETED).count()
      line = f"{t.name:<28} {t.status:<10} teams={t.entries.count():<3} matches={done}/{matches.count()}"
      gf = (
        matches.filter(bracket=Match.Bracket.GRAND_FINAL, winner__isnull=False)
        .select_related("winner__team")
        .first()
      )
      if gf:
        line += f"  champion={gf.winner.team.name}"
      self.stdout.write(line)
