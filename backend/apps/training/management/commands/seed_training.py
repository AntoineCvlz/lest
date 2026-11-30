from typing import Any

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError, CommandParser
from django.utils import timezone

from apps.training import demo, services
from apps.training.measures import COLUMNS
from apps.training.models import Exercise

DEMO_EMAIL = "demo@example.com"


class Command(BaseCommand):
    help = (
        "Séances de démo (dev uniquement) : programme et 8 semaines de poussée, tirage et "
        f"jambes pour le compte {DEMO_EMAIL} (ou --email). Exige le catalogue "
        "(import_exercises). Relançable : rien n'est dupliqué."
    )

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("--email", default=DEMO_EMAIL)

    def handle(self, *args: Any, email: str, **options: Any) -> None:
        if not settings.DEBUG:
            raise CommandError("Données de démo réservées au développement (DEBUG=True).")
        owner = get_user_model().objects.filter(email=email).first()
        if owner is None:
            raise CommandError(f"Compte {email} introuvable : lancer d'abord seed_demo.")
        exercises = Exercise.objects.filter(source_id__in=demo.SOURCE_IDS, is_active=True)
        catalog = {exercise.source_id: exercise.pk for exercise in exercises}
        # Le programme prévoit des charges ; un exercice au poids du corps n'en reçoit pas
        # (le type vient du catalogue, ADR 0017).
        loaded = {
            exercise.source_id for exercise in exercises if "weight_kg" in COLUMNS[exercise.kind]
        }
        missing = sorted(set(demo.SOURCE_IDS) - set(catalog))
        if missing:
            raise CommandError(
                f"Exercices absents du catalogue : {', '.join(missing)}. Lancer import_exercises."
            )

        program_id, days = demo.program()
        services.put_program(owner=owner, program_id=program_id, name=demo.PROGRAM_NAME)
        for day in days:
            services.put_program_day(
                owner=owner,
                day_id=day.id,
                program_id=program_id,
                name=day.name,
                position=day.position,
            )
            for target in day.exercises:
                services.put_program_exercise(
                    owner=owner,
                    program_exercise_id=target.id,
                    day_id=day.id,
                    exercise_id=catalog[target.source_id],
                    position=target.position,
                    initial_sets=[
                        services.PlannedSetValues(position=position, reps=target.target_reps)
                        for position in range(target.target_sets)
                    ],
                )

        workouts = demo.plan(today=timezone.localdate())
        for workout in workouts:
            services.put_workout(
                owner=owner,
                workout_id=workout.id,
                started_at=workout.started_at,
                ended_at=workout.ended_at,
            )
            for item in workout.exercises:
                services.put_workout_exercise(
                    owner=owner,
                    workout_exercise_id=item.id,
                    workout_id=workout.id,
                    exercise_id=catalog[item.source_id],
                    position=item.position,
                )
                for one in item.sets:
                    services.put_set(
                        owner=owner,
                        set_id=one.id,
                        workout_exercise_id=item.id,
                        values=services.SetValues(
                            position=one.position,
                            performed_at=one.performed_at,
                            set_type=one.set_type,
                            weight_kg=one.weight_kg if item.source_id in loaded else None,
                            reps=one.reps,
                            rpe=one.rpe,
                        ),
                    )
        sets = sum(len(item.sets) for workout in workouts for item in workout.exercises)
        self.stdout.write(
            f"Séances de démo prêtes : programme « {demo.PROGRAM_NAME} », "
            f"{len(workouts)} séances, {sets} séries."
        )
