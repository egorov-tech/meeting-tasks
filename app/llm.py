"""Два способа обратиться к модели: HTTP API и локальный Claude Code."""

import asyncio
import json
import os
import subprocess
from collections.abc import AsyncGenerator, Callable

import httpx

Ask = Callable[[str, str], str]
Stream = Callable[[str, str], AsyncGenerator[str]]


class LLMError(RuntimeError):
    pass


def _api_request(system: str, user: str, **options) -> dict:
    key, model = os.getenv("LLM_API_KEY"), os.getenv("LLM_MODEL")
    if not key or not model:
        raise LLMError("Не заданы LLM_API_KEY и LLM_MODEL")
    base = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    return {
        "url": f"{base}/chat/completions",
        "headers": {"Authorization": f"Bearer {key}"},
        "json": {
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            **options,
        },
    }


def ask_api(system: str, user: str) -> str:
    request = _api_request(system, user, response_format={"type": "json_object"})
    try:
        response = httpx.post(**request, timeout=90)
        response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
        if not isinstance(content, str) or not content.strip():
            raise LLMError("Модель не вернула текст")
        return content
    except httpx.HTTPStatusError as error:
        raise LLMError(f"Модель ответила ошибкой {error.response.status_code}") from error
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as error:
        raise LLMError("Модель не ответила") from error


async def stream_api(system: str, user: str) -> AsyncGenerator[str]:
    """Части ответа по мере готовности. Обрыв до конца ответа — ошибка, а не короткий ответ."""
    request = _api_request(system, user, stream=True)
    finish = None
    try:
        async with (
            httpx.AsyncClient(timeout=90) as client,
            client.stream("POST", **request) as response,
        ):
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    finish = finish or "stop"
                    break
                chunk = json.loads(data)
                if chunk.get("error"):
                    raise LLMError("Модель прервала ответ с ошибкой")
                for choice in chunk.get("choices") or []:
                    finish = choice.get("finish_reason") or finish
                    if text := (choice.get("delta") or {}).get("content"):
                        yield text
    except httpx.HTTPStatusError as error:
        raise LLMError(f"Модель ответила ошибкой {error.response.status_code}") from error
    except httpx.HTTPError as error:
        raise LLMError("Связь с моделью оборвалась") from error
    except (AttributeError, TypeError, ValueError) as error:
        raise LLMError("Модель прислала непонятный ответ") from error
    if finish is None:
        raise LLMError("Ответ модели оборвался")
    if finish != "stop":
        raise LLMError("Модель не дописала ответ")


def _claude_command(system: str, *options: str) -> list[str]:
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
        *options,
    ]
    if model := os.getenv("LLM_MODEL"):
        command += ["--model", model]
    return command


def ask_claude_cli(system: str, user: str) -> str:
    try:
        done = subprocess.run(
            _claude_command(system),
            check=False,
            input=user,
            capture_output=True,
            text=True,
            timeout=180,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        raise LLMError("Claude Code не ответил") from error
    if done.returncode:
        raise LLMError("Claude Code завершился с ошибкой")
    return done.stdout


async def stream_claude_cli(system: str, user: str) -> AsyncGenerator[str]:
    options = ("--output-format", "stream-json", "--include-partial-messages", "--verbose")
    process = None
    try:
        process = await asyncio.create_subprocess_exec(
            *_claude_command(system, *options),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
            limit=2**22,
        )
        process.stdin.write(user.encode())
        process.stdin.close()
        while line := await asyncio.wait_for(process.stdout.readline(), 180):
            message = json.loads(line)
            if message.get("type") == "result":
                if message.get("is_error"):
                    break
                return
            delta = message.get("event", {}).get("delta", {})
            if delta.get("type") == "text_delta":
                yield delta["text"]
    except (OSError, TimeoutError, ValueError) as error:
        raise LLMError("Claude Code не ответил") from error
    finally:
        # Запрос отменили или ответ закончился: процесс больше не нужен
        if process and process.returncode is None:
            process.kill()
    raise LLMError("Claude Code завершился с ошибкой")


def _use_cli() -> bool:
    return os.getenv("LLM_PROVIDER") == "claude-cli"


def get_ask() -> Ask:
    return ask_claude_cli if _use_cli() else ask_api


def get_stream() -> Stream:
    return stream_claude_cli if _use_cli() else stream_api
