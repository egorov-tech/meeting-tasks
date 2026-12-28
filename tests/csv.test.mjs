import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { tasksToCsv } from "../app/static/csv.js";

const MEETING = { title: "Открытие магазина", date: "2027-01-18" };
const task = (extra) => ({
  title: "Прислать смету",
  owner: "Павел",
  due_date: "2027-01-22",
  quote: "Пришли её до пятницы.",
  reasons: [],
  ...extra,
});

/** Читает CSV по правилам RFC 4180 независимо от кода, который его пишет. */
function parse(csv) {
  const rows = [[]];
  let cell = "";
  let quoted = false;
  for (let i = csv.startsWith("\uFEFF") ? 1 : 0; i < csv.length; i++) {
    const char = csv[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (csv[i + 1] === '"') cell += csv[++i];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ";") rows.at(-1).push(cell), (cell = "");
    else if (char === "\r" && csv[i + 1] === "\n") rows.at(-1).push(cell), (cell = ""), rows.push([]), i++;
    else cell += char;
  }
  assert.equal(quoted, false, "кавычка не закрыта");
  assert.deepEqual(rows.pop(), [], "файл заканчивается переводом строки");
  return rows;
}

test("в строке есть всё, чтобы проверить поручение", () => {
  assert.deepEqual(parse(tasksToCsv(MEETING, [task()])), [
    ["Поручение", "Исполнитель", "Срок", "Встреча", "Дата встречи", "Цитата"],
    ["Прислать смету", "Павел", "2027-01-22", "Открытие магазина", "2027-01-18", "Пришли её до пятницы."],
  ]);
});

test("файл начинается с метки UTF-8 для Excel", () => {
  assert.equal(tasksToCsv(MEETING, [task()])[0], "\uFEFF");
});

test("точка с запятой, кавычки и переносы остаются внутри ячейки", () => {
  const quote = '«Ромашка»; "срочно"\nсегодня\r\nили завтра';
  const rows = parse(tasksToCsv(MEETING, [task({ quote }), task()]));
  assert.equal(rows.length, 3);
  assert.equal(rows[1].at(-1), quote);
});

test("значение, похожее на формулу, становится текстом", () => {
  for (const value of ['=HYPERLINK("http://x","y")', "+7 900", "-1", "@SUM(A1)", "\t=1+1", "\r=1+1"]) {
    const [, row] = parse(tasksToCsv({ ...MEETING, title: value }, [task({ title: value, owner: value, quote: value })]));
    for (const index of [0, 1, 3, 5]) assert.equal(row[index], "'" + value, JSON.stringify(value));
  }
});

test("знаки внутри текста не меняются", () => {
  const [, row] = parse(tasksToCsv(MEETING, [task({ quote: "Скидка = 5%, а не -10" })]));
  assert.equal(row.at(-1), "Скидка = 5%, а не -10");
});

test("все примеры демо выгружаются без потерь", async () => {
  const examples = JSON.parse(await readFile(new URL("../app/static/examples.json", import.meta.url)));
  for (const example of examples) {
    const ready = example.tasks.filter((item) => !item.reasons.length);
    const rows = parse(tasksToCsv(example, ready)).slice(1);
    assert.deepEqual(
      rows.map(([title, owner, due]) => [title, owner, due]),
      ready.map((item) => [item.title, item.owner, item.due_date]),
      example.title,
    );
  }
});
