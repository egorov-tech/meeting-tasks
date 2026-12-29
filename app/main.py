import json
from collections.abc import AsyncGenerator
from contextlib import aclosing
from datetime import date
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.extract import extract
from app.llm import LLMError, get_ask, get_stream
from app.summary import summarize

app = FastAPI(title="Поручения из встреч")


class Meeting(BaseModel):
    transcript: str = Field(min_length=20, max_length=60_000)

    def text(self) -> str:
        if len(self.transcript.strip()) < 20:
            raise HTTPException(422, "Текст встречи слишком короткий")
        return self.transcript


class DatedMeeting(Meeting):
    meeting_date: date


@app.post("/api/extract")
def run(request: DatedMeeting) -> dict:
    transcript = request.text()
    try:
        lines, tasks = extract(transcript, request.meeting_date, get_ask())
    except LLMError as error:
        raise HTTPException(502, str(error)) from error
    return {"lines": lines, "tasks": tasks}


def event(name: str, data: dict) -> str:
    # JSON убирает переносы строк из текста: в SSE пустая строка завершает событие
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@app.post("/api/summary")
async def summary(request: Meeting) -> StreamingResponse:
    parts = summarize(request.text(), get_stream())

    async def events() -> AsyncGenerator[str]:
        try:
            async with aclosing(parts):
                async for part in parts:
                    yield event("delta", {"text": part})
        except LLMError as error:
            yield event("error", {"detail": str(error)})
        else:
            yield event("done", {})

    headers = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
    return StreamingResponse(events(), media_type="text/event-stream", headers=headers)


app.mount("/", StaticFiles(directory=Path(__file__).parent / "static", html=True))
