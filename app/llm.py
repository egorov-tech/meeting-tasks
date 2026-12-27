"""Два способа обратиться к модели: HTTP API и локальный Claude Code."""

import os
import subprocess
from collections.abc import Callable

import httpx

Ask = Callable[[str, str], str]


class LLMError(RuntimeError):
    pass


def ask_api(system: str, user: str) -> str:
    key, model = os.getenv("LLM_API_KEY"), os.getenv("LLM_MODEL")
    if not key or not model:
        raise LLMError("Не заданы LLM_API_KEY и LLM_MODEL")
    base = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    try:
        response = httpx.post(
            f"{base}/chat/completions",
            headers={"Authorization": f"Bearer {key}"},
            json={
                "model": model,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
            },
            timeout=90,
        )
        response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
        if not isinstance(content, str) or not content.strip():
            raise LLMError("Модель не вернула текст")
        return content
    except httpx.HTTPStatusError as error:
        raise LLMError(f"Модель ответила ошибкой {error.response.status_code}") from error
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as error:
        raise LLMError("Модель не ответила") from error


def ask_claude_cli(system: str, user: str) -> str:
    """Для разработки. Инструменты выключены: текст встречи не должен ничего запускать."""
    command = [
        "claude",
        "-p",
        "--system-prompt",
        system,
        "--tools",
        "",
        "--strict-mcp-config",
        "--setting-sources",
        "",
        "--no-session-persistence",
    ]
    if model := os.getenv("LLM_MODEL"):
        command += ["--model", model]
    try:
        done = subprocess.run(
            command, check=False, input=user, capture_output=True, text=True, timeout=180
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        raise LLMError("Claude Code не ответил") from error
    if done.returncode:
        raise LLMError("Claude Code завершился с ошибкой")
    return done.stdout


def get_ask() -> Ask:
    return ask_claude_cli if os.getenv("LLM_PROVIDER") == "claude-cli" else ask_api
