"""Exports opened in Excel or LibreOffice: no cell may start a formula (CSV / formula injection).

Names, reasons and comments are typed by agents (a collective join code lets anyone choose a
name): « =HYPERLINK(...) » or « @SUM(...) » would run when HR opens the file. Such a text is
prefixed with an apostrophe, which spreadsheets show as plain text (OWASP recommendation).
"""

import csv
from collections.abc import Iterable
from typing import Any

FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r", "\n")


def safe_cell(value: Any) -> Any:
    if isinstance(value, str) and value.startswith(FORMULA_STARTS):
        return "'" + value
    return value


def safe_row(row: Iterable[Any]) -> list[Any]:
    return [safe_cell(v) for v in row]


class SafeWriter:
    """``csv.writer`` whose rows never start a formula."""

    def __init__(self, stream: Any, **kwargs: Any) -> None:
        self._writer = csv.writer(stream, **kwargs)

    def writerow(self, row: Iterable[Any]) -> Any:
        return self._writer.writerow(safe_row(row))

    def writerows(self, rows: Iterable[Iterable[Any]]) -> None:
        for row in rows:
            self.writerow(row)
