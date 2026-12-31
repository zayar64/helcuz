from django.db import migrations, models


def group_to_round_robin(apps, schema_editor):
    """The old "group" format becomes round robin; group_count keeps the table count."""
    Stage = apps.get_model("api", "Stage")
    Stage.objects.filter(format="group").update(format="round_robin")


def round_robin_to_group(apps, schema_editor):
    """Reversing can't tell which round robins were groups, so keep them as round robin."""


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0003_stage_grand_final_best_of'),
    ]

    operations = [
        migrations.AlterField(
            model_name='stage',
            name='format',
            field=models.CharField(choices=[('round_robin', 'Round robin'), ('single_elim', 'Single elimination'), ('double_elim', 'Double elimination')], max_length=20),
        ),
        migrations.RunPython(group_to_round_robin, round_robin_to_group),
    ]
