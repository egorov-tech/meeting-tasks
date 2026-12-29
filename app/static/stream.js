/** Разбирает Server-Sent Events. Граница куска может прийтись на середину буквы, строки или события. */
export async function* readEvents(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let event = "message";
  let data = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      // Возврат каретки в самом конце оставляем: следом может прийти его пара \n
      const lines = buffer.split(done ? /\r\n|\n|\r/ : /\r\n|\n|\r(?!$)/);
      buffer = lines.pop();
      for (const line of lines) {
        if (!line) {
          if (data.length) yield { event, data: data.join("\n") };
          event = "message";
          data = [];
          continue;
        }
        const colon = line.indexOf(":");
        const name = colon < 0 ? line : line.slice(0, colon);
        const field = colon < 0 ? "" : line.slice(colon + 1).replace(/^ /, "");
        if (name === "event") event = field;
        if (name === "data") data.push(field);
      }
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

/** Пересказ с сервера по частям. Без события done ответ считается оборванным. */
export async function* requestSummary(transcript, signal, send = fetch) {
  const response = await send("api/summary", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transcript }),
    signal,
  });
  if (!response.ok) {
    const reply = await response.json().catch(() => null);
    throw new Error(typeof reply?.detail === "string" ? reply.detail : "Проверьте настройки сервера и модели");
  }
  for await (const { event, data } of readEvents(response.body)) {
    if (event === "done") return;
    const message = JSON.parse(data);
    if (event === "error") throw new Error(message.detail);
    if (event === "delta") yield message.text;
  }
  throw new Error("Ответ оборвался");
}

/** Тот же пересказ, записанный заранее: в демо сервера нет. */
export async function* replay(parts, signal, pause = 45) {
  for (const part of parts) {
    if (pause) await new Promise((resolve) => setTimeout(resolve, pause));
    signal?.throwIfAborted();
    yield part;
  }
}
