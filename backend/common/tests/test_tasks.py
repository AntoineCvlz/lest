import os
from concurrent.futures import ProcessPoolExecutor
from datetime import timedelta
from multiprocessing import get_context

import pytest
from celery.schedules import crontab
from django.conf import settings
from django.contrib.sessions.backends.db import SessionStore
from django.contrib.sessions.models import Session
from django.utils import timezone

from common.tasks import clear_expired_sessions, ping
from common.tests.fresh_worker import registered_tasks


def test_ping_task_runs_through_celery() -> None:
    assert ping.delay().get(timeout=1) == "pong"


@pytest.mark.django_db
def test_expired_sessions_are_cleared_and_live_ones_kept() -> None:
    expired, live = SessionStore(), SessionStore()
    for store in (expired, live):
        store["defi"] = "x"
        store.save()
    Session.objects.filter(session_key=expired.session_key).update(
        expire_date=timezone.now() - timedelta(seconds=1)
    )

    clear_expired_sessions.delay().get(timeout=1)

    assert list(Session.objects.values_list("session_key", flat=True)) == [live.session_key]


def test_expired_sessions_are_cleared_daily() -> None:
    entry = settings.CELERY_BEAT_SCHEDULE["clear-expired-sessions"]

    assert entry["task"] == clear_expired_sessions.name
    assert entry["schedule"] == crontab(hour=4, minute=0)


def test_every_scheduled_task_is_known_to_a_fresh_worker() -> None:
    # Interpréteur neuf (`spawn`) : dans pytest, les modules déjà importés par d'autres tests
    # masqueraient une app oubliée par la découverte des tâches.
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.test")
    with ProcessPoolExecutor(max_workers=1, mp_context=get_context("spawn")) as pool:
        registered = set(pool.submit(registered_tasks).result(timeout=60))

    scheduled = {entry["task"] for entry in settings.CELERY_BEAT_SCHEDULE.values()}
    assert scheduled - registered == set()
