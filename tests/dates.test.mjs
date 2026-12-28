import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDate, showDate } from "../app/static/dates.js";

const MEETING = "2027-01-18";

test("дата читается в привычных записях", () => {
  for (const text of ["25 января", "25 янв", "до 25 января", " 25.01 ", "25.01.2027", "25 января 2027 г."]) {
    assert.equal(parseDate(text, MEETING), "2027-01-25", text);
  }
});

test("без года берётся ближайший день после встречи", () => {
  assert.equal(parseDate("18 января", MEETING), "2027-01-18");
  assert.equal(parseDate("17 января", MEETING), "2028-01-17");
  assert.equal(parseDate("2 января", "2026-12-28"), "2027-01-02");
});

test("невозможные и непонятные даты не проходят", () => {
  for (const text of ["", "завтра", "31 февраля", "0 мая", "25.13", "25 январемарта", "2027-01-25"]) {
    assert.equal(parseDate(text, MEETING), null, text);
  }
});

test("год виден, только если отличается от года встречи", () => {
  assert.equal(showDate("2027-01-22", MEETING), "22 января");
  assert.equal(showDate("2028-01-17", MEETING), "17 января 2028");
  assert.equal(showDate("2027-01-22"), "22 января 2027");
});

test("показанную дату можно прочитать обратно", () => {
  for (const day of ["2027-05-09", "2027-08-31", "2028-02-29"]) {
    assert.equal(parseDate(showDate(day, MEETING), MEETING), day);
  }
});
