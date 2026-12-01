"""Aides communes à l'export RGPD (`apps.accounts.selectors.export_account`)."""

from __future__ import annotations

from datetime import datetime

STAMPS = ("created_at", "updated_at")


def write_stamps(row: object) -> dict[str, str]:
    """Horodatages d'écriture d'une ligne (création, dernière modification), en ISO 8601.

    Ils datent la saisie, à distinguer de la date saisie (une pesée du lundi notée le mardi) :
    données personnelles couvertes par le droit d'accès (RGPD, art. 15). Seuls ceux que la table
    possède sont rendus.
    """
    return {
        name: value.isoformat()
        for name in STAMPS
        if isinstance(value := getattr(row, name, None), datetime)
    }
