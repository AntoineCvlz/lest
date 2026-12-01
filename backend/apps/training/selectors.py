import logging
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any
from uuid import UUID

from django.db.models import (
    Count,
    DecimalField,
    DurationField,
    ExpressionWrapper,
    F,
    Prefetch,
    Q,
    QuerySet,
    Sum,
    Value,
)
from django.db.models.functions import Coalesce, TruncDate, TruncWeek
from django.utils import timezone

from apps.accounts.models import User
from common.export import write_stamps
from common.pagination import Page, paginate

from .cardio import LEST_PREFIX
from .measures import VOLUME_KINDS, WORKING_TYPES
from .models import (
    Equipment,
    Exercise,
    Muscle,
    PersonalRecord,
    Program,
    ProgramDay,
    ProgramExercise,
    Set,
    Workout,
    WorkoutExercise,
)

# Recherche : quelques mots, chacun présent dans le nom (sans accents ni casse).
MAX_SEARCH_TERMS = 5

logger = logging.getLogger(__name__)


def search_exercises(
    *,
    query: str = "",
    category: str | None = None,
    muscle_id: int | None = None,
    equipment_id: int | None = None,
    cursor: str | None = None,
    limit: int,
) -> Page[Exercise]:
    """Exercices actifs du catalogue (commun à tous les comptes), par ordre alphabétique ; les
    exercices perso n'y figurent pas (`list_custom_exercises`, ADR 0017).

    Un muscle filtre sur les muscles principaux et secondaires. Lève `InvalidCursorError`.
    """
    exercises = Exercise.objects.filter(is_active=True, owner__isnull=True)
    for term in query.split()[:MAX_SEARCH_TERMS]:
        exercises = exercises.filter(name__unaccent__icontains=term)
    if category is not None:
        exercises = exercises.filter(category=category)
    if muscle_id is not None:
        exercises = exercises.filter(
            Q(muscles__id=muscle_id) | Q(secondary_muscles__id=muscle_id)
        ).distinct()
    if equipment_id is not None:
        exercises = exercises.filter(equipment__id=equipment_id)
    return paginate(
        exercises.prefetch_related("muscles", "equipment", "images"),
        keys=("name", "id"),
        cursor=cursor,
        limit=limit,
    )


def get_exercise(*, owner: User, exercise_id: UUID) -> Exercise | None:
    """Exercice du catalogue, même retiré de RepDB (il reste lisible depuis l'historique), ou
    exercice perso de `owner` ; celui d'un autre compte : `None`."""
    return (
        Exercise.objects.filter(pk=exercise_id)
        .filter(Q(owner__isnull=True) | Q(owner=owner))
        .prefetch_related("muscles", "secondary_muscles", "equipment", "images")
        .first()
    )


def cardio_exercises() -> dict[str, Exercise]:
    """Exercices de cardio de Lest (`training.cardio`) par clé de sport (`running`…)."""
    rows = Exercise.objects.filter(owner__isnull=True, source_id__startswith=LEST_PREFIX)
    return {row.source_id.removeprefix(LEST_PREFIX): row for row in rows if row.source_id}


def list_custom_exercises(*, owner: User) -> list[Exercise]:
    """Exercices perso de `owner`, archivés compris (300 au plus), par ordre alphabétique."""
    return list(
        Exercise.objects.filter(owner=owner).prefetch_related(
            "muscles", "secondary_muscles", "equipment", "images"
        )
    )


def export_custom_exercises(*, owner: User) -> list[dict[str, Any]]:
    """Exercices perso de `owner`, pour l'export RGPD."""
    return [
        {
            "id": str(exercise.pk),
            "name": exercise.name,
            "kind": exercise.kind,
            "category": exercise.category,
            "muscles": [muscle.name for muscle in exercise.muscles.all()],
            "secondary_muscles": [muscle.name for muscle in exercise.secondary_muscles.all()],
            "equipment": [item.name for item in exercise.equipment.all()],
            "is_active": exercise.is_active,
            **write_stamps(exercise),
        }
        for exercise in list_custom_exercises(owner=owner)
    ]


def exercise_filters() -> tuple[list[Muscle], list[Equipment]]:
    """Muscles et équipements utilisés par au moins un exercice actif (valeurs des filtres)."""
    # Catalogue seulement : les filtres ne trahissent pas les exercices perso d'un compte.
    muscles = Muscle.objects.filter(
        Q(primary_exercises__is_active=True, primary_exercises__owner__isnull=True)
        | Q(secondary_exercises__is_active=True, secondary_exercises__owner__isnull=True)
    ).distinct()
    equipment = Equipment.objects.filter(
        exercises__is_active=True, exercises__owner__isnull=True
    ).distinct()
    return list(muscles), list(equipment)


@dataclass(frozen=True)
class WorkoutSummary:
    """Séance et son résumé pour l'historique (séries de travail : hors échauffement)."""

    workout: Workout
    exercise_count: int
    working_set_count: int
    volume_kg: Decimal


_WORKING = Q(exercises__sets__set_type__in=WORKING_TYPES)
_COUNTS_IN_VOLUME = _WORKING & Q(exercises__exercise__kind__in=VOLUME_KINDS)
_VOLUME = ExpressionWrapper(
    F("exercises__sets__weight_kg") * F("exercises__sets__reps"),
    output_field=DecimalField(max_digits=12, decimal_places=2),
)


def list_workouts(
    *, owner: User, ongoing: bool | None = None, cursor: str | None = None, limit: int
) -> tuple[list[WorkoutSummary], str | None]:
    """Séances de `owner` résumées, les plus récentes d'abord, et le curseur suivant ;
    `ongoing` : sans fin (en cours) ou terminées seulement. Lève `InvalidCursorError`.

    Résumé calculé en base, en une requête : volume = somme de poids * reps des séries de
    travail, comme `workout_volume_kg` (CLAUDE.md)."""
    workouts = Workout.objects.filter(owner=owner)
    if ongoing is not None:
        workouts = workouts.filter(ended_at__isnull=ongoing)
    annotated = workouts.annotate(
        exercise_count=Count("exercises", distinct=True),
        working_set_count=Count("exercises__sets", filter=_WORKING),
        volume_kg=Coalesce(
            Sum(_VOLUME, filter=_COUNTS_IN_VOLUME),
            Value(Decimal(0)),
            output_field=DecimalField(max_digits=12, decimal_places=2),
        ),
    )
    page = paginate(
        annotated, keys=("started_at", "id"), cursor=cursor, limit=limit, descending=True
    )
    summaries = [
        # Les annotations sont des attributs d'instance que les stubs ne connaissent pas.
        WorkoutSummary(
            workout=workout,
            exercise_count=workout.__dict__["exercise_count"],
            working_set_count=workout.__dict__["working_set_count"],
            volume_kg=workout.__dict__["volume_kg"],
        )
        for workout in page.items
    ]
    return summaries, page.next_cursor


def exercise_history(
    *, owner: User, exercise_id: UUID, cursor: str | None = None, limit: int
) -> Page[Workout]:
    """Séances de `owner` où cet exercice a des séries, les plus récentes d'abord, avec
    seulement les lignes de cet exercice et leurs séries (`workout.exercises.all()`) : onglets
    Résumé et Historique de la fiche d'exercice. Lève `InvalidCursorError`."""
    workouts = (
        Workout.objects.filter(
            owner=owner, exercises__exercise_id=exercise_id, exercises__sets__isnull=False
        )
        .distinct()
        .prefetch_related(
            Prefetch(
                "exercises",
                queryset=WorkoutExercise.objects.filter(exercise_id=exercise_id)
                .order_by("position", "created_at")
                .prefetch_related(
                    Prefetch(
                        "sets",
                        queryset=Set.objects.order_by("position", "performed_at").prefetch_related(
                            "records"
                        ),
                    )
                ),
            )
        )
    )
    return paginate(
        workouts, keys=("started_at", "id"), cursor=cursor, limit=limit, descending=True
    )


def last_sets(
    *, owner: User, exercise_id: UUID, exclude_workout_id: UUID | None = None
) -> list[Set]:
    """Séries de la dernière séance de `owner` où figure cet exercice (hors `exclude_workout_id`,
    la séance en cours), dans l'ordre : base du pré-remplissage de la charge."""
    items = WorkoutExercise.objects.filter(workout__owner=owner, exercise_id=exercise_id)
    if exclude_workout_id is not None:
        items = items.exclude(workout_id=exclude_workout_id)
    latest = (
        items.filter(sets__isnull=False)
        .order_by("-workout__started_at", "-position", "-id")
        .values_list("pk", flat=True)
        .first()
    )
    if latest is None:
        return []
    return list(
        Set.objects.filter(workout_exercise_id=latest)
        .prefetch_related("records")
        .order_by("position", "performed_at")
    )


def get_workout(*, owner: User, workout_id: UUID) -> Workout | None:
    """Séance de `owner` avec ses exercices et séries, ou `None` (absente ou d'un autre compte)."""
    return (
        Workout.objects.filter(pk=workout_id, owner=owner)
        .prefetch_related(
            Prefetch(
                "exercises",
                queryset=WorkoutExercise.objects.select_related("exercise").prefetch_related(
                    "sets__records", "exercise__images"
                ),
            )
        )
        .first()
    )


def working_sets(sets: list[Set]) -> list[Set]:
    """Séries de travail : l'échauffement ne compte ni dans le volume ni dans les records."""
    return [one for one in sets if one.set_type in WORKING_TYPES]


def workout_volume_kg(workout: Workout) -> Decimal:
    """Volume : somme de poids * reps des séries de travail, pour les types à charge (CLAUDE.md,
    ADR 0017). Recalculé à chaque lecture : une série modifiée ou rejouée donne le même
    résultat (ADR 0003)."""
    total = Decimal(0)
    for item in workout.exercises.all():
        if item.exercise.kind not in VOLUME_KINDS:
            continue
        for one in working_sets(list(item.sets.all())):
            if one.weight_kg is not None and one.reps is not None:
                total += one.weight_kg * one.reps
    return total


# Historique borné : les plus récents seulement (pagination par curseur avec l'écran).
MAX_HISTORY = 200


def records_history(*, owner: User, exercise_id: UUID) -> list[PersonalRecord]:
    """Records successifs de `owner` pour un exercice, du plus ancien au plus récent (les
    `MAX_HISTORY` derniers)."""
    latest = PersonalRecord.objects.filter(owner=owner, exercise_id=exercise_id).order_by(
        "-achieved_at", "-kind"
    )[:MAX_HISTORY]
    return list(reversed(latest))


def _whole(value: Decimal | None) -> int | None:
    return int(value) if value is not None else None


def _number(value: Decimal | None) -> float | None:
    return float(value) if value is not None else None


def _planned_export(row: object) -> dict[str, Any] | None:
    """Série prévue recopiée dans la séance (JSON, décimaux en texte), au format des séries de
    l'export : toutes les colonnes, nombres en clair, rien d'inventé. `None` pour une ligne
    illisible (jamais un 500 qui priverait la personne de tout son export)."""
    if not isinstance(row, dict):
        return None
    decimals = {key: row.get(key) for key in ("weight_kg", "distance_m")}
    try:
        numbers = {
            key: None if value is None else Decimal(str(value)) for key, value in decimals.items()
        }
    except InvalidOperation:
        return None
    if any(value is not None and not value.is_finite() for value in numbers.values()):
        return None
    whole = {key: row.get(key) for key in ("reps", "duration_s")}
    set_type = row.get("set_type")
    if any(value is not None and type(value) is not int for value in whole.values()) or not (
        set_type is None or isinstance(set_type, str)
    ):
        return None
    return {
        "set_type": set_type,
        "weight_kg": _number(numbers["weight_kg"]),
        "reps": whole["reps"],
        "duration_s": whole["duration_s"],
        "distance_m": _number(numbers["distance_m"]),
    }


def _followed_day(workout: Workout, owner: User) -> dict[str, str | None]:
    day = workout.program_day
    if day is None or day.program.owner_id != owner.pk:
        return {"program": None, "program_day": None}
    return {"program": day.program.name, "program_day": day.name}


def _planned_sets_export(rows: object) -> list[dict[str, Any]]:
    exported = [_planned_export(row) for row in rows] if isinstance(rows, list) else [None]
    if None in exported:
        # Message fixe : jamais la valeur (donnée de santé).
        logger.warning("Série prévue illisible, omise de l'export")
    return [row for row in exported if row is not None]


def export_records(*, owner: User) -> list[dict[str, Any]]:
    """Records de `owner` pour l'export RGPD (dérivés de ses séries)."""
    return [
        {
            "exercise": record.exercise.name,
            "kind": record.kind,
            "value": float(record.value),
            "achieved_at": record.achieved_at.isoformat(),
        }
        for record in PersonalRecord.objects.filter(owner=owner).select_related("exercise")
    ]


def _programs(owner: User) -> QuerySet[Program]:
    return Program.objects.filter(owner=owner).prefetch_related(
        Prefetch(
            "days",
            queryset=ProgramDay.objects.prefetch_related(
                Prefetch(
                    "exercises",
                    queryset=ProgramExercise.objects.select_related("exercise").prefetch_related(
                        "exercise__images", "sets"
                    ),
                )
            ),
        )
    )


def list_programs(*, owner: User) -> list[Program]:
    """Programmes de `owner`, avec leurs séances types et exercices (peu nombreux, plafonnés)."""
    return list(_programs(owner))


def get_program(*, owner: User, program_id: UUID) -> Program | None:
    """Programme de `owner`, ou `None` (absent ou d'un autre compte)."""
    return _programs(owner).filter(pk=program_id).first()


def export_programs(*, owner: User) -> list[dict[str, Any]]:
    """Programmes de `owner` pour l'export RGPD, sans identifiants internes."""
    return [
        {
            "name": program.name,
            **write_stamps(program),
            "days": [
                {
                    "name": day.name,
                    "exercises": [
                        {
                            "exercise": planned.exercise.name,
                            "rest_seconds": planned.rest_seconds,
                            "superset": planned.superset,
                            "note": planned.note,
                            "sets": [
                                {
                                    "set_type": one.set_type,
                                    "weight_kg": _number(one.weight_kg),
                                    "reps": one.reps,
                                    "duration_s": one.duration_s,
                                    "distance_m": _number(one.distance_m),
                                }
                                for one in planned.sets.all()
                            ],
                        }
                        for planned in day.exercises.all()
                    ],
                }
                for day in program.days.all()
            ],
        }
        for program in _programs(owner)
    ]


def export_workouts(*, owner: User) -> list[dict[str, Any]]:
    """Séances de `owner` pour l'export RGPD : dates, exercices (nom du catalogue) et séries,
    sans identifiants internes."""
    workouts = (
        Workout.objects.filter(owner=owner)
        .select_related("program_day__program")
        .prefetch_related(
            Prefetch(
                "exercises",
                queryset=WorkoutExercise.objects.select_related("exercise").prefetch_related(
                    "sets"
                ),
            )
        )
    )
    return [
        {
            "started_at": workout.started_at.isoformat(),
            "ended_at": workout.ended_at.isoformat() if workout.ended_at else None,
            # Note, fréquence cardiaque et ressenti déchiffrés pour l'export (ADR 0017).
            "name": workout.name,
            "note": workout.note,
            "avg_heart_rate": _whole(workout.avg_heart_rate),
            "feeling": _whole(workout.feeling),
            **write_stamps(workout),
            # Programme et séance type suivis, tant qu'ils existent (la séance leur survit) :
            # leurs noms actuels. Propriétaire revérifié (défense en profondeur).
            **_followed_day(workout, owner),
            "exercises": [
                {
                    "exercise": item.exercise.name,
                    "rest_seconds": item.rest_seconds,
                    "superset": item.superset,
                    "note": item.note,
                    # Cible recopiée du programme : seule trace une fois le programme supprimé.
                    "target_sets": item.target_sets,
                    "target_reps": item.target_reps,
                    "planned_sets": _planned_sets_export(item.planned_sets),
                    **write_stamps(item),
                    "sets": [
                        {
                            "set_type": one.set_type,
                            "weight_kg": _number(one.weight_kg),
                            "reps": one.reps,
                            "duration_s": one.duration_s,
                            "distance_m": _number(one.distance_m),
                            "rpe": _number(one.rpe),
                            "performed_at": one.performed_at.isoformat(),
                            **write_stamps(one),
                        }
                        for one in item.sets.all()
                    ],
                }
                for item in workout.exercises.all()
            ],
        }
        for workout in workouts.order_by("started_at")
    ]


# --- Tableau de bord (ADR 0013) ---------------------------------------------------------------


@dataclass(frozen=True)
class WorkoutWeek:
    """Séances terminées d'une semaine (lundi en heure locale), leur durée totale et la distance
    de leurs séries de travail (cardio, ADR 0017)."""

    week: date
    workouts: int
    duration_s: int
    distance_m: Decimal = Decimal(0)


@dataclass(frozen=True)
class MuscleWeek:
    """Séries de travail d'une semaine pour un muscle principal, et leur volume (poids * reps)."""

    week: date
    muscle: str
    sets: int
    volume_kg: Decimal


def _week(value: datetime | date) -> date:
    """Lundi de la semaine renvoyé par `TruncWeek` (heure locale)."""
    return timezone.localtime(value).date() if isinstance(value, datetime) else value


def _local_bounds(start: date, end: date) -> tuple[datetime, datetime]:
    zone = timezone.get_current_timezone()
    return (
        datetime.combine(start, time.min, tzinfo=zone),
        datetime.combine(end + timedelta(days=1), time.min, tzinfo=zone),
    )


def weekly_training(
    *, owner: User, start: date, end: date
) -> tuple[list[WorkoutWeek], list[MuscleWeek]]:
    """Séances terminées de `owner` commencées du `start` au `end` (heure locale), par semaine,
    et volume par muscle principal des séries de travail (CLAUDE.md : échauffement exclu). Un
    exercice à plusieurs muscles principaux compte pour chacun ; semaines sans rien omises."""
    since, until = _local_bounds(start, end)
    finished = Workout.objects.filter(
        owner=owner, ended_at__isnull=False, started_at__gte=since, started_at__lt=until
    )
    zone = timezone.get_current_timezone()
    # Agrégé en base (séries en clair) : mémoire et requêtes constantes, quel que soit le volume.
    workout_rows = (
        finished.annotate(week=TruncWeek("started_at", tzinfo=zone))
        .values("week")
        .annotate(
            count=Count("id"),
            duration=Sum(
                ExpressionWrapper(F("ended_at") - F("started_at"), output_field=DurationField())
            ),
        )
    )
    weeks = {
        _week(row["week"]): (int(row["count"]), int(row["duration"].total_seconds()))
        for row in workout_rows
    }
    distance_rows = (
        Set.objects.filter(
            workout_exercise__workout__in=finished,
            set_type__in=WORKING_TYPES,
            distance_m__isnull=False,
        )
        .annotate(week=TruncWeek("workout_exercise__workout__started_at", tzinfo=zone))
        .values("week")
        .annotate(distance=Sum("distance_m"))
    )
    distances = {_week(row["week"]): Decimal(row["distance"]) for row in distance_rows}
    set_rows = (
        Set.objects.filter(
            workout_exercise__workout__in=finished,
            set_type__in=WORKING_TYPES,
            workout_exercise__exercise__muscles__isnull=False,
        )
        .annotate(week=TruncWeek("workout_exercise__workout__started_at", tzinfo=zone))
        .values("week", "workout_exercise__exercise__muscles__name")
        .annotate(
            sets=Count("id"),
            volume=Coalesce(
                Sum(
                    ExpressionWrapper(
                        F("weight_kg") * F("reps"),
                        output_field=DecimalField(max_digits=14, decimal_places=2),
                    ),
                    filter=Q(workout_exercise__exercise__kind__in=VOLUME_KINDS),
                ),
                Value(Decimal(0)),
                output_field=DecimalField(max_digits=14, decimal_places=2),
            ),
        )
    )
    volume = {
        (_week(row["week"]), str(row["workout_exercise__exercise__muscles__name"])): (
            int(row["sets"]),
            Decimal(row["volume"]),
        )
        for row in set_rows
    }
    return (
        [
            WorkoutWeek(week=w, workouts=c, duration_s=d, distance_m=distances.get(w, Decimal(0)))
            for w, (c, d) in sorted(weeks.items())
        ],
        [
            MuscleWeek(week=w, muscle=m, sets=n, volume_kg=v)
            for (w, m), (n, v) in sorted(volume.items())
        ],
    )


TOP_EXERCISES = 5


@dataclass(frozen=True)
class StatsWeek:
    """Une semaine (lundi, heure locale) : séances terminées, durée, et séries de travail
    (nombre, répétitions, volume des exercices à charge)."""

    week: date
    workouts: int
    duration_s: int
    sets: int
    reps: int
    volume_kg: Decimal


@dataclass(frozen=True)
class MuscleSets:
    muscle: str
    sets: int


@dataclass(frozen=True)
class ExerciseSets:
    exercise: Exercise
    sets: int
    workouts: int


@dataclass(frozen=True)
class TrainingStats:
    weeks: list[StatsWeek]
    days: list[date]
    muscles: list[MuscleSets]
    exercises: list[ExerciseSets]
    records: int


def training_stats(*, owner: User, start: date, end: date) -> TrainingStats:
    """Statistiques du profil (écrans de Hevy) sur les séances terminées de `owner` commencées
    du `start` au `end` (heure locale) : semaines, jours entraînés (calendrier), séries de
    travail par muscle principal, exercices les plus faits, records battus. Agrégé en base :
    nombre de requêtes constant, quelle que soit la période (366 jours au plus)."""
    since, until = _local_bounds(start, end)
    zone = timezone.get_current_timezone()
    finished = Workout.objects.filter(
        owner=owner, ended_at__isnull=False, started_at__gte=since, started_at__lt=until
    )
    workout_rows = (
        finished.annotate(week=TruncWeek("started_at", tzinfo=zone))
        .values("week")
        .annotate(
            count=Count("id"),
            duration=Sum(
                ExpressionWrapper(F("ended_at") - F("started_at"), output_field=DurationField())
            ),
        )
    )
    working = Set.objects.filter(workout_exercise__workout__in=finished, set_type__in=WORKING_TYPES)
    set_rows = (
        working.annotate(week=TruncWeek("workout_exercise__workout__started_at", tzinfo=zone))
        .values("week")
        .annotate(
            set_count=Count("id"),
            total_reps=Coalesce(Sum("reps"), Value(0)),
            total_volume=Coalesce(
                Sum(
                    ExpressionWrapper(
                        F("weight_kg") * F("reps"),
                        output_field=DecimalField(max_digits=14, decimal_places=2),
                    ),
                    filter=Q(workout_exercise__exercise__kind__in=VOLUME_KINDS),
                ),
                Value(Decimal(0)),
                output_field=DecimalField(max_digits=14, decimal_places=2),
            ),
        )
    )
    empty: tuple[int, int, Decimal] = (0, 0, Decimal(0))
    per_week: dict[date, tuple[int, int, Decimal]] = {
        _week(row["week"]): (
            int(row["set_count"]),
            int(row["total_reps"]),
            Decimal(row["total_volume"]),
        )
        for row in set_rows
    }
    weeks = []
    for row in workout_rows:
        week = _week(row["week"])
        sets, reps, volume = per_week.get(week, empty)
        weeks.append(
            StatsWeek(
                week=week,
                workouts=int(row["count"]),
                duration_s=int(row["duration"].total_seconds()),
                sets=sets,
                reps=reps,
                volume_kg=volume,
            )
        )
    days = sorted(
        set(
            finished.annotate(day=TruncDate("started_at", tzinfo=zone)).values_list(
                "day", flat=True
            )
        )
    )
    muscles = [
        MuscleSets(muscle=str(row["workout_exercise__exercise__muscles__name"]), sets=row["sets"])
        for row in working.filter(workout_exercise__exercise__muscles__isnull=False)
        .values("workout_exercise__exercise__muscles__name")
        .annotate(sets=Count("id"))
        .order_by("-sets", "workout_exercise__exercise__muscles__name")
    ]
    top = list(
        working.values("workout_exercise__exercise_id")
        .annotate(sets=Count("id"), workouts=Count("workout_exercise__workout_id", distinct=True))
        .order_by("-sets", "workout_exercise__exercise_id")[:TOP_EXERCISES]
    )
    found = Exercise.objects.in_bulk([row["workout_exercise__exercise_id"] for row in top])
    exercises = [
        ExerciseSets(
            exercise=found[row["workout_exercise__exercise_id"]],
            sets=row["sets"],
            workouts=row["workouts"],
        )
        for row in top
        if row["workout_exercise__exercise_id"] in found
    ]
    records = PersonalRecord.objects.filter(
        owner=owner, set__workout_exercise__workout__in=finished
    ).count()
    return TrainingStats(
        weeks=sorted(weeks, key=lambda one: one.week),
        days=days,
        muscles=muscles,
        exercises=exercises,
        records=records,
    )


def library_exercises(source_ids: tuple[str, ...]) -> dict[str, Exercise]:
    """Exercices actifs du catalogue désignés par la bibliothèque de programmes, par
    `source_id` ; ceux qui manquent au catalogue importé sont absents."""
    rows = Exercise.objects.filter(
        owner__isnull=True, is_active=True, source_id__in=source_ids
    ).prefetch_related("images")
    return {row.source_id: row for row in rows if row.source_id}
