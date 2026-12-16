"""The audit journal API: every entry of the company, never another company's."""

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


def test_the_journal_lists_the_company_entries(company_x, admin_x):
    with tenant_context(company_x.id):
        record("auth.login", company_x, actor_label="rh")
        record("agent.created", company_x, actor_label="rh")
    assert _actions(admin_x) == ["agent.created", "auth.login"]
    assert _actions(admin_x, action="auth.") == ["auth.login"]


def test_another_company_entries_never_show(company_x, company_y, admin_x):
    with tenant_context(company_y.id):
        record("agent.created", company_y, actor_label="autre")
    assert _actions(admin_x) == []
