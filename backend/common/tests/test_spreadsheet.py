"""Exports never let a cell start a formula (CSV / formula injection)."""

import io

import pytest

from common.spreadsheet import SafeWriter, safe_cell


@pytest.mark.parametrize(
    "text",
    ['=HYPERLINK("http://x")', "+1+cmd|' /C calc'!A0", "-2+3", "@SUM(A1)", "\tx", "\rx"],
)
def test_a_formula_becomes_plain_text(text):
    assert safe_cell(text) == "'" + text


@pytest.mark.parametrize("value", ["Kouassi Aya", "", 42, -5, None, 3.5])
def test_ordinary_values_are_untouched(value):
    assert safe_cell(value) == value


def test_the_csv_writer_neutralises_every_cell():
    out = io.StringIO()
    SafeWriter(out, delimiter=";").writerow(["MX01", "=1+1", 7])
    assert out.getvalue().strip() == "MX01;'=1+1;7"
