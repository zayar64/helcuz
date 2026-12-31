from django.db import migrations, models


def backfill_kd(apps, schema_editor):
  """Existing standings start at 0/0, so recount kills and deaths from the games."""
  Game = apps.get_model("api", "Game")
  GroupStanding = apps.get_model("api", "GroupStanding")
  rows = {(s.group_id, s.entry_id): s for s in GroupStanding.objects.all()}
  games = Game.objects.filter(
    match__group__isnull=False, match__status="completed"
  ).select_related("match")
  for game in games:
    match = game.match
    a = rows.get((match.group_id, match.team_a_id))
    b = rows.get((match.group_id, match.team_b_id))
    if a is None or b is None:
      continue
    a.kills += game.team_a_kills
    a.deaths += game.team_b_kills
    b.kills += game.team_b_kills
    b.deaths += game.team_a_kills
  GroupStanding.objects.bulk_update(list(rows.values()), ["kills", "deaths"])


class Migration(migrations.Migration):
  dependencies = [("api", "0005_alter_match_scheduled_at")]

  operations = [
    migrations.AddField(
      model_name="groupstanding",
      name="kills",
      field=models.PositiveIntegerField(default=0),
    ),
    migrations.AddField(
      model_name="groupstanding",
      name="deaths",
      field=models.PositiveIntegerField(default=0),
    ),
    migrations.RunPython(backfill_kd, migrations.RunPython.noop),
  ]
