"""Invoice PDF in FCFA: HT, discount, VAT, TTC (EF-62, RG-31)."""

import io
from decimal import Decimal

from django.conf import settings
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

from .models import Invoice

INK = colors.HexColor("#0E0F1A")
MUTED = colors.HexColor("#5B5D70")
VIOLET = colors.HexColor("#7C5CFF")
LIME = colors.HexColor("#D4FF3A")
PANEL = colors.HexColor("#F4F4F9")
LINE = colors.HexColor("#DFDFEA")
GREEN = colors.HexColor("#0B6B47")
GREEN_PANEL = colors.HexColor("#DDF5EA")


def _fcfa(value: int) -> str:
    return f"{value:,}".replace(",", " ") + " FCFA"


def _rate(value: Decimal) -> str:
    """18.00 → « 18 », 18.50 → « 18,5 »."""
    return f"{value:.2f}".rstrip("0").rstrip(".").replace(".", ",")


def _fit(text: str, font: str, size: float, width: float) -> str:
    """The text, cut with « … » when it is wider than its column."""
    if stringWidth(text, font, size) <= width:
        return text
    while text and stringWidth(text + "…", font, size) > width:
        text = text[:-1]
    return text.rstrip() + "…"


def _wrap(text: str, font: str, size: float, width: float) -> list[str]:
    """The text on two lines at most: a legal name is only cut when it is longer than that."""
    lines = simpleSplit(text, font, size, width)
    if len(lines) > 2:
        lines = [lines[0], " ".join(lines[1:])]
    return [_fit(line, font, size, width) for line in lines]


def draw_logo(pdf: canvas.Canvas, x: float, y: float, size: float) -> None:
    """The app icon in vectors (same drawing as frontend/public/icons/icon.svg), sharp in print.

    ``x``, ``y`` is the bottom left corner; the icon is drawn on a 512-unit grid.
    """
    pdf.saveState()
    pdf.translate(x, y)
    pdf.scale(size / 512, size / 512)

    def box(left: float, top: float, side: float, radius: float, color: colors.Color) -> None:
        pdf.setFillColor(color)
        pdf.roundRect(left, 512 - top - side, side, side, radius, stroke=0, fill=1)

    box(0, 0, 512, 116, INK)
    for top in (96, 176, 256, 336):
        box(100, top, 60, 14, VIOLET)
    box(186, 96, 220, 48, VIOLET)
    box(222, 132, 148, 30, INK)
    box(258, 168, 76, 16, LIME)
    pdf.setFillColor(LIME)
    pdf.circle(376, 512 - 366, 30, stroke=0, fill=1)
    pdf.restoreState()


def invoice_pdf(invoice: Invoice) -> bytes:
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    left, right = 20 * mm, width - 20 * mm
    payment = invoice.payment

    def text(x: float, y: float, value: str, size: float = 10, bold: bool = False) -> None:
        pdf.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        pdf.drawString(x, y, value)

    def text_right(x: float, y: float, value: str, size: float = 10, bold: bool = False) -> None:
        pdf.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        pdf.drawRightString(x, y, value)

    pdf.setTitle(f"Facture {invoice.number}")
    pdf.setAuthor("PointQR")

    # Header: logo and name on the left, the invoice on the right.
    logo = 17 * mm
    top = height - 20 * mm
    draw_logo(pdf, left, top - logo, logo)
    name_x, name_y = left + logo + 12, top - logo / 2 - 1
    pdf.setFillColor(INK)
    text(name_x, name_y, "Point", 24, bold=True)
    pdf.setFillColor(VIOLET)
    text(name_x + stringWidth("Point", "Helvetica-Bold", 24), name_y, "QR", 24, bold=True)
    pdf.setFillColor(MUTED)
    text(name_x, name_y - 15, "Gestion des présences par QR code", 9)

    pdf.setFillColor(INK)
    text_right(right, name_y + 2, "Facture", 20, bold=True)
    pdf.setFillColor(MUTED)
    text_right(right, name_y - 15, invoice.number, 10)

    # Two panels: the client, and what was paid.
    y = top - logo - 14 * mm
    gap = 6 * mm
    panel_w = (right - left - gap) / 2
    inner = panel_w - 28
    customer = invoice.customer
    names = _wrap(customer.get("legal_name", ""), "Helvetica-Bold", 11, inner)
    extra = 14 * max(0, len(names) - 1)
    panel_h = 106 + extra
    client = [
        f"Code entreprise {customer.get('code', '')}",
        customer.get("contact", ""),
        customer.get("email", ""),
        customer.get("phone", ""),
    ]
    paid_at = payment.paid_at or invoice.issued_at
    details = [
        ("Référence", payment.reference),
        ("Moyen", payment.get_method_display()),
        ("Payé le", f"{timezone.localtime(paid_at):%d/%m/%Y}"),
        ("Facture émise le", f"{timezone.localtime(invoice.issued_at):%d/%m/%Y}"),
    ]
    for x in (left, left + panel_w + gap):
        pdf.setFillColor(PANEL)
        pdf.roundRect(x, y - panel_h, panel_w, panel_h, 8, stroke=0, fill=1)

    x = left + 14
    pdf.setFillColor(MUTED)
    text(x, y - 19, "Facturé à", 9)
    pdf.setFillColor(INK)
    for i, line in enumerate(names):
        text(x, y - 36 - 14 * i, line, 11, bold=True)
    pdf.setFillColor(MUTED)
    for i, line in enumerate(line for line in client if line):
        text(x, y - 52 - extra - 14 * i, _fit(line, "Helvetica", 9.5, inner), 9.5)

    x = left + panel_w + gap + 14
    pdf.setFillColor(MUTED)
    text(x, y - 19, "Paiement", 9)
    badge_w = 46
    pdf.setFillColor(GREEN_PANEL)
    pdf.roundRect(x + inner - badge_w, y - 25, badge_w, 17, 8.5, stroke=0, fill=1)
    pdf.setFillColor(GREEN)
    pdf.setFont("Helvetica-Bold", 9)
    pdf.drawCentredString(x + inner - badge_w / 2, y - 19.5, "Payée")
    for i, (label, value) in enumerate(details):
        pdf.setFillColor(MUTED)
        text(x, y - 46 - 15 * i, label, 9.5)
        pdf.setFillColor(INK)
        text_right(x + inner, y - 46 - 15 * i, value, 9.5)

    # What was bought.
    y -= panel_h + 14 * mm
    period_x = left + 270
    pdf.setFillColor(MUTED)
    text(left, y, "Désignation", 9)
    text(period_x, y, "Période", 9)
    text_right(right, y, "Montant HT", 9)
    pdf.setStrokeColor(LINE)
    pdf.setLineWidth(0.8)
    pdf.line(left, y - 9, right, y - 9)
    y -= 28
    pdf.setFillColor(INK)
    labels = _wrap(invoice.label, "Helvetica-Bold", 10.5, period_x - left - 12)
    for i, line in enumerate(labels):
        text(left, y - 14 * i, line, 10.5, bold=True)
    text(period_x, y, f"{invoice.period_start:%d/%m/%Y} au {invoice.period_end:%d/%m/%Y}", 9.5)
    text_right(right, y, _fcfa(invoice.amount_ht))
    y -= 14 * max(0, len(labels) - 1)
    pdf.line(left, y - 15, right, y - 15)

    # Totals.
    y -= 40
    totals_x = right - 220
    rows = [("Total HT", invoice.amount_ht)]
    if invoice.discount:
        rows.append(("Remise pionnier", -invoice.discount))
        rows.append(("Net HT", invoice.amount_ht - invoice.discount))
    rows.append((f"TVA {_rate(invoice.vat_rate)} %", invoice.vat))
    for label, amount in rows:
        pdf.setFillColor(MUTED)
        text(totals_x + 14, y, label)
        pdf.setFillColor(INK)
        # An en dash: Helvetica has no real minus sign.
        text_right(right - 14, y, ("– " if amount < 0 else "") + _fcfa(abs(amount)))
        y -= 18
    y -= 24
    pdf.setFillColor(INK)
    pdf.roundRect(totals_x, y - 2, right - totals_x, 34, 8, stroke=0, fill=1)
    pdf.setFillColor(colors.white)
    text(totals_x + 14, y + 11, "Total TTC", 11, bold=True)
    text_right(right - 14, y + 11, _fcfa(invoice.amount_ttc), 13, bold=True)

    # Footer: who issues the invoice.
    pdf.line(left, 27 * mm, right, 27 * mm)
    pdf.setFillColor(MUTED)
    text(left, 21 * mm, "Facture acquittée. Montants en francs CFA (XOF).", 8.5)
    text(left, 16.5 * mm, _fit(settings.INVOICE_ISSUER, "Helvetica", 8.5, right - left - 80), 8.5)
    text_right(right, 16.5 * mm, "pointqr.tech", 8.5)
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()
