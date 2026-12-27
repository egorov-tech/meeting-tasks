"""Качество на размеченных встречах: uv run python -m evals.run [--save]

Совпадение ищем по реплике, а не по формулировке: название поручения модель пишет сама.
Соседняя реплика тоже подходит, потому что «сделай» и «сделаю» — одна договорённость.
Если о сроке торговались дольше, остальные реплики перечислены в поле also.
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

from app.extract import extract
from app.llm import get_ask
from app.models import Line, Task

FOLDER = Path(__file__).parent


def match(expected: list[dict], tasks: list[Task]) -> list[tuple[dict, Task]]:
    pairs, free = [], list(tasks)
    for distance in (0, 1):
        for item in expected:
            if any(item is found for found, _ in pairs):
                continue
            for task in free:
                places = [item["line"], *item.get("also", [])]
                near = task.line is not None and any(
                    abs(task.line - place) == distance for place in places
                )
                if near and (task.owner or None) == item["owner"]:
                    pairs.append((item, task))
                    free.remove(task)
                    break
    return pairs


def ask_model(meeting: dict) -> tuple[list[Line], list[Task]]:
    transcript = "\n".join(meeting["transcript"])
    return extract(transcript, date.fromisoformat(meeting["date"]), get_ask())


def main() -> None:
    total = {
        "expected": 0,
        "found": 0,
        "extra_ready": 0,
        "extra_review": 0,
        "due_ok": 0,
        "review_ok": 0,
        "unsafe": 0,
    }
    saved = []
    paths = sorted((FOLDER / "meetings").glob("*.json"))
    meetings = [json.loads(path.read_text()) for path in paths]
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(ask_model, meetings))
    for meeting, (lines, tasks) in zip(meetings, results, strict=True):
        pairs = match(meeting["expected"], tasks)
        used = [id(task) for _, task in pairs]
        extra = [task for task in tasks if id(task) not in used]
        total["expected"] += len(meeting["expected"])
        total["found"] += len(pairs)
        total["extra_ready"] += sum(not t.needs_review for t in extra)
        total["extra_review"] += sum(t.needs_review for t in extra)
        for item, task in pairs:
            total["due_ok"] += (task.due_date and task.due_date.isoformat()) == item["due_date"]
            total["review_ok"] += task.needs_review == item["needs_review"]
            total["unsafe"] += item["needs_review"] and not task.needs_review
        print(f"\n{meeting['title']}: найдено {len(pairs)} из {len(meeting['expected'])}")
        for task in tasks:
            mark = "проверить" if task.needs_review else "готово"
            print(f"  [{mark}] {task.title} | {task.owner} | {task.due_date} | {task.reasons}")
        for item in meeting["expected"]:
            if not any(item is found for found, _ in pairs):
                print(f"  ПРОПУЩЕНО: {meeting['transcript'][item['line']]}")
        saved.append(
            {
                "title": meeting["title"],
                "date": meeting["date"],
                "lines": [line.model_dump() for line in lines],
                "tasks": [task.model_dump(mode="json") for task in tasks],
            }
        )
    print(
        f"\nНайдено {total['found']} из {total['expected']}"
        f"\nЛишних в «готово»: {total['extra_ready']}, в «проверить»: {total['extra_review']}"
        f"\nСрок верен: {total['due_ok']} из {total['found']}"
        f"\nПометка верна: {total['review_ok']} из {total['found']}"
        f"\nСпорное прошло как готовое: {total['unsafe']}"
    )
    if "--save" in sys.argv:
        target = FOLDER.parent / "app/static/examples.json"
        target.write_text(json.dumps(saved, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()
