"""Profile photos for every account, and the administrator's own check-in (« Mon pointage »)."""

import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.organization.models import Agent
from apps.tenancy.context import tenant_context
from tests import factories

pytestmark = pytest.mark.django_db


def _photo(size=(800, 600), fmt="PNG") -> SimpleUploadedFile:
    buffer = io.BytesIO()
    Image.new("RGB", size, (124, 92, 255)).save(buffer, fmt)
    return SimpleUploadedFile(f"photo.{fmt.lower()}", buffer.getvalue(), f"image/{fmt.lower()}")


def test_any_account_sets_a_square_photo_served_by_a_signed_link(company_x, admin_x):
    res = admin_x.post("/api/v1/auth/profile/avatar/", {"photo": _photo()}, format="multipart")
    assert res.status_code == 200, res.content
    url = res.json()["avatar_url"]
    assert url.startswith("/api/v1/avatars/?t=")
    image = APIClient().get(url)
    assert image.status_code == 200 and image["Content-Type"] == "image/webp"
    with Image.open(io.BytesIO(image.content)) as picture:
        assert picture.size == (512, 512)
    assert admin_x.get("/api/v1/auth/me/").json()["avatar_url"].startswith("/api/v1/avatars/")
    assert admin_x.get("/api/v1/auth/profile/").json()["avatar_url"]
    gone = admin_x.delete("/api/v1/auth/profile/avatar/")
    assert gone.json()["avatar_url"] is None
    assert APIClient().get(url).status_code == 404


def test_a_forged_link_or_a_non_image_is_refused(admin_x):
    assert APIClient().get("/api/v1/avatars/?t=faux").status_code == 404
    text = SimpleUploadedFile("x.png", b"pas une image", "image/png")
    res = admin_x.post("/api/v1/auth/profile/avatar/", {"photo": text}, format="multipart")
    assert res.status_code in (400, 422)


def test_an_agent_photo_shows_in_the_agents_list(company_x, make_client):
    agent = factories.AgentFactory(company=company_x)
    user = factories.make_user(company_x, Role.AGENT, agent=agent)
    from apps.accounts.tokens import issue_tokens

    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_tokens(user, mfa=True).access}")
    client.post("/api/v1/auth/profile/avatar/", {"photo": _photo(fmt="JPEG")}, format="multipart")
    hr = make_client(company_x, Role.ADMIN)
    rows = hr.get("/api/v1/agents/").json()["results"]
    row = next(r for r in rows if r["id"] == str(agent.id))
    assert row["avatar_url"]


def test_the_administrator_enables_their_own_check_in(company_x, make_client):
    owner_user = factories.make_user(company_x, Role.OWNER, username="maman")
    with tenant_context(company_x.id):
        User.objects.filter(id=owner_user.id).update(display_name="Awa Kouassi Diabaté")
    from apps.accounts.tokens import issue_tokens

    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_tokens(owner_user, mfa=True).access}")
    res = client.post("/api/v1/auth/profile/self-checkin/")
    assert res.status_code == 200, res.content
    again = client.post("/api/v1/auth/profile/self-checkin/")
    assert again.json()["agent_id"] == res.json()["agent_id"]  # idempotent
    with tenant_context(company_x.id):
        user = User.objects.get(id=owner_user.id)
        agent = Agent.objects.get(id=res.json()["agent_id"])
    assert set(user.roles) == {Role.OWNER, Role.AGENT}
    assert (agent.first_names, agent.last_name) == ("Awa Kouassi", "Diabaté")
    assert agent.badge_key  # a personal QR (badge) is ready
    me = client.get("/api/v1/auth/me/").json()
    assert me["agent_id"] == res.json()["agent_id"]


def test_an_agent_cannot_enable_self_check_in(company_x, make_client):
    agent = make_client(company_x, Role.AGENT)
    assert agent.post("/api/v1/auth/profile/self-checkin/").status_code == 403
