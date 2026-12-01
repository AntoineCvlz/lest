"""Copier une séance et l'enregistrer comme routine (écrans de Hevy, ADR 0017)."""

from typing import Any
from uuid import UUID, uuid4

import pytest

from apps.training import services
from apps.training.models import Exercise, ProgramExercise, ProgramSet, WorkoutExercise
from apps.training.tests.factories import make_exercise
from apps.training.tests.test_programs import program
from apps.training.tests.test_workouts_api import STARTED, Athlete, set_body

pytestmark = pytest.mark.django_db

ENDED = "2026-10-30T18:10:00Z"


@pytest.fixture
def alice() -> Athlete:
    return Athlete()


@pytest.fixture
def bench() -> Exercise:
    return make_exercise()


def done_workout(athlete: Athlete, exercise: Exercise, name: str = "Poussée lourde") -> UUID:
    """Séance terminée : un échauffement et deux séries de travail, repos et note propres."""
    workout_id, line_id = uuid4(), uuid4()
    athlete.put(
        f"/workouts/{workout_id}/", {"started_at": STARTED, "ended_at": ENDED, "name": name}
    )
    athlete.put(
        f"/workout-exercises/{line_id}/",
        {
            "workout_id": str(workout_id),
            "exercise_id": str(exercise.pk),
            "position": 0,
            "rest_seconds": 150,
            "note": "Banc cran 3",
        },
    )
    rows = [("warmup", "40", 10), ("normal", "80", 8), ("normal", "82.5", 6)]
    for position, (set_type, kg, reps) in enumerate(rows):
        body = set_body(line_id, position=position, weight_kg=kg, reps=reps, set_type=set_type)
        assert athlete.put(f"/sets/{uuid4()}/", body).status_code == 201
    return workout_id


def post(athlete: Athlete, path: str, body: dict[str, Any]) -> Any:
    return athlete.client.post(
        f"/api/v1{path}", body, content_type="application/json", headers=athlete.headers
    )


# --- Copier une séance ------------------------------------------------------------------------


def test_a_copied_workout_gets_the_exercises_and_done_sets_as_planned(
    alice: Athlete, bench: Exercise
) -> None:
    source = done_workout(alice, bench)
    copy_id = uuid4()

    started = alice.put(
        f"/workouts/{copy_id}/", {"started_at": STARTED, "copy_of_workout_id": str(source)}
    )

    assert started.status_code == 201
    detail = alice.get(f"/workouts/{copy_id}/").json()
    assert detail["name"] == "Poussée lourde"
    [item] = detail["exercises"]
    source_item = WorkoutExercise.objects.get(workout_id=source)
    assert item["id"] == str(services.copied_exercise_id(copy_id, source_item.pk))
    assert (item["rest_seconds"], item["note"], item["sets"]) == (150, "Banc cran 3", [])
    assert [(row["set_type"], row["weight_kg"], row["reps"]) for row in item["planned_sets"]] == [
        ("warmup", 40.0, 10),
        ("normal", 80.0, 8),
        ("normal", 82.5, 6),
    ]
    assert (item["target_sets"], item["target_reps"]) == (2, 8)
    # Rejeu : rien de recopié deux fois.
    replay = alice.put(
        f"/workouts/{copy_id}/", {"started_at": STARTED, "copy_of_workout_id": str(source)}
    )
    assert replay.status_code == 200
    assert WorkoutExercise.objects.filter(workout_id=copy_id).count() == 1


def test_another_account_workout_cannot_be_copied(alice: Athlete, bench: Exercise) -> None:
    source = done_workout(alice, bench)
    bob = Athlete()

    response = bob.put(
        f"/workouts/{uuid4()}/", {"started_at": STARTED, "copy_of_workout_id": str(source)}
    )

    assert response.status_code == 422
    assert response.json()["errors"] == [{"loc": ["copy_of_workout_id"], "type": "unknown"}]


def test_a_workout_follows_a_routine_or_copies_a_workout_not_both(
    alice: Athlete, bench: Exercise
) -> None:
    body = {
        "started_at": STARTED,
        "copy_of_workout_id": str(done_workout(alice, bench)),
        "program_day_id": str(uuid4()),
    }

    assert alice.put(f"/workouts/{uuid4()}/", body).status_code == 422


# --- Enregistrer comme routine ----------------------------------------------------------------


def test_a_workout_is_saved_as_a_new_routine_of_a_folder(alice: Athlete, bench: Exercise) -> None:
    source = done_workout(alice, bench)
    folder, day_id = program(alice), uuid4()

    response = post(
        alice,
        f"/workouts/{source}/save-as-routine/",
        {"program_id": str(folder), "day_id": str(day_id), "name": "Poussée A"},
    )

    assert response.status_code == 200
    [day] = response.json()["days"]
    assert (day["id"], day["name"], day["position"]) == (str(day_id), "Poussée A", 0)
    [planned] = day["exercises"]
    assert (planned["exercise_id"], planned["rest_seconds"], planned["note"]) == (
        str(bench.pk),
        150,
        "Banc cran 3",
    )
    rows = ProgramSet.objects.filter(program_exercise_id=planned["id"]).order_by("position")
    assert [(row.set_type, float(row.weight_kg or 0), row.reps) for row in rows] == [
        ("warmup", 40.0, 10),
        ("normal", 80.0, 8),
        ("normal", 82.5, 6),
    ]
    # Rejeu : la même routine, sans doublon.
    again = post(
        alice,
        f"/workouts/{source}/save-as-routine/",
        {"program_id": str(folder), "day_id": str(day_id), "name": "Poussée A"},
    )
    assert again.status_code == 200
    assert ProgramExercise.objects.filter(day_id=day_id).count() == 1


def test_saving_as_routine_stays_within_the_account(alice: Athlete, bench: Exercise) -> None:
    source = done_workout(alice, bench)
    bob = Athlete()
    body = {"program_id": str(program(bob)), "day_id": str(uuid4()), "name": "Copie"}

    assert post(bob, f"/workouts/{source}/save-as-routine/", body).status_code == 404
    refused = post(
        alice,
        f"/workouts/{source}/save-as-routine/",
        body,  # dossier de Bob
    )
    assert refused.status_code == 422
    assert refused.json()["errors"] == [{"loc": ["program_id"], "type": "unknown"}]


def test_saving_into_a_full_routine_adds_no_exercise(
    alice: Athlete, bench: Exercise, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(services, "MAX_EXERCISES_PER_DAY", 1)
    folder, day_id = program(alice), uuid4()
    first = done_workout(alice, bench)
    body = {"program_id": str(folder), "day_id": str(day_id), "name": "Poussée A"}
    assert post(alice, f"/workouts/{first}/save-as-routine/", body).status_code == 200

    # Même routine visée depuis une autre séance : déjà pleine, rien n'est ajouté.
    second = done_workout(alice, make_exercise(name="Squat"))
    assert post(alice, f"/workouts/{second}/save-as-routine/", body).status_code == 200

    assert ProgramExercise.objects.filter(day_id=day_id).count() == 1
