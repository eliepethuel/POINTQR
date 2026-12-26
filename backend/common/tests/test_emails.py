from django.core import mail

from common.emails import build_email


def _html(message) -> str:
    return str(message.alternatives[0][0])


def test_the_same_content_in_text_and_html(settings):
    settings.FRONTEND_URL = "https://pointqr.test"
    link = "https://pointqr.test/confirmer?a=1&b=2"
    message = build_email(
        "[PointQR] Sujet",
        "Bonjour,\n\nUn texte.",
        ["a@b.ci"],
        button=("Confirmer", link),
        details=[("Code", "SCHOOL")],
        note="Valable 48 heures.",
    )
    assert message.body == (
        f"Bonjour,\n\nUn texte.\n\nCode : SCHOOL\n\nConfirmer :\n{link}\n\n"
        "Valable 48 heures.\n\n— PointQR"
    )
    html = _html(message)
    assert 'src="https://pointqr.test/email/logo.png"' in html
    assert html.count('href="https://pointqr.test/confirmer?a=1&amp;b=2"') == 2  # button and copy
    assert ">Sujet</h1>" in html
    message.send()
    assert mail.outbox[0].to == ["a@b.ci"]


def test_names_typed_by_users_cannot_add_html():
    html = _html(
        build_email("S", "<script>x</script>", ["a@b.ci"], details=[("Code", "<img src=x>")])
    )
    assert "<script>" not in html and "<img src=x>" not in html


def test_without_a_button_there_is_no_link_to_copy():
    assert "Le bouton ne marche pas" not in _html(build_email("S", "T", ["a@b.ci"]))


def test_every_e_mail_goes_through_the_template():
    from pathlib import Path

    from django.conf import settings

    direct = [
        path.name
        for path in (Path(settings.BASE_DIR) / "apps").rglob("*.py")
        if "tests" not in path.parts
        and any(w in path.read_text("utf-8") for w in ("send_mail(", "EmailMessage("))
    ]
    assert direct == []
