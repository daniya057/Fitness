import { localDay, zoneOf } from "../../lib/day";
import { sumLog } from "../calories/foods";
import { readLoad } from "../workouts/loads";

export const MONTHS_SHORT = [
  "янв",
  "фев",
  "мар",
  "апр",
  "мая",
  "июн",
  "июл",
  "авг",
  "сен",
  "окт",
  "ноя",
  "дек",
];

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function todayOf(user, now = new Date()) {
  return localDay(zoneOf(user), now);
}

export function shiftDay(iso, delta) {
  const day = new Date(`${String(iso || "").slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(day.getTime())) {
    return String(iso || "");
  }
  day.setUTCDate(day.getUTCDate() + delta);
  return day.toISOString().slice(0, 10);
}

export function weekdayMon0Of(iso) {
  const day = new Date(`${String(iso || "").slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(day.getTime())) {
    return 0;
  }
  return (day.getUTCDay() + 6) % 7;
}

export function formatShortDate(iso) {
  const [year, month, day] = String(iso || "").split("-").map(Number);
  if (!year || !month || !day) {
    return "";
  }
  return `${day} ${MONTHS_SHORT[month - 1] || ""}`.trim();
}

export function formatDayLabel(iso, today) {
  if (!iso) {
    return "";
  }
  if (iso === today) {
    return "сегодня";
  }
  if (iso === shiftDay(today, -1)) {
    return "вчера";
  }
  return formatShortDate(iso);
}

export function bmiOf(kg, heightCm) {
  const weight = Number(kg);
  const height = Number(heightCm);
  if (!Number.isFinite(weight) || !Number.isFinite(height) || weight <= 0 || height <= 0) {
    return null;
  }
  const meters = height / 100;
  return Math.round((weight / (meters * meters)) * 10) / 10;
}

export function weightSeries(user) {
  const map = new Map();
  for (const item of Array.isArray(user?.weightLog) ? user.weightLog : []) {
    const date = String(item?.date || "").slice(0, 10);
    const kg = Number(item?.kg);
    if (DAY_RE.test(date) && Number.isFinite(kg) && kg >= 40 && kg <= 160) {
      map.set(date, Math.round(kg * 10) / 10);
    }
  }
  const current = Number(user?.weight?.current);
  const today = todayOf(user);
  if (Number.isFinite(current) && current >= 40 && current <= 160 && !map.has(today)) {
    map.set(today, Math.round(current * 10) / 10);
  }
  return [...map.entries()]
    .map(([date, kg]) => ({ date, kg }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function weightSummary(user) {
  const series = weightSeries(user);
  const first = series[0] || null;
  const last = series[series.length - 1] || null;
  const goal = Number(user?.weight?.goal);
  return {
    series,
    first,
    last,
    goal: Number.isFinite(goal) ? goal : null,
    change: first && last ? Math.round((last.kg - first.kg) * 10) / 10 : 0,
    bmi: bmiOf(last?.kg || user?.weight?.current, user?.heightCm),
    goalBmi: bmiOf(goal, user?.heightCm),
  };
}

export function workoutStats(user) {
  const today = todayOf(user);
  const dates = new Set(
    (Array.isArray(user?.activityDates) ? user.activityDates : []).filter((day) => DAY_RE.test(day))
  );
  const weekStart = shiftDay(today, -weekdayMon0Of(today));
  const week = [...dates].filter((day) => day >= weekStart && day <= today).length;
  const last30Start = shiftDay(today, -29);
  const last30 = [...dates].filter((day) => day >= last30Start && day <= today).length;
  const log = (Array.isArray(user?.workoutLog) ? user.workoutLog : []).filter((item) => item && DAY_RE.test(String(item.date || "")));
  return {
    today,
    streak: Number(user?.streak) || 0,
    bestStreak: Math.max(Number(user?.bestStreak) || 0, Number(user?.streak) || 0),
    total: Math.max(Number(user?.activityCount) || 0, dates.size),
    activeDays: dates.size,
    week,
    last30,
    dates,
    sessions: log.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))),
  };
}

export function heatmapWeeks(user, count = 8) {
  const today = todayOf(user);
  const stats = workoutStats(user);
  const monday = shiftDay(today, -weekdayMon0Of(today));
  const weeks = [];
  for (let w = count - 1; w >= 0; w -= 1) {
    const start = shiftDay(monday, -7 * w);
    const days = [];
    for (let row = 0; row < 7; row += 1) {
      const date = shiftDay(start, row);
      days.push({
        date,
        active: stats.dates.has(date),
        today: date === today,
        future: date > today,
      });
    }
    weeks.push({ start, days });
  }
  return weeks;
}

export function personalRecords(user) {
  const list = [];
  const loads = user?.gymLoads && typeof user.gymLoads === "object" ? user.gymLoads : {};
  for (const [title, raw] of Object.entries(loads)) {
    if (!title) {
      continue;
    }
    const value = readLoad(loads, title);
    const points = (Array.isArray(raw?.log) ? raw.log : [])
      .map((item) => ({ date: String(item?.date || "").slice(0, 10), kg: Number(item?.kg) }))
      .filter((item) => DAY_RE.test(item.date) && Number.isFinite(item.kg) && item.kg > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    const bestKg = Math.max(Number(value.kg) || 0, ...points.map((item) => item.kg));
    if (!(bestKg > 0)) {
      continue;
    }
    const first = points[0] || null;
    const last = points[points.length - 1] || null;
    list.push({
      title,
      kg: Number(value.kg) || bestKg,
      bestKg: Math.round(bestKg * 10) / 10,
      firstKg: first ? first.kg : null,
      lastDate: last ? last.date : null,
      gain: first ? Math.round((bestKg - first.kg) * 10) / 10 : 0,
      points: points.length,
    });
  }
  return list.sort((a, b) => b.bestKg - a.bestKg || a.title.localeCompare(b.title));
}

export function nutritionSummary(user, days = 7) {
  const today = todayOf(user);
  const map = new Map();
  for (const item of Array.isArray(user?.nutritionDays) ? user.nutritionDays : []) {
    const date = String(item?.date || "").slice(0, 10);
    if (!DAY_RE.test(date)) {
      continue;
    }
    map.set(date, {
      date,
      kcal: Math.round(Number(item.kcal) || 0),
      protein: Math.round(Number(item.protein) || 0),
      fat: Math.round(Number(item.fat) || 0),
      carbs: Math.round(Number(item.carbs) || 0),
      meals: Math.round(Number(item.meals) || 0),
    });
  }
  const todayItems = user?.fuelLog?.date === today && Array.isArray(user.fuelLog.items) ? user.fuelLog.items : [];
  if (todayItems.length) {
    const totals = sumLog(todayItems);
    map.set(today, {
      date: today,
      kcal: totals.kcal,
      protein: Math.round(totals.protein),
      fat: Math.round(totals.fat),
      carbs: Math.round(totals.carbs),
      meals: todayItems.length,
    });
  }
  const list = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = shiftDay(today, -i);
    list.push({ date, ...(map.get(date) || { kcal: 0, protein: 0, fat: 0, carbs: 0, meals: 0 }), filled: map.has(date) });
  }
  const filled = list.filter((item) => item.filled);
  const avg = filled.length
    ? {
        kcal: Math.round(filled.reduce((sum, item) => sum + item.kcal, 0) / filled.length),
        protein: Math.round(filled.reduce((sum, item) => sum + item.protein, 0) / filled.length),
        fat: Math.round(filled.reduce((sum, item) => sum + item.fat, 0) / filled.length),
        carbs: Math.round(filled.reduce((sum, item) => sum + item.carbs, 0) / filled.length),
      }
    : { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  return { today, days: list, filled: filled.length, avg };
}
