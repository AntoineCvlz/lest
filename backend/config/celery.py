import os

from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")

app = Celery("lest")
app.config_from_object("django.conf:settings", namespace="CELERY")
# Tâches de toutes les apps installées (`tasks.py`), plus `common` qui n'en est pas une.
# Une liste écrite à la main oubliait `body` et `nutrition` : le worker refusait leurs tâches
# planifiées (test : chaque tâche de `CELERY_BEAT_SCHEDULE` est connue d'un worker neuf).
app.autodiscover_tasks()
app.autodiscover_tasks(["common"])
