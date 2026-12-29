import { enhanceChoice } from "./choice.js";
import { tasksToCsv } from "./csv.js";
import { parseDate, showDate, today } from "./dates.js";
import { $, el, hideNotice, notify } from "./dom.js";
import { draw, readyTasks, showMeeting } from "./sheet.js";
import { resetSummary } from "./summary.js";

// На GitHub Pages сервера с моделью нет, поэтому там только готовые примеры
const demo = location.hostname.endsWith("github.io");

let current;
let examplePicker;

function open(data) {
  current = data;
  hideNotice();
  showMeeting(data);
  resetSummary(data);
  showForm(false);
}

function showForm(on) {
  $("form").hidden = !on;
  $("sheet").hidden = $("tools").hidden = on;
  $("form-error").textContent = "";
  if (on) {
    $("heading").textContent = "Новая встреча";
    $("lead").textContent = "Вставьте расшифровку, и здесь появится список поручений.";
  }
}

$("own").hidden = demo;
$("demo").hidden = !demo;
$("own").onclick = () => {
  hideNotice();
  showForm(true);
  $("text").focus();
};
$("back").onclick = () => {
  showForm(false);
  draw();
  $("own").focus();
};

$("form").noValidate = true;
$("form").onsubmit = async (event) => {
  event.preventDefault();
  const transcript = $("text").value;
  const date = parseDate($("date").value, today());
  const fail = (message, field) => {
    $("form-error").textContent = message;
    field?.setAttribute("aria-invalid", "true");
    field?.focus();
  };
  $("text").removeAttribute("aria-invalid");
  $("date").removeAttribute("aria-invalid");
  $("form-error").textContent = "";
  if (transcript.trim().length < 20) return fail("Текст слишком короткий, нужно хотя бы 20 символов.", $("text"));
  if (!date) return fail("Напишите дату встречи, например 25 января 2027.", $("date"));

  const controls = ["run", "back", "text", "date"].map($);
  controls.forEach((control) => (control.disabled = true));
  $("run").textContent = "Ищем поручения…";
  let failure;
  try {
    const response = await fetch("api/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcript, meeting_date: date }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(data?.tasks) || !Array.isArray(data?.lines)) {
      throw new Error(typeof data?.detail === "string" ? data.detail : "Проверьте настройки сервера и модели");
    }
    $("example").value = "";
    examplePicker.sync();
    open({ ...data, date, title: "Моя встреча", transcript });
    $("heading").focus();
  } catch (error) {
    const reason = error instanceof TypeError ? "Сервер не отвечает" : error.message;
    failure = "Не удалось разобрать встречу. " + reason + ". Текст остался в форме.";
  } finally {
    controls.forEach((control) => (control.disabled = false));
    $("run").textContent = "Найти поручения";
  }
  if (failure) fail(failure);
};

$("copy").onclick = async () => {
  const text = readyTasks()
    .map((task) => `${task.owner}: ${task.title}, до ${showDate(task.due_date, current.date)}`)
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

$("download").onclick = () => {
  const file = new Blob([tasksToCsv(current, readyTasks())], { type: "text/csv;charset=utf-8" });
  const link = el("a", { href: URL.createObjectURL(file), download: `Поручения ${current.date}.csv` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  notify("Готовые поручения сохранены в CSV");
};

$("date").value = showDate(today());
try {
  const load = async (name) => {
    const response = await fetch(name);
    if (!response.ok) throw new Error();
    return response.json();
  };
  const [meetings, { model, date, meetings: answers }] = await Promise.all([
    load("examples.json"),
    load("summaries.json"),
  ]);
  const examples = meetings.map((item) => ({ ...item, recorded: { model, date, parts: answers[item.title] } }));
  const placeholder = new Option("Выберите пример", "");
  placeholder.disabled = true;
  $("example").append(placeholder, ...examples.map((item, index) => new Option(item.title, index)));
  $("example").onchange = () => open(examples[$("example").value]);
  $("example").value = "0";
  examplePicker = enhanceChoice($("example"), "Встреча");
  open(examples[0]);
} catch {
  $("heading").textContent = "Встречи не открылись";
  $("lead").textContent = "Не удалось загрузить примеры. Обновите страницу.";
}
