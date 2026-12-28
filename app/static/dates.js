// Даты пишем и читаем по-русски: поле type="date" зависит от языка браузера

const MONTHS = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

const iso = (year, month, day) =>
  [String(year).padStart(4, "0"), String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");

export function today() {
  const now = new Date();
  return iso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** 2027-01-22 → «22 января». Год добавляем, когда он не совпадает с годом встречи. */
export function showDate(value, meeting) {
  const [year, month, day] = value.split("-").map(Number);
  const text = day + " " + MONTHS[month - 1];
  return meeting && Number(meeting.slice(0, 4)) === year ? text : text + " " + year;
}

/** «25 января», «25.01», «25 января 2027» → 2027-01-25. Непонятное и невозможное → null. */
export function parseDate(text, meeting) {
  const match = text
    .trim()
    .toLowerCase()
    .match(/^(?:до |к )?(\d{1,2})(?:\s+([а-яё]{3,8})|\.(\d{1,2}))(?:[\s.]+(\d{4}))?(?:\s*г\.?)?$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = match[2]
    ? MONTHS.findIndex((name) => name === match[2] || name.slice(0, 3) === match[2]) + 1
    : Number(match[3]);
  if (month < 1 || month > 12) return null;
  let year = Number(match[4] ?? meeting.slice(0, 4));
  // Без года берём ближайший такой день после встречи
  if (!match[4] && iso(year, month, day) < meeting) year++;
  const exact = new Date(Date.UTC(year, month - 1, day));
  return exact.getUTCMonth() === month - 1 && exact.getUTCDate() === day ? iso(year, month, day) : null;
}
