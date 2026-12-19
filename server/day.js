const DEFAULT_TZ = "Europe/Moscow";

function localDay(timeZone, now) {
  const tz = timeZone || DEFAULT_TZ;
  const date = now || new Date();
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function todayOf(record, now) {
  return localDay(record?.timeZone || DEFAULT_TZ, now);
}

function addDaysIso(iso, days) {
  const day = new Date(`${iso}T12:00:00.000Z`);
  if (Number.isNaN(day.getTime())) {
    return iso;
  }
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** Понедельник недели для календарной даты YYYY-MM-DD (локальный день человека). */
function weekStartOf(iso) {
  const day = new Date(`${String(iso || "").slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(day.getTime())) {
    return localDay(DEFAULT_TZ);
  }
  const weekday = day.getUTCDay();
  const back = weekday === 0 ? 6 : weekday - 1;
  day.setUTCDate(day.getUTCDate() - back);
  return day.toISOString().slice(0, 10);
}

/** Локальные часы и минуты человека — для напоминаний. */
function localClock(timeZone, now) {
  const tz = timeZone || DEFAULT_TZ;
  const date = now || new Date();
  try {
    const parts = {};
    for (const item of new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date)) {
      if (item.type === "hour" || item.type === "minute") {
        parts[item.type] = Number(item.value);
      }
    }
    return { hour: parts.hour || 0, minute: parts.minute || 0 };
  } catch {
    return { hour: date.getHours(), minute: date.getMinutes() };
  }
}

function applyTimeZone(record, value) {
  const raw = String(value || "").trim();
  if (!raw || raw.length > 64 || !/^[A-Za-z0-9_+\-\/]+$/.test(raw)) {
    return false;
  }
  if (record.timeZone === raw) {
    return false;
  }
  record.timeZone = raw;
  return true;
}

module.exports = {
  DEFAULT_TZ,
  localDay,
  localClock,
  todayOf,
  weekStartOf,
  addDaysIso,
  applyTimeZone,
};
