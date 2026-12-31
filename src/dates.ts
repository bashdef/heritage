// Civil dates have no time zone. Only the UI uses day-first notation.
export function displayDate(value = "") {
  return value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3.$2.$1");
}

export function displayField(key: string, value = "") {
  return ["birth", "death", "date"].includes(key) ? displayDate(value) : value;
}

// Four digits can be a year. Format longer digit sequences as day, month, year.
export function formatDateInput(value: string) {
  return value.replace(/^(\d{2})\.?(\d{2})\.?(\d{1,4})$/, "$1.$2.$3");
}

export function parseDate(input: string) {
  const value = formatDateInput(input.trim());
  if (!value || (/^\d{4}$/.test(value) && value !== "0000")) return value;
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  if (match) {
    const [, day, month, year] = match;
    const iso = [year, month.padStart(2, "0"), day.padStart(2, "0")].join("-");
    const date = new Date(iso + "T00:00:00Z");
    if (
      year !== "0000" &&
      Number.isFinite(+date) &&
      date.toISOString().startsWith(iso)
    )
      return iso;
  }
  throw Error("Укажите существующую дату в формате ДД.ММ.ГГГГ или только год.");
}
