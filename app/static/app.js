const $ = (id) => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const paths = {
  calendar: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18",
  user: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2",
  demo: "M8 3h8l4 4v14H4V3h4m0 8h8m-8 4h6",
  plus: "M5 12h14M12 5v14",
  back: "M20 12H4m7-7-7 7 7 7",
  copy: "M9 9h12v12H9zM15 5V3H3v12h2",
  quote: "M4 4h16q1 0 1 1v11H9l-5 4V4M8 9h8m-8 3h5",
  review: "M12 8v5m0 3v.1M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  ready: "m8 12 3 3 5-6M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
};

function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const fact = (name, value) => el("span", {}, icon(name), value);
const showDate = (iso) =>
  new Date(iso + "T00:00").toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const plural = new Intl.PluralRules("ru");
const people = (n) =>
  n + " " + ({ one: "участник", few: "участника" }[plural.select(n)] ?? "участников");

let state;
let examples;
let selected;
let timer;

function notify(message) {
  clearTimeout(timer);
  $("feedback").textContent = message;
  timer = setTimeout(() => ($("feedback").textContent = ""), 2600);
}

function pane(id) {
  $("workspace").dataset.pane = id;
  for (const key of ["tasks", "lines"]) {
    $("to-" + key).setAttribute("aria-pressed", String(key === id));
  }
}

function select(task, destination) {
  selected = task;
  document.querySelectorAll(".on").forEach((node) => node.classList.remove("on"));
  const card = document.querySelector('[data-task="' + state.tasks.indexOf(task) + '"]');
  const line = $("lines").children[task.line];
  card?.classList.add("on");
  line?.classList.add("on");
  if (!destination) return;
  if (destination === "lines" && !line) {
    notify("Цитата не найдена в разговоре");
    return;
  }
  pane(destination);
  const target = destination === "lines" ? line : card;
  target.querySelector("button")?.focus({ preventScroll: true });
  target.scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" });
}

function drawLines() {
  const speakers = [...new Set(state.lines.map((line) => line.speaker).filter(Boolean))];
  const meta = [fact("calendar", showDate(state.date))];
  if (speakers.length) meta.push(fact("user", people(speakers.length)));
  if (state.example) meta.push(fact("demo", "Пример"));
  $("meta").replaceChildren(...meta);
  const byLine = new Map();
  for (const task of state.tasks) {
    if (!byLine.has(task.line)) byLine.set(task.line, []);
    byLine.get(task.line).push(task);
  }
  $("lines").replaceChildren(
    ...state.lines.map(({ speaker, text }, i) => {
      const linked = byLine.get(i);
      const avatar = el(
        "span",
        { className: "avatar a" + (speakers.indexOf(speaker) % 4) },
        speaker?.[0] ?? "·",
      );
      avatar.setAttribute("aria-hidden", "true");
      const speech = el(
        "div",
        { className: "speech" },
        el("span", { className: "who" }, speaker || "Без имени"),
      );
      if (linked) {
        const phrase = el(
          "button",
          { className: "line", type: "button", title: "Показать поручение" },
          el("span", { className: "linked" }, text),
        );
        phrase.onclick = () => select(linked[(linked.indexOf(selected) + 1) % linked.length], "tasks");
        speech.append(phrase);
      } else speech.append(text);
      return el("li", {}, avatar, speech);
    }),
  );
}

function drawTask(task) {
  const card = el("article", { className: "task" });
  card.dataset.task = state.tasks.indexOf(task);
  const name =
    task.line === null
      ? el("div", { className: "name" }, task.title)
      : el(
          "button",
          { className: "name", type: "button", title: "Показать реплику" },
          task.title,
          icon("quote"),
        );
  if (task.line !== null) name.onclick = () => select(task, "lines");
  card.append(name);
  if (!task.reasons.length) {
    card.append(
      el(
        "div",
        { className: "facts" },
        fact("user", task.owner),
        fact("calendar", showDate(task.due_date)),
      ),
    );
    return card;
  }
  card.append(el("p", { className: "why" }, task.reasons.join(". ")));
  if (task.line === null)
    card.append(el("p", { className: "quote" }, "Цитата модели — «" + task.quote + "»"));

  const owner = el("input", {
    type: "text",
    required: true,
    autocomplete: "off",
    value: task.owner ?? "",
    placeholder: "Имя",
    pattern: ".*\\S.*",
  });
  const due = el("input", { type: "date", required: true, value: task.due_date ?? "" });
  owner.oninput = () => (task.owner = owner.value);
  due.oninput = () => (task.due_date = due.value);
  const drop = el("button", { className: "quiet", type: "button" }, "Убрать");
  drop.onclick = () => {
    state.tasks.splice(state.tasks.indexOf(task), 1);
    draw();
    notify("Поручение убрано");
  };
  const form = el(
    "form",
    { className: "fix" },
    el("label", {}, "Ответственный", owner),
    el("label", {}, "Срок", due),
    el("div", {}, el("button", { className: "primary", type: "submit" }, "Подтвердить"), drop),
  );
  form.onsubmit = (event) => {
    event.preventDefault();
    if (!owner.value.trim()) return;
    Object.assign(task, { owner: owner.value.trim(), due_date: due.value, reasons: [] });
    draw();
    notify("Перенесено в готовые");
  };
  card.append(form);
  return card;
}

function draw() {
  drawLines();
  $("heading").textContent = state.title;
  $("nlines").textContent = state.lines.length;
  $("ntasks").textContent = state.tasks.length;
  const ready = state.tasks.filter((t) => !t.reasons.length);
  const review = state.tasks.filter((t) => t.reasons.length);
  for (const [id, label, group] of [
    ["review", "На проверке", review],
    ["ready", "Готово", ready],
  ]) {
    $(id).replaceChildren();
    if (group.length) {
      $(id).append(
        el("h3", {}, icon(id), label, el("small", {}, String(group.length))),
        ...group.map(drawTask),
      );
    }
  }
  $("empty").hidden = state.tasks.length > 0;
  $("copy").hidden = !ready.length;
  $("copy").replaceChildren(icon("copy"), "Скопировать");
  $("copy").title = "Скопировать готовые поручения (" + ready.length + ")";
  if (selected && state.tasks.includes(selected)) select(selected);
}

function showForm(open) {
  $("status").textContent = "";
  $("form").hidden = !open;
  $("workspace").hidden = open;
  $("edit")?.replaceChildren(icon(open ? "back" : "plus"), open ? "Назад" : "Свой текст");
  $("heading").textContent = open ? "Новая встреча" : state.title;
  $("meta").hidden = open;
  $("example").hidden = open;
  document.querySelector(".pick svg").style.display = open ? "none" : "";
}

function load(data) {
  clearTimeout(timer);
  $("feedback").textContent = "";
  state = structuredClone(data);
  selected = undefined;
  pane("tasks");
  showForm(false);
  draw();
  $("lines").scrollTop = 0;
  document.querySelector(".results").scrollTop = 0;
}

$("to-lines").onclick = () => pane("lines");
$("to-tasks").onclick = () => pane("tasks");
$("edit").onclick = () => {
  const open = $("form").hidden;
  showForm(open);
  if (open) $("text").focus();
};

$("form").onsubmit = async (event) => {
  event.preventDefault();
  const transcript = $("text").value;
  const date = $("date").value;
  if (transcript.trim().length < 20) {
    $("status").textContent = "Введите хотя бы 20 символов текста встречи.";
    return;
  }
  $("status").textContent = "";
  const controls = ["run", "edit", "text", "date"];
  controls.forEach((key) => ($(key).disabled = true));
  $("run").textContent = "Идёт разбор…";
  try {
    const response = await fetch("api/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcript, meeting_date: date }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(data?.tasks) || !Array.isArray(data?.lines)) {
      throw new Error(
        typeof data?.detail === "string" ? data.detail : "Проверьте настройки сервера и модели",
      );
    }
    $("example").value = "";
    load({ ...data, date, title: "Моя встреча" });
  } catch (error) {
    $("status").textContent =
      "Не удалось разобрать встречу. " + error.message + ". Текст остался в форме.";
  } finally {
    controls.forEach((key) => ($(key).disabled = false));
    $("run").textContent = "Найти поручения";
  }
};

$("copy").onclick = async () => {
  const text = state.tasks
    .filter((t) => !t.reasons.length)
    .map((t) => t.owner + ": " + t.title + ", до " + showDate(t.due_date))
    .join("\n");
  try {
    await navigator.clipboard.writeText(text);
    notify("Готовые поручения скопированы");
  } catch {
    const area = $("manual").querySelector("textarea");
    area.value = text;
    $("manual").showModal();
    area.select();
  }
};

// На GitHub Pages сервера с моделью нет, поэтому там только готовые примеры
if (location.hostname.endsWith("github.io")) {
  $("edit").remove();
  $("demo").hidden = false;
}

const now = new Date();
$("date").value = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
try {
  const response = await fetch("examples.json");
  if (!response.ok) throw new Error();
  examples = await response.json();
  $("example").append(
    new Option("Выбрать пример", ""),
    ...examples.map((item, index) => new Option(item.title, index)),
  );
  $("example").options[0].disabled = true;
  $("example").onchange = () => load({ ...examples[$("example").value], example: true });
  $("example").value = "0";
  load({ ...examples[0], example: true });
} catch {
  $("status").textContent = "Не удалось открыть примеры. Обновите страницу.";
  $("heading").textContent = "Примеры недоступны";
  $("workspace").hidden = $("example").hidden = true;
  $("edit")?.remove();
}
