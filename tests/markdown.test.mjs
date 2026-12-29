import assert from "node:assert/strict";
import { test } from "node:test";
import { parseMarkdown } from "../app/static/markdown.js";

const SAMPLE = `## Решили

- Смета **вместе со светильниками**
- Касса в *среду*, код \`A-1\`
  - вложенный [сайт](https://example.com/a)

1. Первый
2. Второй

Обычный текст
в две строки.`;

const inline = (text) => parseMarkdown(text)[0].inline;

test("заголовки, списки, абзацы", () => {
  const [heading, list, ordered, paragraph] = parseMarkdown(SAMPLE);
  assert.deepEqual(heading, { type: "heading", level: 2, inline: ["Решили"] });
  assert.equal(list.ordered, false);
  assert.deepEqual(list.items[0].inline, ["Смета ", { type: "strong", inline: ["вместе со светильниками"] }]);
  assert.deepEqual(list.items[1].inline, ["Касса в ", { type: "em", inline: ["среду"] }, ", код ", { type: "code", text: "A-1" }]);
  assert.deepEqual(list.items[1].children[0].items[0].inline, [
    "вложенный ",
    { type: "link", href: "https://example.com/a", inline: ["сайт"] },
  ]);
  assert.equal(ordered.ordered, true);
  assert.equal(ordered.items.length, 2);
  assert.deepEqual(paragraph.inline, ["Обычный текст в две строки."]);
});

test("список сразу после абзаца и пункты через пустую строку", () => {
  const blocks = parseMarkdown("Итог:\n- раз\n\n- два\n\n3. три");
  assert.deepEqual(blocks.map((block) => block.type), ["paragraph", "list", "list"]);
  assert.equal(blocks[1].items.length, 2);
  assert.equal(blocks[2].start, 3);
});

test("HTML, картинки и опасные ссылки остаются текстом", () => {
  for (const text of [
    "<img src=x onerror=alert(1)>",
    "<script>alert(1)</script>",
    "![](https://example.com/?q=1)",
    "![схема](https://example.com/a.png)",
    "[тут](javascript:alert(1))",
    "[тут](JaVaScRiPt:alert)",
    "[тут](data:text/html,1)",
    "[тут](//example.com)",
    "[тут](/api/extract)",
  ]) {
    assert.deepEqual(inline(text), [text]);
  }
});

test("обычные звёздочки и подчёркивания не разметка", () => {
  for (const text of ["2 * 3 * 4", "snake_case_name", "** не жирный **", "#тег"]) assert.deepEqual(inline(text), [text]);
});

test("незакрытое выделение не мелькает, пока текст пишется", () => {
  const draft = (text) => parseMarkdown(text, true);
  assert.deepEqual(draft("- Смета **вмес")[0].items[0].inline, ["Смета ", { type: "strong", inline: ["вмес"] }]);
  assert.deepEqual(draft("Смета **")[0].inline, ["Смета"]);
  assert.deepEqual(draft("Код `A-")[0].inline, ["Код ", { type: "code", text: "A-" }]);
  assert.deepEqual(draft("См. [сайт](https://exa")[0].inline, ["См. сайт"]);
  assert.deepEqual(draft("Решили\n\n##").length, 1);
  assert.deepEqual(draft("Решили\n\n-").length, 1);
});

test("любой отрезок ответа разбирается, конец совпадает с целым", () => {
  for (let end = 0; end <= SAMPLE.length; end++) {
    const text = JSON.stringify(parseMarkdown(SAMPLE.slice(0, end), true));
    assert.ok(!text.includes("**") && !text.includes("`"), text);
  }
  assert.deepEqual(parseMarkdown(SAMPLE, true), parseMarkdown(SAMPLE));
});

test("длинный мусор не подвешивает страницу", () => {
  const started = performance.now();
  for (const piece of ["**a", "*a ", "[a](", "`a", "![", "  - a\n"]) parseMarkdown(piece.repeat(5000), true);
  assert.ok(performance.now() - started < 1500);
});
