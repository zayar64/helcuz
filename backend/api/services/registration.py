from django.core.exceptions import ValidationError
from django.db import transaction
from api.models import Team, Player, TournamentTeam, TournamentPlayer


@transaction.atomic
def register_team(tournament, sq_id, name, tag="", players=()):
  if tournament.rosters_locked:
    raise ValidationError("Tournament already started.")

  team, created = Team.objects.get_or_create(
    sq_id=sq_id, defaults={"name": name, "tag": tag}
  )
  if not created and (team.name != name or team.tag != tag):
    team.name, team.tag = name, tag
    team.save(update_fields=["name", "tag", "updated_at"])

  entry, _ = TournamentTeam.objects.get_or_create(tournament=tournament, team=team)

  for p in players:  # dicts: user_id, zone_id, ign, is_substitute, is_captain
    player, created = Player.objects.get_or_create(
      game_id=p["user_id"], zone_id=p["zone_id"], defaults={"ign": p["ign"]}
    )
    if not created and player.ign != p["ign"]:
      player.ign = p["ign"]
      player.save(update_fields=["ign", "updated_at"])

    existing = TournamentPlayer.objects.filter(
      tournament=tournament, player=player
    ).first()
    if existing and existing.entry_id != entry.id:
      raise ValidationError(
        f"{player.ign} is already on another team in this tournament."
      )

    TournamentPlayer.objects.update_or_create(
      tournament=tournament,
      player=player,
      defaults={
        "entry": entry,
        "is_substitute": p.get("is_substitute", False),
        "is_captain": p.get("is_captain", False),
      },
    )
  return entry
