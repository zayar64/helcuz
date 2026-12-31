from django.db import migrations


class Migration(migrations.Migration):
  dependencies = [("api", "0006_groupstanding_kills_and_deaths")]

  operations = [
    # the partial unique constraint has to go before the column it filters on.
    migrations.RemoveConstraint(
      model_name="tournamentplayer",
      name="one_captain_per_entry",
    ),
    migrations.RemoveField(model_name="tournamentplayer", name="is_substitute"),
    migrations.RemoveField(model_name="tournamentplayer", name="is_captain"),
  ]
