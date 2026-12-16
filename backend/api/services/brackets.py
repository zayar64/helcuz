from django.core.exceptions import ValidationError
from ..models import Group, GroupStanding, Match, Stage


def next_pow2(n):
  return 1 << (n - 1).bit_length()


def seed_order(size):
  """Standard seeding: size 8 -> [1, 8, 4, 5, 2, 7, 3, 6] (top seeds meet last)."""
  order = [1]
  while len(order) < size:
    n = len(order) * 2
    order = [x for s in order for x in (s, n + 1 - s)]
  return order


def round_robin_pairs(teams):
  """Circle method: returns a list of rounds, each a list of (a, b)."""
  teams = list(teams)
  if len(teams) % 2:
    teams.append(None)  # bye
  n, rounds = len(teams), []
  for _ in range(n - 1):
    rounds.append(
      [
        (teams[i], teams[n - 1 - i])
        for i in range(n // 2)
        if teams[i] is not None and teams[n - 1 - i] is not None
      ]
    )
    teams = [teams[0]] + [teams[-1]] + teams[1:-1]
  return rounds


# ---------- group / round robin ----------
def build_groups(stage, entries):
  """entries sorted by seed. Snake-distributes into groups and creates fixtures."""
  count = 1 if stage.format == Stage.Format.ROUND_ROBIN else stage.group_count
  groups = [
    Group.objects.create(stage=stage, name=f"Group {chr(65 + i)}") for i in range(count)
  ]
  buckets = [[] for _ in groups]
  for i, entry in enumerate(entries):
    row, col = divmod(i, count)
    buckets[col if row % 2 == 0 else count - 1 - col].append(entry)

  matches = []
  for group, teams in zip(groups, buckets):
    GroupStanding.objects.bulk_create(
      [GroupStanding(group=group, entry=e) for e in teams]
    )
    for r, pairs in enumerate(round_robin_pairs(teams), start=1):
      for i, (a, b) in enumerate(pairs, start=1):
        matches.append(
          Match(
            stage=stage,
            group=group,
            round_number=r,
            match_number=i,
            team_a=a,
            team_b=b,
            status=Match.Status.SCHEDULED,
            best_of=stage.best_of,
          )
        )
  Match.objects.bulk_create(matches)
  return [len(b) for b in buckets]  # group sizes


# ---------- single elimination ----------
def build_single_elim_skeleton(stage, count):
  """Creates empty matches + the winner pointers. Teams are placed later by fill_single_elim."""
  size = next_pow2(count)
  total_rounds = size.bit_length() - 1
  rounds = [
    [
      Match(
        stage=stage,
        bracket=Match.Bracket.UPPER,
        round_number=r,
        match_number=i + 1,
        best_of=stage.best_of,
      )
      for i in range(size >> r)
    ]
    for r in range(1, total_rounds + 1)
  ]
  for r in range(total_rounds - 1):
    for i, m in enumerate(rounds[r]):
      m.next_match_winner = rounds[r + 1][i // 2]
      m.next_slot_winner = "a" if i % 2 == 0 else "b"
  Match.objects.bulk_create(
    [m for rnd in rounds for m in rnd]
  )  # UUIDs exist before insert


def fill_single_elim(stage, ordered_entries):
  """ordered_entries: best seed first. Places teams and auto-advances byes."""
  count = len(ordered_entries)
  size = next_pow2(count)
  first_round = list(
    stage.matches.filter(bracket=Match.Bracket.UPPER, round_number=1).order_by(
      "match_number"
    )
  )
  if len(first_round) != size // 2:
    raise ValidationError(f"{stage.name}: bracket size doesn't match {count} teams.")

  order = seed_order(size)
  for i, m in enumerate(first_round):
    sa, sb = order[2 * i], order[2 * i + 1]
    m.team_a = ordered_entries[sa - 1] if sa <= count else None
    m.team_b = ordered_entries[sb - 1] if sb <= count else None
    if m.team_a and m.team_b:
      m.status = Match.Status.SCHEDULED
    else:  # bye: the lone team advances immediately
      m.winner = m.team_a or m.team_b
      m.status = Match.Status.COMPLETED
    m.save()
    if m.status == Match.Status.COMPLETED:
      advance_winner(m)


# ---------- progression ----------
def advance_winner(match):
  if not match.next_match_winner_id:
    return
  nxt = Match.objects.select_for_update().get(pk=match.next_match_winner_id)
  setattr(nxt, f"team_{match.next_slot_winner}", match.winner)
  if nxt.team_a_id and nxt.team_b_id and nxt.status == Match.Status.PENDING:
    nxt.status = Match.Status.SCHEDULED
  nxt.save(update_fields=["team_a", "team_b", "status", "updated_at"])


def _is_pow2(n):
  return n > 0 and n & (n - 1) == 0


def validate_double_elim(upper, lower):
  if not _is_pow2(upper) or upper < 2:
    raise ValidationError(
      f"Upper bracket needs a power-of-two team count (got {upper})."
    )
  if lower == 0 and upper < 4:
    raise ValidationError(
      "A double-elimination stage needs at least 4 upper-bracket teams."
    )
  if lower and (not _is_pow2(lower) or 2 * lower < upper):
    raise ValidationError(
      f"Lower-bracket entrants must be a power of two and at least half the upper count "
      f"({upper} upper, {lower} lower)."
    )


def lb_plan(upper, lower):
  """Lower bracket layout as [(kind, match_count, ub_round)].
  pair_ub: UB R1 losers play each other (only when nobody is routed straight to lower)
  prelim:  directly-routed lower teams play down to upper/2 survivors
  dropin:  previous LB winners vs losers dropping from UB round u
  consol:  LB winners play each other
  """
  k = upper.bit_length() - 1
  if lower == 0:
    plan, first_u = [("pair_ub", upper >> 2, None)], 2
  else:
    p = (2 * lower // upper).bit_length() - 1
    plan, first_u = [("prelim", lower >> q, None) for q in range(1, p + 1)], 1
  for u in range(first_u, k + 1):
    plan.append(("dropin", upper >> u, u))
    if u < k:
      plan.append(("consol", upper >> (u + 1), None))
  return plan


def build_double_elim_skeleton(stage, upper, lower=0):
  validate_double_elim(upper, lower)
  k = upper.bit_length() - 1
  B = Match.Bracket

  def make(bracket, rnd, n):
    return [
      Match(
        stage=stage,
        bracket=bracket,
        round_number=rnd,
        match_number=i + 1,
        best_of=stage.best_of,
      )
      for i in range(n)
    ]

  ub = [make(B.UPPER, r, upper >> r) for r in range(1, k + 1)]
  plan = lb_plan(upper, lower)
  lb = [make(B.LOWER, t + 1, n) for t, (_, n, _) in enumerate(plan)]
  gf = make(B.GRAND_FINAL, 1, 1)[0]
  dropin_at = {u: t for t, (kind, _, u) in enumerate(plan) if kind == "dropin"}

  # upper bracket winners
  for r in range(k - 1):
    for i, m in enumerate(ub[r]):
      m.next_match_winner, m.next_slot_winner = ub[r + 1][i // 2], "ab"[i % 2]
  ub[-1][0].next_match_winner, ub[-1][0].next_slot_winner = gf, "a"

  # upper bracket losers drop into the lower bracket
  for r, rnd in enumerate(ub, start=1):
    for i, m in enumerate(rnd):
      if r == 1 and lower == 0:
        target, slot = lb[0][i // 2], "ab"[i % 2]
      else:
        row = lb[dropin_at[r]]
        # reverse alternate rounds so teams don't instantly rematch
        target, slot = row[i if r % 2 == 1 else len(row) - 1 - i], "b"
      m.next_match_loser, m.next_slot_loser = target, slot

  # lower bracket winners
  for t in range(len(plan)):
    for i, m in enumerate(lb[t]):
      if t + 1 == len(plan):
        m.next_match_winner, m.next_slot_winner = gf, "b"
      elif plan[t + 1][0] == "dropin":
        m.next_match_winner, m.next_slot_winner = lb[t + 1][i], "a"
      else:
        m.next_match_winner, m.next_slot_winner = lb[t + 1][i // 2], "ab"[i % 2]

  Match.objects.bulk_create([m for rnd in ub + lb for m in rnd] + [gf])


def build_skeleton(stage, upper, lower=0):
  if stage.format == Stage.Format.DOUBLE_ELIM:
    build_double_elim_skeleton(stage, upper, lower)
  else:
    if lower:
      raise ValidationError(
        f"{stage.name} is single elimination and can't take lower-bracket teams."
      )
    build_single_elim_skeleton(stage, upper)


def fill_lower_entrants(stage, lower_entries):
  """Seeds the first lower-bracket round that takes direct entrants."""
  matches = list(
    stage.matches.filter(bracket=Match.Bracket.LOWER, round_number=1).order_by(
      "match_number"
    )
  )
  n = len(lower_entries)
  if n == 2 * len(matches):  # prelim round: two entrants per match
    order = seed_order(n)
    for i, m in enumerate(matches):
      m.team_a, m.team_b = (
        lower_entries[order[2 * i] - 1],
        lower_entries[order[2 * i + 1] - 1],
      )
      m.status = Match.Status.SCHEDULED
      m.save()
  elif n == len(matches):  # first drop-in round: one entrant each, waits for a UB loser
    for m, entry in zip(matches, lower_entries):
      m.team_a = entry
      m.save()
  else:
    raise ValidationError("Lower-bracket entrant count doesn't match the bracket.")


def fill_stage(stage, upper, lower=()):
  fill_single_elim(stage, upper)  # upper R1 in both formats
  if lower:
    fill_lower_entrants(stage, list(lower))


def advance_loser(match):
  if not match.next_match_loser_id:
    return
  loser_id = match.team_b_id if match.winner_id == match.team_a_id else match.team_a_id
  nxt = Match.objects.select_for_update().get(pk=match.next_match_loser_id)
  setattr(nxt, f"team_{match.next_slot_loser}_id", loser_id)
  if nxt.team_a_id and nxt.team_b_id and nxt.status == Match.Status.PENDING:
    nxt.status = Match.Status.SCHEDULED
  nxt.save(update_fields=["team_a", "team_b", "status", "updated_at"])
