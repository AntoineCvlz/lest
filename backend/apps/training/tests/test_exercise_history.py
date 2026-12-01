"""Historique d'un exercice (fiche d'exercice, onglets Résumé et Historique)."""

from uuid import UUID, uuid4

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.training.models import Exercise
from apps.training.tests.factories import make_exercise
from apps.training.tests.test_workouts_api import Athlete, set_body

pytestmark = pytest.mark.django_db


def workout_with(
    athlete: Athlete, exercise: Exercise, started_at: str, loads: list[str], name: str = ""
) -> UUID:
    workout_id, line_id = uuid4(), uuid4()
    athlete.put(f"/workouts/{workout_id}/", {"started_at": started_at, "name": name})
    athlete.put(
        f"/workout-exercises/{line_id}/",
        {"workout_id": str(workout_id), "exercise_id": str(exercise.pk), "position": 0},
    )
    for position, kg in enumerate(loads):
        athlete.put(f"/sets/{uuid4()}/", set_body(line_id, position=position, weight_kg=kg))
    return workout_id


def test_history_lists_workouts_with_this_exercise_newest_first() -> None:
    alice, bench, squat = Athlete(), make_exercise(), make_exercise(name="Squat")
    older = workout_with(alice, bench, "2026-10-20T17:00:00Z", ["70", "75"], name="Poussée")
    newer = workout_with(alice, bench, "2026-10-27T17:00:00Z", ["80"])
    workout_with(alice, squat, "2026-10-28T17:00:00Z", ["100"])  # autre exercice
    empty, line = uuid4(), uuid4()  # exercice ajouté sans série : absent
    alice.put(f"/workouts/{empty}/", {"started_at": "2026-10-29T17:00:00Z"})
    alice.put(
        f"/workout-exercises/{line}/",
        {"workout_id": str(empty), "exercise_id": str(bench.pk), "position": 0},
    )

    page = alice.get(f"/exercises/{bench.pk}/history/").json()

    assert [item["workout_id"] for item in page["items"]] == [str(newer), str(older)]
    assert [one["weight_kg"] for one in page["items"][1]["sets"]] == [70.0, 75.0]
    assert page["items"][1]["workout_name"] == "Poussée"
    assert page["next_cursor"] is None


def test_history_is_paginated_and_costs_a_fixed_number_of_queries() -> None:
    alice, bench = Athlete(), make_exercise()
    for day in range(1, 6):
        workout_with(alice, bench, f"2026-10-0{day}T17:00:00Z", ["80", "80", "80"])

    with CaptureQueriesContext(connection) as queries:
        first = alice.get(f"/exercises/{bench.pk}/history/?limit=3").json()
    rest = alice.get(f"/exercises/{bench.pk}/history/?limit=3&cursor={first['next_cursor']}")

    assert len(first["items"]) == 3
    assert len(rest.json()["items"]) == 2
    assert len(queries) <= 12


def test_history_never_shows_another_account() -> None:
    alice, bob, bench = Athlete(), Athlete(), make_exercise()
    workout_with(alice, bench, "2026-10-20T17:00:00Z", ["70"])

    assert bob.get(f"/exercises/{bench.pk}/history/").json()["items"] == []


def test_a_bad_cursor_is_refused() -> None:
    alice, bench = Athlete(), make_exercise()

    assert alice.get(f"/exercises/{bench.pk}/history/?cursor=x").status_code == 422
