from datetime import date

from pydantic import BaseModel, Field


class Draft(BaseModel):
    """Поручение в том виде, в каком его вернула модель. Доверять ему рано."""

    title: str = Field(min_length=3, max_length=300)
    owner: str | None = None
    due_text: str | None = None
    quote: str = Field(min_length=3)
    firm: bool = True


class DraftList(BaseModel):
    tasks: list[Draft]


class Task(BaseModel):
    title: str
    owner: str | None
    due_text: str | None
    due_date: date | None
    quote: str
    line: int | None
    reasons: list[str]

    @property
    def needs_review(self) -> bool:
        return bool(self.reasons)


class Line(BaseModel):
    speaker: str | None
    text: str
