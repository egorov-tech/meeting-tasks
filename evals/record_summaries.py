"""Записать пересказы примеров для демо: LLM_PROVIDER=claude-cli LLM_MODEL=… \
uv run python -m evals.record_summaries

Сохраняются сами части ответа, поэтому демо показывает их так же, как живой поток.
"""

import asyncio
import json
import os
from datetime import date

from app.llm import get_stream
from app.summary import summarize
from evals.run import FOLDER


async def record(meeting: dict) -> list[str]:
    return [part async for part in summarize("\n".join(meeting["transcript"]), get_stream())]


async def main() -> None:
    paths = sorted((FOLDER / "meetings").glob("*.json"))
    meetings = [json.loads(path.read_text()) for path in paths]
    parts = await asyncio.gather(*map(record, meetings))
    saved = {
        "model": os.environ["LLM_MODEL"],
        "date": date.today().isoformat(),
        "meetings": {m["title"]: p for m, p in zip(meetings, parts, strict=True)},
    }
    target = FOLDER.parent / "app/static/summaries.json"
    target.write_text(json.dumps(saved, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    asyncio.run(main())
