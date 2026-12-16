import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

  dependencies = [
    ("api", "0001_initial"),
  ]

  operations = [
    migrations.AddField(
      model_name="gamescreenshot",
      name="game",
      field=models.ForeignKey(
        on_delete=django.db.models.deletion.CASCADE,
        related_name="screenshots",
        to="api.game",
      ),
    ),
  ]
