from collections import Counter
from django.core.exceptions import ValidationError
from django.db import transaction
from ..models import Game, GameScreenShot, Match, Tournament, TournamentTeam
from .brackets import advance_winner, advance_loser
from .lifecycle import complete_tournament
from .standings import apply_advancement, recompute_group


@transaction.atomic
def submit_game_result(match, data):
  match = (
    Match.objects.select_for_update()
    .select_related("stage__tournament", "group")
    .get(pk=match.pk)
  )
  if match.status == Match.Status.COMPLETED:
    raise ValidationError("Match is already completed.")
  if not (match.team_a_id and match.team_b_id):
    raise ValidationError("Both teams must be decided first.")

  data = dict(data)
  draft, result = data.pop("draft", None), data.pop("result", None)
  expected = match.games.count() + 1
  if data["game_number"] != expected:
    raise ValidationError(f"The next game must be game {expected}.")
  if not data.get("winner"):
    raise ValidationError("A game needs a winner.")

  game = Game.objects.create(match=match, **data)
  if draft or result:
    GameScreenShot.objects.create(game=game, draft=draft or "", result=result or "")

  wins = Counter(match.games.values_list("winner_id", flat=True))
  need = match.best_of // 2 + 1
  match.status = Match.Status.LIVE
  for team_id in (match.team_a_id, match.team_b_id):
    if wins[team_id] >= need:
      match.winner_id, match.status = team_id, Match.Status.COMPLETED
  match.save(update_fields=["winner", "status", "updated_at"])

  if match.status == Match.Status.COMPLETED:
    _on_match_completed(match)
  return match


def _on_match_completed(match):
  stage = match.stage
  if match.group_id:
    recompute_group(match.group)
    if not stage.matches.exclude(status=Match.Status.COMPLETED).exists():
      apply_advancement(stage)
  else:
    advance_winner(match)
    advance_loser(match)
    if not match.next_match_loser_id:   # lower bracket / grand final / single elim: a loss ends the run
      loser = match.team_b_id if match.winner_id == match.team_a_id else match.team_a_id
      TournamentTeam.objects.filter(pk=loser).update(active=False)

  tournament = stage.tournament
  if (
    not Match.objects.filter(stage__tournament=tournament)
    .exclude(status=Match.Status.COMPLETED)
    .exists()
  ):
    complete_tournament(tournament)
