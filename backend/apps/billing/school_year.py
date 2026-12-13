"""The Éducation range is paid per school year, September to August (§11.4).

- From June on, an order buys the coming school year (the summer weeks left are offered).
- During the year, only the teaching months left are paid: the price is for 10 teaching months
  (September to June), July and August are holidays. A school starting in March pays 4/10.
"""

from dataclasses import dataclass
from datetime import date

FIRST_MONTH = 9  # September
TEACHING_MONTHS = 10  # September to June
NEXT_YEAR_FROM = 6  # June, July, August: the order is for the coming school year


@dataclass(frozen=True, slots=True)
class SchoolYear:
    start: date
    end: date  # 31 August
    teaching_months: int  # paid, out of TEACHING_MONTHS

    @property
    def full(self) -> bool:
        return self.teaching_months == TEACHING_MONTHS

    @property
    def label(self) -> str:
        return f"{self.end.year - 1}-{self.end.year}"

    @property
    def calendar_months(self) -> int:
        return (self.end.year - self.start.year) * 12 + self.end.month - self.start.month + 1


def period_from(start: date) -> SchoolYear:
    """The school year bought by an order starting on ``start``."""
    end_year = start.year + 1 if start.month >= NEXT_YEAR_FROM else start.year
    if start.month >= FIRST_MONTH:  # September to December
        teaching = 12 - start.month + 7
    elif start.month >= NEXT_YEAR_FROM:  # June to August: the whole coming year
        teaching = TEACHING_MONTHS
    else:  # January to May
        teaching = 7 - start.month
    return SchoolYear(start, date(end_year, 8, 31), teaching)


def price(annual: int, year: SchoolYear) -> int:
    """The annual price for the teaching months left, rounded to 100 FCFA."""
    if year.full:
        return annual
    return int(round(annual * year.teaching_months / TEACHING_MONTHS, -2))
