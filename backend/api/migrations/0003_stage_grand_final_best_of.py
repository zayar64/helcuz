from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0002_alter_tournament_scheduled_start'),
    ]

    operations = [
        migrations.AddField(
            model_name='stage',
            name='grand_final_best_of',
            field=models.PositiveSmallIntegerField(blank=True, null=True),
        ),
    ]
