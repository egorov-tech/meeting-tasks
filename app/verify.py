"""Проверка черновиков модели правилами. Всё, что не подтвердилось, уходит человеку."""

import re
from datetime import date

from app.dates import resolve_due
from app.models import Draft, Line, Task

SPEAKER = re.compile(r"^\s*([А-ЯЁA-Z][\w-]*(?: [А-ЯЁA-Z][\w.-]*){0,2})\s*:\s+(.+)$")

NO_QUOTE = "Такой фразы нет в разговоре"
NO_OWNER = "Не назван ответственный"
UNKNOWN_OWNER = "Ответственного не было на встрече"
NO_DUE = "Не назван срок"
VAGUE_DUE = "Срок назван без даты"
FAKE_DUE = "Такого срока нет в разговоре"
NOT_FIRM = "Похоже на идею, а не на договорённость"


def parse_lines(transcript: str) -> list[Line]:
    lines = []
    for raw in transcript.splitlines():
        if not raw.strip():
            continue
        match = SPEAKER.match(raw)
        lines.append(
            Line(speaker=match[1], text=match[2].strip())
            if match
            else Line(speaker=None, text=raw.strip())
        )
    return lines


def normalize(text: str) -> str:
    return " ".join(re.findall(r"\w+", text.lower().replace("ё", "е")))


def _contains(where: str, what: str) -> bool:
    return bool(what) and f" {what} " in f" {where} "


def find_line(quote: str, lines: list[Line]) -> int | None:
    needle = normalize(quote)
    for index, line in enumerate(lines):
        if _contains(normalize(line.text), needle):
            return index
    return None


def _is_known(owner: str, lines: list[Line]) -> bool:
    speakers = {normalize(line.speaker) for line in lines if line.speaker}
    name = normalize(owner)
    return any(name == s or name in s.split() for s in speakers)


def verify(drafts: list[Draft], lines: list[Line], today: date) -> list[Task]:
    tasks, seen = [], set()
    everything = normalize(" ".join(line.text for line in lines))
    for draft in drafts:
        key = (normalize(draft.title), normalize(draft.owner or ""))
        if key in seen:
            continue
        seen.add(key)

        reasons = []
        line = find_line(draft.quote, lines)
        if line is None:
            reasons.append(NO_QUOTE)

        if not draft.owner:
            reasons.append(NO_OWNER)
        elif not _is_known(draft.owner, lines):
            reasons.append(UNKNOWN_OWNER)

        due = None
        if not draft.due_text:
            reasons.append(NO_DUE)
        elif not _contains(everything, normalize(draft.due_text)):
            reasons.append(FAKE_DUE)
        else:
            due = resolve_due(draft.due_text, today)
            if due is None:
                reasons.append(VAGUE_DUE)

        if not draft.firm:
            reasons.append(NOT_FIRM)

        tasks.append(
            Task(
                title=draft.title,
                owner=draft.owner,
                due_text=draft.due_text,
                due_date=due,
                quote=draft.quote,
                line=line,
                reasons=reasons,
            )
        )
    return tasks
