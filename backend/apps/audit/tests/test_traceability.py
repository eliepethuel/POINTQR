"""Traceability: every change through the API is in the audit trail, and the team sees it all."""

import uuid

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.accounts.tokens import issue_tokens
from apps.audit.models import AuditLog
from apps.tenancy.context import tenant_context
from tests import factories

pytestmark = pytest.mark.django_db


def _staff(role: str = "superadmin") -> tuple[APIClient, User]:
    user = factories.make_user(None, username=f"trace-{role}-{uuid.uuid4().hex[:6]}")
    with tenant_context(None, platform=True):
        User.objects.filter(id=user.id).update(platform_role=role)
        user.refresh_from_db()
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_tokens(user, mfa=True).access}")
    return client, user


def _entries(company_id, **filters) -> list[AuditLog]:
    with tenant_context(company_id):
        return list(AuditLog.objects.filter(**filters))


def _through_middleware(company, user, method: str, path: str, status: int, *, writes=False):
    """A request seen by the activity log, the view answering ``status``."""
    from django.http import HttpResponse
    from django.test import RequestFactory

    from apps.audit.middleware import ActivityMiddleware
    from apps.audit.services import record

    def view(request):
        if writes:
            record("demo.precise", company, actor=user)
        return HttpResponse(status=status)

    request = getattr(RequestFactory(), method.lower())(path)
    request.user = user
    with tenant_context(company.id):
        ActivityMiddleware(view)(request)


def test_a_change_without_its_own_entry_is_still_traced(company_x):
    user = factories.make_user(company_x, Role.ADMIN)
    _through_middleware(company_x, user, "PATCH", f"/api/v1/requests/{uuid.uuid4()}/", 200)
    entries = _entries(company_x.id, action="api.update")
    assert len(entries) == 1
    assert entries[0].object_id == "requests"
    assert entries[0].after["status"] == 200 and entries[0].actor_user_id == user.id


def test_a_change_with_its_own_entry_is_logged_once(company_x):
    user = factories.make_user(company_x, Role.ADMIN)
    _through_middleware(company_x, user, "POST", "/api/v1/sites/", 201, writes=True)
    assert _entries(company_x.id, action="demo.precise")
    assert not _entries(company_x.id, action__startswith="api.")


def test_machine_traffic_is_left_out(company_x):
    user = factories.make_user(company_x, Role.AGENT)
    _through_middleware(company_x, user, "POST", "/api/v1/auth/refresh/", 200)
    _through_middleware(company_x, user, "POST", "/api/v1/checkins/scan/", 201)
    assert not _entries(company_x.id, action__startswith="api.")


def test_a_precise_entry_is_not_duplicated(company_x, admin_x):
    before = len(_entries(company_x.id, action__startswith="api."))
    admin_x.post("/api/v1/join-codes/", {}, format="json")
    assert len(_entries(company_x.id, action__startswith="api.")) == before


def test_a_refused_request_is_traced(company_x, make_client):
    agent = make_client(company_x, Role.AGENT)
    assert agent.post("/api/v1/org-units/", {"name": "X"}, format="json").status_code == 403
    assert _entries(company_x.id, action="api.denied")


def test_reads_are_not_traced_for_companies(company_x, admin_x):
    admin_x.get("/api/v1/org-units/")
    assert not _entries(company_x.id, action__startswith="api.")


def test_the_team_reading_a_company_record_is_traced(company_x):
    client, user = _staff("support")
    client.get(f"/api/v1/platform/companies/{company_x.id}/overview/")
    with tenant_context(None, platform=True):
        viewed = AuditLog.objects.filter(action="platform.viewed", actor_user=user)
        assert viewed.count() == 1
        assert viewed.get().actor_label.startswith("Équipe PointQR")


def test_the_super_administrator_filters_the_trail_by_author(company_x, admin_x):
    admin_x.post("/api/v1/org-units/", {"name": "RH"}, format="json")
    _through_middleware(
        company_x, factories.make_user(company_x, Role.ADMIN), "DELETE", "/api/v1/x/1/", 204
    )
    client, user = _staff()
    client.post(f"/api/v1/platform/companies/{company_x.id}/suspend/")
    team = client.get("/api/v1/platform/audit/?actor_kind=team").json()["results"]
    assert team and all(e["actor_label"].startswith(("Équipe PointQR", "trace-")) for e in team)
    company = client.get(
        f"/api/v1/platform/audit/?actor_kind=company&company={company_x.id}"
    ).json()["results"]
    assert any(e["action"] == "api.delete" for e in company)
    mine = client.get("/api/v1/platform/audit/?actor=me").json()["results"]
    assert mine and all(e["actor_label"] != "" for e in mine)


def test_the_trail_exports_as_csv(company_x, admin_x):
    admin_x.post("/api/v1/org-units/", {"name": "Achats"}, format="json")
    _through_middleware(
        company_x, factories.make_user(company_x, Role.ADMIN), "POST", "/api/v1/x/", 201
    )
    client, _ = _staff()
    res = client.get(
        f"/api/v1/platform/audit/export/?company={company_x.id}", HTTP_ACCEPT="text/csv"
    )
    assert res.status_code == 200
    text = res.content.decode("utf-8")
    assert text.startswith("﻿Date (UTC);Entreprise;Auteur")
    assert "api.create" in text
