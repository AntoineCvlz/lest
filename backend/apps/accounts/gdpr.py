"""Registre RGPD : quelles tables liées à un compte sont exportées, lesquelles ne le sont pas.

`test_gdpr.py` échoue si une table référençant `User` n'apparaît dans aucun des deux : chaque
nouveau domaine (séances, poids, repas…) doit rejoindre l'export, ou justifier son exclusion.
Dans les deux cas, ses lignes sont supprimées avec le compte (`on_delete=CASCADE`).
"""

from common.export import STAMPS

EXPORTED_MODELS = {
    "accounts.profile",
    "account.emailaddress",
    "mfa.authenticator",
    "usersessions.usersession",
    "training.workout",  # avec ses exercices de séance et ses séries
    "training.personalrecord",
    "training.program",  # avec ses séances types et leurs exercices
    "training.exercise",  # exercices perso seulement (ADR 0017)
    "body.bodyweight",
    "body.bodymeasurement",
    "body.progressphoto",
    "nutrition.food",  # aliments perso seulement
    "nutrition.journalentry",
    "nutrition.waterintake",
    "nutrition.nutritiontarget",
}

EXCLUDED_FROM_EXPORT = {
    # Auteur des actions d'administration (compte du personnel). Les entrées qui *visent* un
    # membre n'ont pas de clé étrangère vers lui : `delete_account` les purge explicitement.
    "admin.logentry": "journal des actions d'administration, dont l'auteur est le personnel",
}

# --- Champs -----------------------------------------------------------------------------------
# Une table exportée peut gagner une colonne que l'export oublie : `test_gdpr.py` exige que chaque
# champ de nos tables exportées (et de leurs tables filles) soit exporté ou exclu avec une raison.
# Les tables d'allauth (adresses, facteurs, sessions) suivent leur propre schéma : hors registre.

THIRD_PARTY_MODELS = {"account.emailaddress", "mfa.authenticator", "usersessions.usersession"}

# Tables filles d'une table exportée qui ne portent jamais de donnée d'un compte.
CATALOGUE_ONLY_MODELS = {
    "training.exerciseimage": "images du catalogue RepDB, importées : un exercice perso n'en a pas",
}

_KEYS = "identifiant interne ou lien vers la ligne parente (structure de l'export)"
_ORDER = "rang dans la liste : l'ordre de l'export le reproduit"
_OWNER = "le compte lui-même"


def _technical(*names: str) -> dict[str, str]:
    reasons = {"owner": _OWNER, "position": _ORDER}
    return {name: reasons.get(name, _KEYS) for name in names}


EXPORTED_FIELDS: dict[str, set[str]] = {
    "accounts.profile": {
        "height_m",
        "goal",
        "unit_system",
        "one_rm_formula",
        "default_rest_seconds",
        "onboarded_at",
        "updated_at",
    },
    "training.workout": {
        "program_day",  # noms du programme et de la séance type suivis
        "started_at",
        "ended_at",
        "name",
        "note",
        "avg_heart_rate",
        "feeling",
        *STAMPS,
    },
    "training.workoutexercise": {
        "exercise",
        "target_sets",
        "target_reps",
        "planned_sets",
        "rest_seconds",
        "superset",
        "note",
        *STAMPS,
    },
    "training.set": {
        "weight_kg",
        "reps",
        "duration_s",
        "distance_m",
        "rpe",
        "set_type",
        "performed_at",
        *STAMPS,
    },
    "training.personalrecord": {"exercise", "kind", "value", "achieved_at"},
    "training.program": {"name", *STAMPS},
    "training.programday": {"name"},
    "training.programexercise": {"exercise", "rest_seconds", "superset", "note"},
    "training.programset": {"set_type", "weight_kg", "reps", "duration_s", "distance_m"},
    "training.exercise": {
        "id",  # exercice perso : sa référence stable
        "name",
        "kind",
        "category",
        "muscles",
        "secondary_muscles",
        "equipment",
        "is_active",
        *STAMPS,
    },
    "body.bodyweight": {"date", "weight_kg", *STAMPS},
    "body.bodymeasurement": {"date", "site", "length_m", *STAMPS},
    "body.progressphoto": {"id", "date", "pose", *STAMPS},
    "nutrition.food": {
        "name",
        "brand",
        "kcal_100g",
        "protein_100g",
        "carbs_100g",
        "fat_100g",
        "serving_g",
        "is_active",
        "updated_at",
    },
    "nutrition.journalentry": {
        "date",
        "meal",
        "name",
        "grams",
        # Exportés en valeurs de la portion (kcal, protéines…) calculées depuis ces colonnes.
        "kcal_100g",
        "protein_100g",
        "carbs_100g",
        "fat_100g",
        *STAMPS,
    },
    "nutrition.waterintake": {"date", "ml", "updated_at"},
    "nutrition.nutritiontarget": {
        "sex",
        "birth_date",
        "activity",
        "kcal",
        "protein_g",
        "carbs_g",
        "fat_g",
        "updated_at",
    },
}

NOT_EXPORTED_FIELDS: dict[str, dict[str, str]] = {
    "accounts.profile": {"user": _OWNER},
    "training.workout": _technical("id", "owner"),
    "training.workoutexercise": _technical("id", "workout", "position"),
    "training.set": _technical("id", "workout_exercise", "position"),
    "training.personalrecord": {
        **_technical("id", "owner"),
        "set": "série d'origine : déjà dans sa séance, à la date `achieved_at`",
    },
    "training.program": _technical("id", "owner"),
    "training.programday": _technical("id", "program", "position"),
    "training.programexercise": _technical("id", "day", "position"),
    "training.programset": _technical("id", "program_exercise", "position"),
    "training.exercise": {
        **_technical("owner"),
        "source_id": "catalogue RepDB seulement, vide pour un exercice perso",
        "name_language": "catalogue RepDB seulement (noms anglais)",
        "license": "catalogue RepDB seulement",
        "license_author": "catalogue RepDB seulement",
    },
    "body.bodyweight": _technical("id", "owner"),
    "body.bodymeasurement": _technical("id", "owner"),
    "body.progressphoto": {
        **_technical("owner"),
        "file_key": "clé de stockage du fichier chiffré ; l'image est dans l'archive des photos",
    },
    "nutrition.food": {
        **_technical("id", "owner"),
        "source": "toujours « custom » pour un aliment perso",
        "source_code": "code de la source (Ciqual, Open Food Facts), vide pour un aliment perso",
        "fetched_at": "date de copie depuis Open Food Facts, vide pour un aliment perso",
    },
    "nutrition.journalentry": {
        **_technical("id", "owner"),
        "food_ref": "aliment d'origine : nom et valeurs sont recopiés dans l'entrée (ADR 0010)",
    },
    "nutrition.waterintake": _technical("id", "owner"),
    "nutrition.nutritiontarget": _technical("id", "owner"),
}
