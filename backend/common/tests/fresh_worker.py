"""Lancé dans un interpréteur neuf (`spawn`) : rien de Django n'est importé avant `setup()`."""


def registered_tasks() -> list[str]:
    """Tâches connues d'un worker neuf : seules celles trouvées par `autodiscover_tasks`."""
    import django

    django.setup()
    from config.celery import app

    app.loader.import_default_modules()
    return sorted(app.tasks)
