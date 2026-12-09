"""Invoice PDF in FCFA: HT, discount, VAT, TTC (EF-62, RG-31)."""

import io

from django.conf import settings
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

from .models import Invoice


def _fcfa(value: int) -> str:
    return f"{value:,}".replace(",", " ") + " FCFA"


def invoice_pdf(invoice: Invoice) -> bytes:
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    left, right = 20 * mm, width - 20 * mm
    y = height - 25 * mm

    pdf.setTitle(f"Facture {invoice.number}")
    pdf.setFont("Helvetica-Bold", 20)
    pdf.setFillColor(colors.HexColor("#7C5CFF"))
    pdf.drawString(left, y, "PointQR")
    pdf.setFillColor(colors.black)
    pdf.setFont("Helvetica", 9)
    pdf.drawString(left, y - 14, settings.INVOICE_ISSUER[:110])

    pdf.setFont("Helvetica-Bold", 14)
    pdf.drawRightString(right, y, f"Facture {invoice.number}")
    pdf.setFont("Helvetica", 9)
    pdf.drawRightString(right, y - 14, f"Émise le {invoice.issued_at:%d/%m/%Y}")
    pdf.drawRightString(right, y - 26, f"Paiement {invoice.payment.reference}")

    y -= 60
    customer = invoice.customer
    pdf.setFont("Helvetica-Bold", 10)
    pdf.drawString(left, y, "Client")
    pdf.setFont("Helvetica", 10)
    lines = [
        customer.get("legal_name", ""),
        f"Code entreprise {customer.get('code', '')}",
        customer.get("contact", ""),
        customer.get("email", ""),
        customer.get("phone", ""),
    ]
    for i, line in enumerate(line for line in lines if line):
        pdf.drawString(left, y - 14 * (i + 1), line)

    y -= 110
    pdf.setFillColor(colors.HexColor("#F2F2F7"))
    pdf.rect(left, y - 4, right - left, 18, stroke=0, fill=1)
    pdf.setFillColor(colors.black)
    pdf.setFont("Helvetica-Bold", 10)
    pdf.drawString(left + 4, y, "Désignation")
    pdf.drawString(left + 270, y, "Période")
    pdf.drawRightString(right - 4, y, "Montant HT")
    y -= 22
    pdf.setFont("Helvetica", 10)
    pdf.drawString(left + 4, y, invoice.label[:60])
    pdf.drawString(
        left + 270, y, f"{invoice.period_start:%d/%m/%Y} au {invoice.period_end:%d/%m/%Y}"
    )
    pdf.drawRightString(right - 4, y, _fcfa(invoice.amount_ht))

    y -= 36
    rows = [("Total HT", invoice.amount_ht)]
    if invoice.discount:
        rows.append(("Remise pionnier", -invoice.discount))
        rows.append(("Net HT", invoice.amount_ht - invoice.discount))
    rows.append((f"TVA {invoice.vat_rate:g} %", invoice.vat))
    for label, value in rows:
        pdf.drawString(right - 200, y, label)
        pdf.drawRightString(right - 4, y, ("− " if value < 0 else "") + _fcfa(abs(value)))
        y -= 16
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(right - 200, y - 4, "Total TTC")
    pdf.drawRightString(right - 4, y - 4, _fcfa(invoice.amount_ttc))

    pdf.setFont("Helvetica", 8)
    pdf.setFillColor(colors.grey)
    pdf.drawString(left, 20 * mm, "Facture acquittée. Montants en francs CFA (XOF).")
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()
