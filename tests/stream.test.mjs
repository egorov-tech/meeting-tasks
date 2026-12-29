import assert from "node:assert/strict";
import { test } from "node:test";
import { readEvents, replay, requestSummary } from "../app/static/stream.js";

const bytes = (text) => new TextEncoder().encode(text);
const body = (...chunks) =>
  new ReadableStream({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
const collect = async (source) => {
  const items = [];
  for await (const item of source) items.push(item);
  return items;
};
const delta = (text) => `event: delta\ndata: ${JSON.stringify({ text })}\n\n`;
const DONE = "event: done\ndata: {}\n\n";
const answer = (text, options) => async () => new Response(body(bytes(text)), options);

for (const [name, newline] of [["LF", "\n"], ["CRLF", "\r\n"], ["CR", "\r"]]) {
  test(`граница куска в любом месте не меняет события, ${name}`, async () => {
    const all = bytes((": ping\n\n" + delta("Смета «ёж» 🙂\n\n- да") + DONE).replaceAll("\n", newline));
    const whole = await collect(readEvents(body(all)));
    assert.deepEqual(whole.map((item) => item.event), ["delta", "done"]);
    assert.equal(JSON.parse(whole[0].data).text, "Смета «ёж» 🙂\n\n- да");
    for (let cut = 1; cut < all.length; cut++) {
      assert.deepEqual(await collect(readEvents(body(all.slice(0, cut), all.slice(cut)))), whole, `разрез ${cut}`);
    }
    assert.deepEqual(await collect(readEvents(body(...Array.from(all, (byte) => Uint8Array.of(byte))))), whole);
  });
}

test("несколько строк data собираются в одно событие", async () => {
  assert.deepEqual(await collect(readEvents(body(bytes("data: a\ndata:b\n\n")))), [{ event: "message", data: "a\nb" }]);
});

test("законченный ответ отдаёт все части", async () => {
  assert.deepEqual(await collect(requestSummary("текст", null, answer(delta("При") + delta("вет") + DONE))), ["При", "вет"]);
});

test("поток без done считается оборванным, но показанное не теряется", async () => {
  const seen = [];
  await assert.rejects(async () => {
    for await (const part of requestSummary("текст", null, answer(delta("При")))) seen.push(part);
  }, /оборвался/);
  assert.deepEqual(seen, ["При"]);
});

test("причина ошибки доходит до человека", async () => {
  const failed = 'event: error\ndata: {"detail":"Модель не ответила"}\n\n';
  await assert.rejects(collect(requestSummary("т", null, answer(failed))), /Модель не ответила/);
  await assert.rejects(collect(requestSummary("т", null, answer('{"detail":"Текст короткий"}', { status: 422 }))), /Текст короткий/);
  await assert.rejects(collect(requestSummary("т", null, answer("<h1>502</h1>", { status: 502 }))), /Проверьте настройки/);
});

test("запись останавливается по сигналу", async () => {
  const stop = new AbortController();
  const seen = [];
  await assert.rejects(async () => {
    for await (const part of replay(["а", "б", "в"], stop.signal, 1)) {
      seen.push(part);
      if (seen.length === 2) stop.abort();
    }
  }, { name: "AbortError" });
  assert.deepEqual(seen, ["а", "б"]);
});
