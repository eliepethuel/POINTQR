from django.core import mail

from common.emails import build_email, send_to_each


def _html(message) -> str:
    return str(message.alternatives[0][0])


def test_the_same_content_in_text_and_html(settings):
    settings.FRONTEND_URL = "https://pointqr.test"
    link = "https://pointqr.test/confirmer?a=1&b=2"
    message = build_email(
        "[PointQR] Sujet",
        "Un texte.",
        ["a@b.ci"],
        name="WILLIAMS",
        button=("Confirmer", link),
        details=[("Code", "SCHOOL")],
        note="Valable 48 heures.",
    )
    assert message.body == (
        f"Bonjour WILLIAMS,\n\nUn texte.\n\nCode : SCHOOL\n\nConfirmer :\n{link}\n\n"
        "Valable 48 heures.\n\n— PointQR"
    )
    html = _html(message)
    assert 'src="https://pointqr.test/email/logo.png"' in html
    assert html.count('href="https://pointqr.test/confirmer?a=1&amp;b=2"') == 1  # the button only
    assert ">Sujet</h1>" in html
    message.send()
    assert mail.outbox[0].to == ["a@b.ci"]


def test_names_typed_by_users_cannot_add_html():
    html = _html(
        build_email("S", "<script>x</script>", ["a@b.ci"], details=[("Code", "<img src=x>")])
    )
    assert "<script>" not in html and "<img src=x>" not in html


def test_the_greeting_is_never_doubled_and_copes_without_a_name():
    typed = build_email("S", "Bonjour à tous,\n\nTexte.", ["a@b.ci"], name="Awa KONÉ")
    assert typed.body.startswith("Bonjour Awa KONÉ,\n\nTexte.")
    assert build_email("S", "Texte.", ["a@b.ci"], name="").body.startswith("Bonjour,\n\nTexte.")
    assert build_email("S", "Texte.", ["a@b.ci"]).body.startswith("Texte.")


def test_each_person_gets_a_message_with_their_own_name():
    people = [("a@b.ci", "Awa"), ("c@d.ci", "Koffi"), ("a@b.ci", "Awa"), ("", "Sans adresse")]
    assert send_to_each(people, "S", "Texte.", attachments=[("r.txt", b"x")]) == 2
    assert [m.to for m in mail.outbox] == [["a@b.ci"], ["c@d.ci"]]
    assert mail.outbox[1].body.startswith("Bonjour Koffi,")
    assert all(m.attachments for m in mail.outbox)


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
