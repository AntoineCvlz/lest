"""Bibliothèque de programmes prêts à l'emploi (« Explorer »)."""

from typing import Any
from uuid import uuid4

import pytest

from apps.training import library
from apps.training.models import Program, ProgramExercise, ProgramSet
from apps.training.tests.factories import make_exercise
from apps.training.tests.test_workouts_api import Athlete

pytestmark = pytest.mark.django_db


@pytest.fixture
def catalog() -> None:
    """Catalogue de test : tous les exercices de la bibliothèque sauf le soulevé de terre."""
    for source_id in library.SOURCE_IDS:
        if source_id != "deadlift":
            make_exercise(name=f"Exercice {source_id}", source_id=source_id, license="")


def post(athlete: Athlete, path: str, body: dict[str, Any]) -> Any:
    return athlete.client.post(
        f"/api/v1{path}", body, content_type="application/json", headers=athlete.headers
    )


@pytest.mark.usefixtures("catalog")
def test_the_library_lists_routines_with_catalogue_exercises_only() -> None:
    alice = Athlete()

    routines = alice.get("/routine-library/").json()

    assert [one["key"] for one in routines] == [one.key for one in library.LIBRARY]
    full_body = routines[0]
    assert (full_body["name"], full_body["days_per_week"]) == ("Full body débutant", 3)
    [a, b] = full_body["days"]
    first = a["exercises"][0]
    assert (first["name"], first["sets"], first["reps"]) == ("Exercice squat", 3, 8)
    # Absent du catalogue importé : omis, sans erreur.
    assert "Exercice deadlift" not in [x["name"] for x in b["exercises"]]
    assert len(b["exercises"]) == 3


@pytest.mark.usefixtures("catalog")
def test_a_library_routine_is_copied_into_a_new_folder_once() -> None:
    alice, folder = Athlete(), uuid4()

    saved = post(alice, "/routine-library/haut-bas/save/", {"program_id": str(folder)})
    again = post(alice, "/routine-library/haut-bas/save/", {"program_id": str(folder)})

    assert (saved.status_code, again.status_code) == (200, 200)
    program = saved.json()
    assert (program["id"], program["name"]) == (str(folder), "Haut / bas")
    assert [day["name"] for day in program["days"]] == ["Haut du corps", "Bas du corps"]
    upper = program["days"][0]["exercises"]
    assert len(upper) == 6
    sets = ProgramSet.objects.filter(program_exercise_id=upper[0]["id"]).order_by("position")
    assert [(one.set_type, one.weight_kg, one.reps) for one in sets] == [("normal", None, 6)] * 4
    assert ProgramExercise.objects.filter(day__program_id=folder).count() == 10
    assert Program.objects.filter(owner=alice.user).count() == 1


@pytest.mark.usefixtures("catalog")
def test_library_copies_stay_within_the_account() -> None:
    alice, bob, folder = Athlete(), Athlete(), uuid4()
    post(alice, "/routine-library/force-5x5/save/", {"program_id": str(folder)})

    # Même dossier visé par un autre compte : refusé, le dossier d'Alice intact.
    response = post(bob, "/routine-library/force-5x5/save/", {"program_id": str(folder)})

    assert response.status_code == 404
    assert Program.objects.get(pk=folder).owner == alice.user


def test_an_unknown_library_routine_is_not_found() -> None:
    alice = Athlete()

    response = post(alice, "/routine-library/inconnu/save/", {"program_id": str(uuid4())})

    assert response.status_code == 404
