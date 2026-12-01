"""Aide des tests de l'export RGPD."""

from __future__ import annotations

from typing import Any

from common.export import STAMPS


def without_stamps(value: Any) -> Any:
    """Copie d'un morceau d'export sans les horodatages d'écriture (vérifiés par `test_gdpr.py`),
    pour comparer les valeurs saisies à une forme attendue exacte."""
    if isinstance(value, dict):
        return {key: without_stamps(item) for key, item in value.items() if key not in STAMPS}
    if isinstance(value, list):
        return [without_stamps(item) for item in value]
    return value
