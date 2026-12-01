"""Bibliothèque de programmes prêts à l'emploi (« Explorer », écrans de Hevy).

Contenu rédigé pour Lest : rien de copié d'une autre app. Les exercices sont désignés par leur
identifiant RepDB (`source_id`), comme le seed de démo : aucun nom ni donnée du jeu de
données dans le dépôt (ADR 0006). Un exercice absent du catalogue importé est simplement
omis à l'affichage et à la copie.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class LibraryExercise:
    source_id: str
    sets: int
    reps: int


@dataclass(frozen=True)
class LibraryDay:
    name: str
    exercises: tuple[LibraryExercise, ...]


@dataclass(frozen=True)
class LibraryRoutine:
    key: str
    name: str
    level: str
    days_per_week: int
    description: str
    days: tuple[LibraryDay, ...]


def _x(source_id: str, sets: int, reps: int) -> LibraryExercise:
    return LibraryExercise(source_id=source_id, sets=sets, reps=reps)


LIBRARY: tuple[LibraryRoutine, ...] = (
    LibraryRoutine(
        key="full-body-debutant",
        name="Full body débutant",
        level="Débutant",
        days_per_week=3,
        description=(
            "Deux séances qui alternent (A, B, A puis B, A, B) : tout le corps à chaque fois, "
            "peu d'exercices, des charges qui montent chaque semaine."
        ),
        days=(
            LibraryDay(
                "Full body A",
                (
                    _x("squat", 3, 8),
                    _x("bench-press", 3, 8),
                    _x("seated-cable-row", 3, 10),
                    _x("cable-lateral-raise", 2, 12),
                ),
            ),
            LibraryDay(
                "Full body B",
                (
                    _x("deadlift", 3, 5),
                    _x("seated-barbell-overhead-press", 3, 8),
                    _x("pull-up", 3, 6),
                    _x("walking-lunge", 2, 10),
                ),
            ),
        ),
    ),
    LibraryRoutine(
        key="haut-bas",
        name="Haut / bas",
        level="Intermédiaire",
        days_per_week=4,
        description=(
            "Haut du corps puis bas du corps, deux fois par semaine : plus de volume par muscle "
            "qu'un full body, une récupération facile à caser."
        ),
        days=(
            LibraryDay(
                "Haut du corps",
                (
                    _x("bench-press", 4, 6),
                    _x("seated-cable-row", 4, 8),
                    _x("seated-barbell-overhead-press", 3, 8),
                    _x("pull-up", 3, 8),
                    _x("ez-bar-curl", 2, 12),
                    _x("tricep-pushdown", 2, 12),
                ),
            ),
            LibraryDay(
                "Bas du corps",
                (
                    _x("squat", 4, 6),
                    _x("hip-thrust", 3, 10),
                    _x("leg-press", 3, 12),
                    _x("standing-calf-raise", 4, 12),
                ),
            ),
        ),
    ),
    LibraryRoutine(
        key="push-pull-legs",
        name="Poussée / tirage / jambes",
        level="Intermédiaire",
        days_per_week=3,
        description=(
            "Un jour pour pousser (pectoraux, épaules, triceps), un pour tirer (dos, biceps), un "
            "pour les jambes. À faire une ou deux fois par semaine."
        ),
        days=(
            LibraryDay(
                "Poussée",
                (
                    _x("bench-press", 4, 8),
                    _x("incline-db-press", 3, 10),
                    _x("seated-barbell-overhead-press", 3, 8),
                    _x("cable-lateral-raise", 3, 12),
                    _x("tricep-pushdown", 3, 10),
                ),
            ),
            LibraryDay(
                "Tirage",
                (
                    _x("deadlift", 3, 5),
                    _x("pull-up", 4, 6),
                    _x("seated-cable-row", 3, 10),
                    _x("straight-arm-pulldown", 3, 12),
                    _x("ez-bar-curl", 3, 10),
                ),
            ),
            LibraryDay(
                "Jambes",
                (
                    _x("squat", 4, 6),
                    _x("leg-press", 3, 10),
                    _x("walking-lunge", 3, 10),
                    _x("hip-thrust", 3, 10),
                    _x("standing-calf-raise", 4, 12),
                ),
            ),
        ),
    ),
    LibraryRoutine(
        key="force-5x5",
        name="Force 5x5",
        level="Débutant",
        days_per_week=3,
        description=(
            "Peu d'exercices, lourds, cinq séries de cinq : pour gagner en force sur les grands "
            "mouvements. Deux séances qui alternent."
        ),
        days=(
            LibraryDay(
                "Force A",
                (_x("squat", 5, 5), _x("bench-press", 5, 5), _x("seated-cable-row", 5, 5)),
            ),
            LibraryDay(
                "Force B",
                (
                    _x("squat", 5, 5),
                    _x("seated-barbell-overhead-press", 5, 5),
                    _x("deadlift", 1, 5),
                ),
            ),
        ),
    ),
)

BY_KEY = {routine.key: routine for routine in LIBRARY}
SOURCE_IDS = tuple(
    sorted({exercise.source_id for r in LIBRARY for d in r.days for exercise in d.exercises})
)
