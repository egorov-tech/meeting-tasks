import { parseDate, showDate } from "./dates.js";
import { $, count, el, notify } from "./dom.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");

let meeting;
let opened; // раскрытые поручения
let editing; // поручение, у которого открыты поля

export const readyTasks = () => meeting.tasks.filter((task) => !task.reasons.length);

export function showMeeting(data) {
  meeting = structuredClone(data);
  opened = new Set();
  editing = null;
  draw();
  $("talk").open = !meeting.tasks.length;
}

const node = (task) => $("groups").querySelector(`[data-task="${meeting.tasks.indexOf(task)}"]`);
const focusTask = (task) => node(task)?.querySelector(".row").focus({ preventScroll: true });
const scrollTo = (target, block = "nearest") =>
  target.scrollIntoView({ block, behavior: calm.matches ? "auto" : "smooth" });

function summary() {
  const total = meeting.tasks.length;
  const when = "Встреча " + showDate(meeting.date) + ". ";
  if (!total) return when + "Договорённостей не было, поручений нет.";
  const unclear = total - readyTasks().length;
  const found =
    count(total, "поручение", "поручения", "поручений") +
    " из " +
    count(meeting.lines.length, "реплики", "реплик", "реплик");
  return when + found + (unclear ? ", уточнить нужно " + unclear : ", всё готово к передаче") + ".";
}

export function draw() {
  $("heading").textContent = meeting.title;
  $("lead").textContent = summary();
  $("copy").hidden = $("download").hidden = !readyTasks().length;

  const unclear = meeting.tasks.filter((task) => task.reasons.length);
  const people = Map.groupBy
    ? Map.groupBy(readyTasks(), (task) => task.owner)
    : readyTasks().reduce((map, t) => map.set(t.owner, [...(map.get(t.owner) ?? []), t]), new Map());
  $("groups").replaceChildren(
    ...(unclear.length ? [drawGroup("Уточнить", unclear, "group ask")] : []),
    ...[...people].map(([owner, tasks]) => drawGroup(owner, tasks, "group")),
  );
  $("lines").replaceChildren(...meeting.lines.map(drawLine));
}

function drawGroup(name, tasks, className) {
  return el("section", { className }, el("h2", {}, name), el("div", {}, ...tasks.map(drawTask)));
}

function drawTask(task) {
  const open = opened.has(task);
  const unclear = task.reasons.length > 0;
  const facts = [
    unclear && task.owner,
    task.due_date && "до " + showDate(task.due_date, meeting.date),
  ].filter(Boolean);
  const row = el(
    "button",
    { className: "row", type: "button" },
    el("b", {}, task.title),
    facts.length ? el("span", { className: "due" }, facts.join(", ")) : null,
    unclear ? el("span", { className: "why" }, task.reasons.join(". ") + ".") : null,
  );
  row.setAttribute("aria-expanded", String(open));
  const content = el("div", {}, open ? drawSource(task) : null);
  const panel = el("div", { className: "task-body", inert: !open }, content);
  row.onclick = () => {
    const expand = !opened.has(task);
    if (expand) {
      opened.add(task);
      content.replaceChildren(drawSource(task));
    } else {
      opened.delete(task);
      if (editing === task) editing = null;
    }
    row.setAttribute("aria-expanded", String(expand));
    panel.inert = !expand;
  };
  const article = el("article", { className: "task" }, el("h3", {}, row), panel);
  article.dataset.task = meeting.tasks.indexOf(task);
  return article;
}

/** Перерисовать одно поручение на месте, фокус остаётся на нём. */
function redraw(task) {
  node(task).replaceWith(drawTask(task));
  focusTask(task);
}

function drawSource(task) {
  const box = el("div", { className: "source" });
  if (task.line === null) {
    box.append(el("p", {}, "Модель сослалась на слова, которых в разговоре нет: «" + task.quote + "»"));
  } else {
    const from = Math.max(0, task.line - 1);
    meeting.lines.slice(from, task.line + 2).forEach(({ speaker, text }, i) => {
      const said = from + i === task.line;
      box.append(el("p", { className: said ? "said" : "" }, el("b", {}, (speaker ?? "Без имени") + ". "), text));
    });
  }
  if (editing === task) {
    box.append(drawEditor(task));
    return box;
  }
  const actions = el("div", { className: "actions" });
  const action = (label, onclick) =>
    actions.append(el("button", { className: "link", type: "button", onclick }, label));
  if (task.reasons.length) {
    action("Уточнить", () => {
      const previous = editing;
      editing = task;
      if (previous) node(previous)?.replaceWith(drawTask(previous));
      redraw(task);
      const inputs = [...node(task).querySelectorAll("input")];
      (inputs.find((input) => !input.value) ?? inputs[0]).focus();
    });
    action("Это не поручение", () => drop(task));
  }
  if (task.line !== null) action("Показать в разговоре", () => showLine(task));
  if (actions.children.length) box.append(actions);
  return box;
}

function drawEditor(task) {
  const id = "error-" + meeting.tasks.indexOf(task);
  const owner = el("input", { autocomplete: "off", value: task.owner ?? "" });
  const due = el("input", {
    autocomplete: "off",
    value: task.due_date ? showDate(task.due_date, meeting.date) : "",
    placeholder: "25 января",
  });
  const error = el("p", { id, className: "why" });
  error.setAttribute("role", "alert");
  for (const input of [owner, due]) {
    input.setAttribute("aria-describedby", id);
    input.oninput = () => {
      input.removeAttribute("aria-invalid");
      error.textContent = "";
    };
  }
  const cancel = () => {
    editing = null;
    redraw(task);
  };
  const form = el(
    "form",
    { className: "edit", noValidate: true },
    el("label", { className: "field" }, "Кто делает", owner),
    el("label", { className: "field" }, "К какому дню", due),
    error,
    el(
      "div",
      { className: "actions" },
      el("button", { className: "button" }, "Подтвердить"),
      el("button", { className: "link", type: "button", onclick: cancel }, "Отмена"),
    ),
  );
  form.onkeydown = (event) => {
    if (event.key === "Escape") cancel();
  };
  const fail = (input, message) => {
    input.setAttribute("aria-invalid", "true");
    error.textContent = message;
    input.focus();
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    const name = owner.value.trim();
    const date = parseDate(due.value, meeting.date);
    if (!name) return fail(owner, "Напишите имя того, кто делает.");
    if (!date) return fail(due, "Напишите день и месяц, например 25 января.");
    Object.assign(task, { owner: name, due_date: date, reasons: [] });
    editing = null;
    opened.delete(task);
    draw();
    reveal(task);
    notify("Поручение подтверждено");
  };
  return form;
}

function drop(task) {
  const index = meeting.tasks.indexOf(task);
  const source = meeting;
  meeting.tasks.splice(index, 1);
  draw();
  const next = $("groups").querySelector(".row");
  (next ?? $("heading")).focus({ preventScroll: true });
  notify("Поручение убрано", () => {
    if (meeting !== source) return;
    meeting.tasks.splice(index, 0, task);
    draw();
    reveal(task);
  });
}

/** Показать поручение после переноса или перехода из разговора. */
function reveal(task) {
  const target = node(task);
  focusTask(task);
  scrollTo(target);
  target.classList.add("new");
  setTimeout(() => target.classList.remove("new"), 1200);
}

function drawLine({ speaker, text }, index) {
  const linked = meeting.tasks.filter((task) => task.line === index);
  let said = el("span", {}, text);
  if (linked.length) {
    let turn = 0;
    said = el("button", { type: "button", title: "Показать поручение" }, text);
    said.onclick = () => {
      const task = linked[turn++ % linked.length];
      opened.add(task);
      node(task).replaceWith(drawTask(task));
      reveal(task);
    };
  }
  return el("li", {}, el("b", {}, speaker ?? "Без имени"), said);
}

function showLine(task) {
  $("talk").open = true;
  $("lines").querySelector(".on")?.classList.remove("on");
  const line = $("lines").children[task.line];
  line.classList.add("on");
  line.querySelector("button").focus({ preventScroll: true });
  scrollTo(line, "center");
}
