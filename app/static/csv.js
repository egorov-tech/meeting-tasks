// Таблица для Excel и таск-трекеров. Excel с русскими настройками ждёт точку с запятой и метку UTF-8
const BOM = "\uFEFF";
const SEPARATOR = ";";
const HEADER = ["Поручение", "Исполнитель", "Срок", "Встреча", "Дата встречи", "Цитата"];

/** Расшифровка приходит извне: без апострофа Excel выполнил бы «=…» из реплики как формулу. */
function cell(value) {
  const text = /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function tasksToCsv(meeting, tasks) {
  const rows = tasks.map((task) => [
    task.title,
    task.owner,
    task.due_date,
    meeting.title,
    meeting.date,
    task.quote,
  ]);
  return BOM + [HEADER, ...rows].map((row) => row.map(cell).join(SEPARATOR) + "\r\n").join("");
}
