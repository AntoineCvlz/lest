"""Statistiques d'entraînement du profil (écrans de Hevy) : `GET /insights/training/`."""

from uuid import UUID, uuid4

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.training.models import Exercise, Muscle
from apps.training.tests.factories import make_exercise
from apps.training.tests.test_workouts_api import Athlete, set_body

pytestmark = pytest.mark.django_db

PERIOD = "start=2026-10-01&end=2026-10-31"


def session(
    athlete: Athlete,
    exercise: Exercise,
    started_at: str,
    ended_at: str | None,
    sets: list[tuple[str, str, int]],
) -> UUID:
    workout_id, line_id = uuid4(), uuid4()
    athlete.put(f"/workouts/{workout_id}/", {"started_at": started_at, "ended_at": ended_at})
    athlete.put(
        f"/workout-exercises/{line_id}/",
        {"workout_id": str(workout_id), "exercise_id": str(exercise.pk), "position": 0},
    )
    for position, (set_type, kg, reps) in enumerate(sets):
        body = set_body(line_id, position=position, weight_kg=kg, reps=reps, set_type=set_type)
        assert athlete.put(f"/sets/{uuid4()}/", body).status_code == 201
    return workout_id


@pytest.fixture
def bench() -> Exercise:
    exercise = make_exercise()
    exercise.muscles.add(
        Muscle.objects.create(code="pectoralis", name="Grand pectoral", is_front=True)
    )
    return exercise


def test_stats_sum_finished_workouts_by_week_day_muscle_and_exercise(bench: Exercise) -> None:
    alice = Athlete()
    # Lundi 2026-10-05 et jeudi 2026-10-08 : même semaine ; puis 2026-10-13.
    session(
        alice,
        bench,
        "2026-10-05T17:00:00Z",
        "2026-10-05T18:00:00Z",
        [("warmup", "40", 10), ("normal", "80", 8), ("normal", "80", 7)],
    )
    session(alice, bench, "2026-10-08T17:00:00Z", "2026-10-08T17:30:00Z", [("normal", "85", 5)])
    session(alice, bench, "2026-10-13T17:00:00Z", "2026-10-13T18:00:00Z", [("normal", "90", 3)])
    session(alice, bench, "2026-10-14T17:00:00Z", None, [("normal", "95", 1)])  # en cours

    stats = alice.get(f"/insights/training/?{PERIOD}").json()

    assert stats["weeks"] == [
        {
            "week": "2026-10-05",
            "workouts": 2,
            "duration_s": 5400,
            "sets": 3,
            "reps": 20,
            "volume_kg": 80 * 8 + 80 * 7 + 85 * 5,
        },
        {
            "week": "2026-10-12",
            "workouts": 1,
            "duration_s": 3600,
            "sets": 1,
            "reps": 3,
            "volume_kg": 270.0,
        },
    ]
    assert stats["days"] == ["2026-10-05", "2026-10-08", "2026-10-13"]
    assert stats["muscles"] == [{"muscle": "Grand pectoral", "sets": 4}]
    assert stats["exercises"] == [
        {
            "exercise_id": str(bench.pk),
            "name": bench.name,
            "name_language": bench.name_language,
            "sets": 4,
            "workouts": 3,
        }
    ]
    assert stats["records"] >= 1


def test_stats_never_count_another_account_and_cost_constant_queries(bench: Exercise) -> None:
    alice, bob = Athlete(), Athlete()
    for day in range(1, 8):
        session(
            alice,
            bench,
            f"2026-10-0{day}T17:00:00Z",
            f"2026-10-0{day}T18:00:00Z",
            [("normal", "80", 8)],
        )

    with CaptureQueriesContext(connection) as queries:
        response = alice.get(f"/insights/training/?{PERIOD}")
    empty = bob.get(f"/insights/training/?{PERIOD}").json()

    assert response.status_code == 200
    assert len(queries) <= 15
    assert empty == {"weeks": [], "days": [], "muscles": [], "exercises": [], "records": 0}


def test_stats_period_is_bounded() -> None:
    alice = Athlete()

    assert alice.get("/insights/training/?start=2025-01-01&end=2026-10-31").status_code == 422
