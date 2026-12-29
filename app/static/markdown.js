// Небольшая часть Markdown: заголовки, списки, выделение, код в строке, ссылки.
// Остальное, включая HTML и картинки, остаётся текстом: ответ модели — чужие данные.
const ITEM = /^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(\S.*)$/;
const HEADING = /^(#{1,6})\s+(\S.*?)\s*#*$/;
const INLINE =
  /`([^`]+)`|\*\*([^\s*](?:[^*]*[^\s*])?)\*\*|\*([^\s*](?:[^*]*[^\s*])?)\*|!?\[([^[\]]*)\]\(([^()\s]*)\)/g;

function parseInline(text) {
  const parts = [];
  const push = (part) => {
    if (typeof part === "string" && typeof parts.at(-1) === "string") parts[parts.length - 1] += part;
    else if (part) parts.push(part);
  };
  let from = 0;
  for (const match of text.matchAll(INLINE)) {
    const [raw, code, strong, em, label, href] = match;
    push(text.slice(from, match.index));
    from = match.index + raw.length;
    if (code) push({ type: "code", text: code });
    else if (strong) push({ type: "strong", inline: parseInline(strong) });
    else if (em) push({ type: "em", inline: parseInline(em) });
    else if (label && raw[0] !== "!" && /^https?:\/\/./i.test(href)) push({ type: "link", href, inline: [label] });
    else push(raw);
  }
  push(text.slice(from));
  return parts;
}

/** Пока текст пишется, последняя строка обрывается где угодно. Прячем половинки разметки. */
function closeTail(text) {
  const start = text.lastIndexOf("\n") + 1;
  let line = text.slice(start);
  if (/^\s*(?:#{1,6}|[-*+]|\d{1,9}[.)]?)?\s*$/.test(line)) return text.slice(0, start);
  if (line.split("`").length % 2 === 0) line = line.endsWith("`") ? line.slice(0, -1) : line + "`";
  else {
    const link = line.lastIndexOf("](");
    const open = link < 0 ? -1 : line.lastIndexOf("[", link);
    if (open >= 0 && !line.includes(")", link)) line = line.slice(0, open) + line.slice(open + 1, link);
    const bold = line.split("**").length % 2 === 0;
    if (bold) line = /\*\*\*?$/.test(line) ? line.replace(/\*+$/, "") : line.replace(/\s*\*?$/, "") + "**";
    else if (/(^|[^*])\*$/.test(line) && line.split("*").length % 2 === 0) line = line.slice(0, -1);
  }
  return text.slice(0, start) + line;
}

export function parseMarkdown(text, unfinished = false) {
  const blocks = [];
  let lists = []; // открытые списки, от внешнего к вложенному
  let paragraph = null;
  const source = unfinished ? closeTail(text) : text;
  for (const line of source.split(/\r?\n/)) {
    if (!line.trim()) {
      paragraph = null;
      continue;
    }
    const heading = HEADING.exec(line);
    const item = ITEM.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2] });
      paragraph = null;
      lists = [];
    } else if (item) {
      const [, space, number, content] = item;
      const indent = space.length;
      const ordered = number !== undefined;
      while (lists.length > 1 && indent < lists.at(-1).indent) lists.pop();
      let open = lists.at(-1);
      if (open && indent >= open.indent + 2 && lists.length < 4) {
        const block = { type: "list", ordered, start: Number(number ?? 1), items: [] };
        open.block.items.at(-1).children.push(block);
        open = { indent, block };
        lists.push(open);
      } else if (!open || open.block.ordered !== ordered) {
        const block = { type: "list", ordered, start: Number(number ?? 1), items: [] };
        const parent = lists.at(-2);
        if (parent) parent.block.items.at(-1).children.push(block);
        else blocks.push(block);
        open = { indent, block };
        lists.splice(-1, 1, open);
      }
      paragraph = { text: content, children: [] };
      open.block.items.push(paragraph);
    } else if (paragraph) {
      paragraph.text += " " + line.trim();
    } else {
      paragraph = { type: "paragraph", text: line.trim() };
      blocks.push(paragraph);
      lists = [];
    }
  }
  return blocks.map(finish);
}

function finish({ text, items, children, ...block }) {
  if (items) return { ...block, items: items.map(finish) };
  return { ...block, inline: parseInline(text.trim()), ...(children && { children: children.map(finish) }) };
}
