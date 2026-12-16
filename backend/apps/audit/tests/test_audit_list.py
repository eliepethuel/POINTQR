"""The audit journal hides routine entries (sign-up, sign-ins) unless asked: never deleted."""

import pytest
from django.urls import reverse

from apps.audit.services import record
from apps.tenancy.context import tenant_context

pytestmark = pytest.mark.django_db
URL = reverse("v1:audit-log-list")


def _actions(client, **params) -> list[str]:
    res = client.get(URL, params)
    assert res.status_code == 200, res.content
    return sorted(e["action"] for e in res.json()["results"])


def test_a_new_company_journal_starts_empty(company_x, admin_x):
    with tenant_context(company_x.id):
        record("company.signed_up", company_x, actor_label="système")
        record("company.email_confirmed", company_x, actor_label="système")
        record("auth.login", company_x, actor_label="rh")
        record("auth.mfa_enrolled", company_x, actor_label="rh")
        record("agent.created", company_x, actor_label="rh")

    assert _actions(admin_x) == ["agent.created"]
    assert len(_actions(admin_x, connexions="true")) == 5
    assert _actions(admin_x, action="auth.login") == ["auth.login"]


def test_another_company_entries_never_show(company_x, company_y, admin_x):
    with tenant_context(company_y.id):
        record("agent.created", company_y, actor_label="autre")
    assert _actions(admin_x, connexions="true") == []
