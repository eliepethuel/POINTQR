"""Notifications reach their recipient live (WebSocket ``user.<id>``) and as a Web Push."""

from typing import Any
from unittest import mock

import pytest

from apps.accounts.models import Role
from apps.notifications import push
from apps.notifications.models import Notification, PushSubscription
from apps.notifications.services import notify
from apps.tenancy.context import tenant_context
from conftest import client_for
from tests import factories

URL = "/api/v1/notifications/"
SUB = {"endpoint": "https://fcm.googleapis.com/fcm/send/abc", "p256dh": "BKey", "auth": "secret"}


@pytest.fixture
def agent_user(company_x):
    agent = factories.AgentFactory(company=company_x)
    return factories.make_user(company_x, Role.AGENT, agent=agent)


@pytest.mark.django_db
def test_unread_count_and_mark_read(company_x, agent_user):
    with tenant_context(company_x.id):
        notify([agent_user], Notification.Kind.REQUEST, "Demande validée")
    client = client_for(agent_user)
    assert client.get(f"{URL}unread/").json() == {"unread": 1, "by_section": {}}
    assert client.post(f"{URL}mark-read/", {}, format="json").status_code == 200
    assert client.get(f"{URL}unread/").json() == {"unread": 0, "by_section": {}}


@pytest.mark.django_db
def test_unread_per_menu_entry_and_reading_one_entry(company_x, agent_user):
    with tenant_context(company_x.id):
        notify([agent_user], Notification.Kind.REQUEST, "Demande", link="/app/demandes?id=1")
        notify([agent_user], Notification.Kind.REQUEST, "Demande", link="/app/demandes?id=2")
        notify([agent_user], Notification.Kind.JOIN, "Adhésion", link="/app/adhesions")
        notify([agent_user], Notification.Kind.ABSENT_ALERT, "Absent", link="/app/agents/42?jour=1")
        notify([agent_user], Notification.Kind.REMINDER, "Rappel", link="/agent?jour=1")
    client = client_for(agent_user)
    assert client.get(f"{URL}unread/").json()["by_section"] == {
        "/app/demandes": 2,
        "/app/adhesions": 1,
        "/app/agents": 1,
        "/agent": 1,
    }
    done = client.post(f"{URL}mark-read/", {"section": "/app/demandes"}, format="json")
    assert done.json() == {"updated": 2}
    body = client.get(f"{URL}unread/").json()
    assert body["unread"] == 3 and "/app/demandes" not in body["by_section"]


@pytest.mark.django_db
def test_a_device_subscribes_then_unsubscribes(company_x, agent_user):
    client = client_for(agent_user)
    assert client.post(f"{URL}push-subscribe/", SUB, format="json").status_code == 204
    assert client.post(f"{URL}push-subscribe/", SUB, format="json").status_code == 204
    with tenant_context(company_x.id):
        assert PushSubscription.objects.filter(user=agent_user).count() == 1
    body = {"endpoint": SUB["endpoint"]}
    assert client.post(f"{URL}push-unsubscribe/", body, format="json").status_code == 204
    with tenant_context(company_x.id):
        assert not PushSubscription.objects.exists()


@pytest.mark.django_db
def test_push_key_is_empty_without_configuration(company_x, agent_user, settings):
    settings.VAPID_PUBLIC_KEY = settings.VAPID_PRIVATE_KEY = ""
    assert client_for(agent_user).get(f"{URL}push-key/").json() == {"public_key": ""}


@pytest.mark.django_db
def test_a_notification_is_pushed_and_a_dead_subscription_dropped(
    company_x, agent_user, settings, django_capture_on_commit_callbacks
):
    from pywebpush import WebPushException

    settings.VAPID_PUBLIC_KEY, settings.VAPID_PRIVATE_KEY = "pub", "priv"
    calls: list[dict[str, Any]] = []

    def fake_webpush(**kwargs: Any) -> None:
        calls.append(kwargs)
        if kwargs["subscription_info"]["endpoint"].endswith("gone"):
            raise WebPushException("gone", response=mock.Mock(status_code=410))

    with tenant_context(company_x.id):
        PushSubscription.objects.create(user=agent_user, **SUB)
        PushSubscription.objects.create(
            user=agent_user,
            endpoint="https://fcm.googleapis.com/fcm/send/gone",
            p256dh="k",
            auth="a",
        )
    with (
        mock.patch("pywebpush.webpush", fake_webpush),
        django_capture_on_commit_callbacks(execute=True),
        tenant_context(company_x.id),
    ):
        notify([agent_user], Notification.Kind.CHECKIN, "Entrée enregistrée à 08:00", link="/agent")
    assert len(calls) == 2
    with tenant_context(company_x.id):
        assert list(PushSubscription.objects.values_list("endpoint", flat=True)) == [
            SUB["endpoint"]
        ]


def test_push_payload_opens_the_link():
    n = Notification(title="T", body="B", link="/agent?onglet=historique")
    action = push.payload_for(n)["notification"]["data"]["onActionClick"]["default"]
    assert action == {"operation": "navigateLastFocusedOrOpen", "url": "/agent?onglet=historique"}


@pytest.mark.django_db
def test_everyone_follows_their_own_events_administrators_the_company(company_x, agent_user):
    from apps.attendance.consumers import _scope_for
    from apps.attendance.events import company_group, user_group

    admin = factories.make_user(company_x, Role.ADMIN)
    scope = _scope_for.func  # the synchronous body, inside the test transaction
    assert scope(str(agent_user.id), str(company_x.id)) == [user_group(agent_user.id)]
    assert scope(str(admin.id), str(company_x.id)) == [
        user_group(admin.id),
        company_group(company_x.id),
    ]


@pytest.mark.django_db
@pytest.mark.parametrize(
    "endpoint",
    [
        "http://127.0.0.1:6379/",
        "https://storage:8333/pointqr",
        "https://169.254.169.254/latest/",
        "http://fcm.googleapis.com/x",
        "https://fcm.googleapis.com:8443/x",
        "https://fcm.googleapis.com@10.0.0.1/x",
        "https://fcm.googleapis.com.evil.example/x",
        "https://evilpush.apple.com.example/x",
        "https://xnotify.windows.com/x",
    ],
)
def test_only_browser_push_services_are_accepted(company_x, agent_user, endpoint):
    res = client_for(agent_user).post(
        f"{URL}push-subscribe/", {**SUB, "endpoint": endpoint}, format="json"
    )
    assert res.status_code == 400
    assert not push.allowed_endpoint(endpoint)


@pytest.mark.parametrize(
    "endpoint",
    [
        "https://fcm.googleapis.com/fcm/send/abc",
        "https://updates.push.services.mozilla.com/wpush/v2/abc",
        "https://web.push.apple.com/abc",
        "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ],
)
def test_every_browser_push_service_is_accepted(endpoint):
    assert push.allowed_endpoint(endpoint)


@pytest.mark.django_db
def test_an_old_internal_address_is_removed_without_being_called(company_x, agent_user, settings):
    settings.VAPID_PUBLIC_KEY = settings.VAPID_PRIVATE_KEY = "key"
    with tenant_context(company_x.id), mock.patch("pywebpush.webpush") as webpush:
        PushSubscription.objects.create(
            user=agent_user, endpoint="http://redis:6379/", p256dh="a", auth="b"
        )
        note = Notification.objects.create(user=agent_user, kind="request", title="x")
        assert push.send(note) == 0
        webpush.assert_not_called()
        assert not PushSubscription.objects.exists()
