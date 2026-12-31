from django.db import migrations, models


def truncate_to_date(apps, schema_editor):
  """A kickoff is a calendar date now: keep the day, drop the time of day."""
  Match = apps.get_model("api", "Match")
  if schema_editor.connection.vendor == "postgresql":
    # ALTER COLUMN TYPE date already truncated the timestamps.
    return
  table = schema_editor.quote_name(Match._meta.db_table)
  column = schema_editor.quote_name("scheduled_at")
  with schema_editor.connection.cursor() as cursor:
    cursor.execute(
      f"UPDATE {table} SET {column} = substr({column}, 1, 10) "
      f"WHERE {column} IS NOT NULL"
    )


def pad_to_midnight(apps, schema_editor):
  """Reverse: give every date a 00:00:00 time so it fits a DateTimeField again."""
  Match = apps.get_model("api", "Match")
  if schema_editor.connection.vendor == "postgresql":
    return
  table = schema_editor.quote_name(Match._meta.db_table)
  column = schema_editor.quote_name("scheduled_at")
  with schema_editor.connection.cursor() as cursor:
    cursor.execute(
      f"UPDATE {table} SET {column} = {column} || ' 00:00:00' "
      f"WHERE {column} IS NOT NULL AND length({column}) = 10"
    )


class Migration(migrations.Migration):
  dependencies = [("api", "0004_merge_group_format_into_round_robin")]

  operations = [
    migrations.AlterField(
      model_name="match",
      name="scheduled_at",
      field=models.DateField(blank=True, null=True),
    ),
    migrations.RunPython(truncate_to_date, pad_to_midnight),
  ]
