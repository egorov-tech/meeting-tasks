from datetime import date

import pytest

from app.dates import resolve_due

MONDAY = date(2027, 1, 18)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("сегодня до вечера", date(2027, 1, 18)),
        ("завтра", date(2027, 1, 19)),
        ("послезавтра", date(2027, 1, 20)),
        ("до пятницы", date(2027, 1, 22)),
        ("к среде", date(2027, 1, 20)),
        ("в следующий понедельник", date(2027, 1, 25)),
        ("на следующей неделе в среду", date(2027, 1, 27)),
        ("до конца недели", date(2027, 1, 22)),
        ("до конца месяца", date(2027, 1, 31)),
        ("через две недели", date(2027, 2, 1)),
        ("через неделю", date(2027, 1, 25)),
        ("через 3 дня", date(2027, 1, 21)),
        ("до 5 февраля", date(2027, 2, 5)),
        ("к 15 января", date(2028, 1, 15)),
        ("25.01", date(2027, 1, 25)),
        ("31.02", None),
        ("как можно скорее", None),
        ("на днях", None),
        (None, None),
    ],
)
def test_resolve_due(text, expected):
    assert resolve_due(text, MONDAY) == expected
