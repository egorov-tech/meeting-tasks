import { showDate } from "./dates.js";
import { $, el } from "./dom.js";
import { parseMarkdown } from "./markdown.js";
import { replay, requestSummary } from "./stream.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const UNCHECKED = "Код этот текст не проверяет, сверяйтесь с разговором.";

let meeting;
let running; // AbortController, пока модель пишет

const TAGS = { strong: "strong", em: "em", paragraph: "p" };
const drawInline = (parts) =>
  parts.map((part) => {
    if (typeof part === "string") return part;
    if (part.type === "code") return el("code", {}, part.text);
    if (part.type === "link") {
      return el("a", { href: part.href, target: "_blank", rel: "noopener noreferrer" }, ...part.inline);
    }
    return el(TAGS[part.type], {}, ...drawInline(part.inline));
  });

function drawBlock(block) {
  if (block.type === "list") {
    const items = block.items.map((item) =>
      el("li", {}, ...drawInline(item.inline), ...item.children.map(drawBlock)),
    );
    return el(block.ordered ? "ol" : "ul", block.ordered ? { start: block.start } : {}, ...items);
  }
  const tag = block.type === "heading" ? (block.level > 2 ? "h4" : "h3") : TAGS[block.type];
  return el(tag, {}, ...drawInline(block.inline));
}

let drawn = [];
/** Заменяет только изменившиеся блоки: выделенный текст в готовых абзацах не сбрасывается. */
function drawText(text, unfinished) {
  const box = $("summary-text");
  const blocks = parseMarkdown(text, unfinished);
  const keys = blocks.map((block) => JSON.stringify(block));
  blocks.forEach((block, i) => {
    if (keys[i] === drawn[i]) return;
    if (box.children[i]) box.children[i].replaceWith(drawBlock(block));
    else box.append(drawBlock(block));
  });
  while (box.children.length > blocks.length) box.lastElementChild.remove();
  drawn = keys;
}

function show({ note, button, error = "", status = "", busy = false }) {
  $("summary-note").textContent = note;
  $("summary-run").textContent = button;
  $("summary-error").textContent = error;
  $("summary-status").textContent = status;
  $("summary-text").setAttribute("aria-busy", String(busy));
}

const source = () =>
  meeting.recorded
    ? `Запись ответа ${meeting.recorded.model} от ${showDate(meeting.recorded.date)}. ${UNCHECKED}`
    : `Пересказ написала модель. ${UNCHECKED}`;

/** Новая встреча: прошлый ответ останавливается, его текст сюда уже не попадёт. */
export function resetSummary(data) {
  running?.abort();
  running = null;
  meeting = data;
  drawText("");
  show({
    note: data.recorded
      ? "Что решили, что обсудили и что осталось открытым. Ответ модели записан заранее."
      : "Что решили, что обсудили и что осталось открытым. Текст встречи ещё раз уйдёт модели.",
    button: data.recorded ? "Показать итоги" : "Собрать итоги",
  });
}

async function run() {
  const control = (running = new AbortController());
  const { signal } = control;
  const parts = meeting.recorded
    ? replay(meeting.recorded.parts, signal, calm.matches ? 0 : 45)
    : requestSummary(meeting.transcript, signal);
  let text = "";
  let frame = 0;
  drawText("");
  show({ note: "Модель читает разговор…", button: "Остановить", status: "Собираем итоги", busy: true });
  try {
    for await (const part of parts) {
      if (signal.aborted) break;
      if (!text) $("summary-note").textContent = source();
      text += part;
      // В фоновой вкладке кадров нет, накопленный текст покажет последняя отрисовка
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        // Кадр мог быть запланирован до того, как открыли другую встречу
        if (running === control) drawText(text, true);
      });
    }
    signal.throwIfAborted();
    cancelAnimationFrame(frame);
    drawText(text);
    show({ note: source(), button: meeting.recorded ? "Показать ещё раз" : "Собрать заново", status: "Итоги готовы" });
  } catch (error) {
    cancelAnimationFrame(frame);
    if (running !== control) return; // открыли другую встречу
    drawText(text);
    const again = meeting.recorded ? "Показать ещё раз" : "Собрать заново";
    if (signal.aborted) {
      const stopped = text ? "Остановлено, текст неполный." : "Остановлено.";
      show({ note: stopped, button: again, status: stopped });
    } else {
      const reason = error instanceof TypeError ? "Сервер не отвечает" : error.message;
      show({
        note: text ? "Текст неполный. " + UNCHECKED : "Поручения выше это не затронуло.",
        button: "Повторить",
        error: `Не удалось собрать итоги. ${reason}.`,
      });
    }
  }
  if (running === control) running = null;
}

$("summary-run").onclick = () => (running ? running.abort() : run());
