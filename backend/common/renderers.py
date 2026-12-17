"""Renderers for binary downloads served by DRF views (content negotiation would answer 406)."""

from typing import Any

from rest_framework.renderers import BaseRenderer


class PdfRenderer(BaseRenderer):
    media_type = "application/pdf"
    format = "pdf"
    charset = None
    render_style = "binary"

    def render(
        self, data: Any, accepted_media_type: str | None = None, renderer_context: Any = None
    ) -> Any:
        return data


class OctetStreamRenderer(PdfRenderer):
    media_type = "application/octet-stream"
    format = "bin"


class CsvRenderer(PdfRenderer):
    media_type = "text/csv"
    format = "csv"
