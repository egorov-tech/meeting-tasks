import httpx
import pytest
from fastapi.testclient import TestClient

from app import llm, main


@pytest.mark.parametrize("content", [None, [], "", "  "])
def test_invalid_content_is_a_provider_error(monkeypatch, content):
    monkeypatch.setenv("LLM_API_KEY", "local-test")
    monkeypatch.setenv("LLM_MODEL", "test")

    def reply(url, **kwargs):
        return httpx.Response(
            200,
            request=httpx.Request("POST", url),
            json={"choices": [{"message": {"content": content}}]},
        )

    monkeypatch.setattr(httpx, "post", reply)
    with pytest.raises(llm.LLMError, match="не вернула текст"):
        llm.ask_api("test", "example")


def test_whitespace_is_rejected_before_provider_call(monkeypatch):
    monkeypatch.setattr(main, "get_ask", lambda: pytest.fail("unexpected provider call"))
    response = TestClient(main.app).post(
        "/api/extract", json={"transcript": " " * 25, "meeting_date": "2027-01-18"}
    )
    assert response.status_code == 422
