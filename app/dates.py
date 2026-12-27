"""Срок из живой речи в дату. Считает код, а не модель: так результат повторяется."""

import calendar
import re
from datetime import date, timedelta

WEEKDAYS = {
    "понедельник": 0,
    "вторник": 1,
    "сред": 2,
    "четверг": 3,
    "пятниц": 4,
    "суббот": 5,
    "воскресень": 6,
}
MONTHS = {
    "январ": 1,
    "феврал": 2,
    "март": 3,
    "апрел": 4,
    "мая": 5,
    "июн": 6,
    "июл": 7,
    "август": 8,
    "сентябр": 9,
    "октябр": 10,
    "ноябр": 11,
    "декабр": 12,
}
NUMBERS = {"один": 1, "два": 2, "две": 2, "три": 3, "четыре": 4, "пять": 5}


def _nearest(day: int, month: int, today: date) -> date | None:
    for year in (today.year, today.year + 1):
        try:
            found = date(year, month, day)
        except ValueError:
            continue
        if found >= today:
            return found
    return None


def resolve_due(text: str | None, today: date) -> date | None:
    """None означает «дату назвать нельзя», и поручение уйдёт человеку."""
    if not text:
        return None
    t = text.lower().replace("ё", "е")

    if match := re.search(r"\b(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?\b", t):
        day, month, year = int(match[1]), int(match[2]), match[3]
        try:
            return date(int(year), month, day) if year else _nearest(day, month, today)
        except ValueError:
            return None
    if match := re.search(r"\b(\d{1,2})(?:-?го)?\s+([а-я]+)", t):
        for stem, month in MONTHS.items():
            if match[2].startswith(stem):
                return _nearest(int(match[1]), month, today)

    if "послезавтра" in t:
        return today + timedelta(days=2)
    if "завтра" in t:
        return today + timedelta(days=1)
    if "сегодня" in t:
        return today
    if "конца месяца" in t or "концу месяца" in t:
        return today.replace(day=calendar.monthrange(today.year, today.month)[1])
    if "конца недели" in t or "концу недели" in t:
        return today + timedelta(days=(4 - today.weekday()) % 7)

    if match := re.search(r"через\s+(?:(\d+|[а-я]+)\s+)?(дн|день|недел)", t):
        word = match[1]
        amount = 1 if not word else int(word) if word.isdigit() else NUMBERS.get(word)
        if amount is None:
            return None
        return today + timedelta(days=amount * (7 if match[2] == "недел" else 1))

    for stem, weekday in WEEKDAYS.items():
        if re.search(rf"\b{stem}", t):
            days = (weekday - today.weekday()) % 7 or 7
            # «На следующей неделе в среду»: отсчёт от ближайшего понедельника.
            if "следующ" in t:
                days = 7 - today.weekday() + weekday
            return today + timedelta(days=days)
    return None
