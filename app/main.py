from datetime import date
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.extract import extract
from app.llm import LLMError, get_ask

app = FastAPI(title="Поручения из встреч")


class Request(BaseModel):
    transcript: str = Field(min_length=20, max_length=60_000)
    meeting_date: date


@app.post("/api/extract")
def run(request: Request) -> dict:
    if len(request.transcript.strip()) < 20:
        raise HTTPException(422, "Текст встречи слишком короткий")
    try:
        lines, tasks = extract(request.transcript, request.meeting_date, get_ask())
    except LLMError as error:
        raise HTTPException(502, str(error)) from error
    return {"lines": lines, "tasks": tasks}


app.mount("/", StaticFiles(directory=Path(__file__).parent / "static", html=True))
