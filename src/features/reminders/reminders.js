import { Platform } from "react-native";
import { localDay, localHour, weekdayMon0, zoneOf } from "../../lib/day";
import { adaptation, todayPlanItem } from "../checkins/recommend";
import { warmupSessions } from "../workouts/catalog";

export const REMINDER_TIME_OPTIONS = ["08:00", "12:00", "18:00", "19:00", "21:00"];
export const REMINDER_TONES = [
  { id: "soft", title: "Мягко" },
  { id: "firm", title: "Настойчиво" },
];

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function reminderSettings(user) {
  const raw = user?.reminders && typeof user.reminders === "object" ? user.reminders : {};
  const days = Array.isArray(raw.days) && raw.days.length ? raw.days : [0, 2, 4];
  return {
    enabled: raw.enabled !== false,
    time: TIME_RE.test(String(raw.time || "")) ? raw.time : "19:00",
    tone: raw.tone === "firm" ? "firm" : "soft",
    smart: raw.smart !== false,
    email: raw.email === true,
    days: [...new Set(days.map((item) => Number(item)).filter((item) => Number.isInteger(item) && item >= 0 && item <= 6))].sort(
      (a, b) => a - b
    ),
  };
}

export function reminderSupport() {
  return Platform.OS === "web" && typeof Notification !== "undefined";
}

export function notificationPermission() {
  if (!reminderSupport()) {
    return "unsupported";
  }
  try {
    return Notification.permission;
  } catch {
    return "unsupported";
  }
}

export async function askNotificationPermission() {
  if (!reminderSupport()) {
    return "unsupported";
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return "denied";
  }
}

export function showBrowserReminder(reminder) {
  if (!reminder || notificationPermission() !== "granted") {
    return false;
  }
  try {
    const note = new Notification(reminder.title, {
      body: reminder.text,
      tag: reminder.key,
      silent: false,
    });
    note.onclick = () => {
      try {
        globalThis.focus?.();
        note.close();
      } catch {
        // окно могло закрыться
      }
    };
    return true;
  } catch {
    return false;
  }
}

function warmupForHour(hour) {
  const list = warmupSessions();
  if (hour >= 16) {
    return list.find((item) => item.id === "warmup-evening") || list[1] || list[0] || null;
  }
  return list.find((item) => item.id === "warmup-morning") || list[0] || null;
}

function textOf(tone, soft, firm) {
  return tone === "firm" ? firm : soft;
}

/**
 * Одно умное напоминание на сейчас. Без пуш-сервиса: карточка в приложении
 * и браузерное Notification, если человек сам разрешил.
 */
export function reminderFor(user, now = new Date()) {
  if (!user) {
    return null;
  }
  const settings = reminderSettings(user);
  if (!settings.enabled) {
    return null;
  }
  const zone = zoneOf(user);
  const today = localDay(zone, now);
  const hour = localHour(zone, now);
  const minute = Number(new Intl.DateTimeFormat("en-GB", { timeZone: zone, minute: "2-digit" }).format(now)) || 0;
  const [reminderHour, reminderMinute] = settings.time.split(":").map(Number);
  const afterTime = hour * 60 + minute >= reminderHour * 60 + reminderMinute;
  if (!settings.days.includes(weekdayMon0(zone, now))) {
    return null;
  }
  const plan = todayPlanItem(user);
  const done = new Set(Array.isArray(user.todaySessions) ? user.todaySessions : []);
  const adapt = adaptation(user);
  const streak = Number(user.streak) || 0;
  const warmup = warmupForHour(hour);
  const plannedSession = plan?.session && !plan.rest ? plan.session : null;
  const workoutDone = plannedSession ? done.has(plannedSession.id) : false;

  if (user.lastActivityDate === today) {
    return null;
  }

  if (settings.smart && adapt.gap >= 3 && user.lastActivityDate !== today) {
    return {
      key: `return-${today}`,
      kind: "return",
      title: "Возвращаемся без рывка",
      text: textOf(
        settings.tone,
        "Пауза была, это нормально. Начнём с короткой разминки — серия начнётся заново, но без вины.",
        "Пропусков накопилось на паузу. Сегодня хватит минуты движения, чтобы вернуться в ритм."
      ),
      cta: "Размяться",
      session: warmup,
    };
  }

  if (settings.smart && streak > 0 && user.lastActivityDate !== today && afterTime) {
    return {
      key: `streak-${today}`,
      kind: "streak",
      title: `Серия ${streak} ${streak === 1 ? "день" : streak < 5 ? "дня" : "дней"} под угрозой`,
      text: textOf(
        settings.tone,
        "День ещё не закрыт. Любое движение на минуту — и серия продолжится.",
        "Серия может оборваться сегодня. Открой короткую разминку — этого хватит."
      ),
      cta: plannedSession ? "Начать" : "Размяться",
      session: plannedSession || warmup,
    };
  }

  if (plannedSession && !workoutDone && user.lastActivityDate !== today && hour >= Math.max(8, reminderHour - 2) && hour < 23) {
    return {
      key: `workout-${today}`,
      kind: "workout",
      title: "Сегодня по плану тренировка",
      text: textOf(
        settings.tone,
        `${plannedSession.title}. Если силы не те, подойдёт и разминка — серия засчитается.`,
        `${plannedSession.title}. Слот уже стоит в плане — начни с разминки, дальше пойдёт легче.`
      ),
      cta: "Начать",
      session: plannedSession,
    };
  }

  if (settings.smart && adapt.mode === "catchup" && user.lastActivityDate !== today && afterTime) {
    return {
      key: `missed-${today}`,
      kind: "missed",
      title: "Пара дней выпала",
      text: textOf(
        settings.tone,
        "Не догоняем прошлое. Сегодня — короткая сессия, чтобы вернуться в ритм.",
        "Пропуски были. Один короткий подход сегодня важнее, чем закрыть всю неделю."
      ),
      cta: "Размяться",
      session: warmup,
    };
  }

  if (settings.smart && plan?.rest && user.lastActivityDate !== today && hour >= 18 && hour < 23) {
    return {
      key: `rest-${today}`,
      kind: "rest",
      title: "Сегодня отдых",
      text: textOf(
        settings.tone,
        "По плану отдых. Минутная разминка тоже считается движением.",
        "Отдых не отменяет минуту движения. Закрой день мягко."
      ),
      cta: "Размяться",
      session: warmup,
    };
  }

  return null;
}

export function reminderStorageKey(prefix, user, now = new Date()) {
  return `fitness.reminder.${prefix}.${user?.id || "me"}.${localDay(zoneOf(user), now)}`;
}

export function readReminderFlag(prefix, user, now = new Date()) {
  try {
    return globalThis.localStorage?.getItem(reminderStorageKey(prefix, user, now)) || "";
  } catch {
    return "";
  }
}

export function writeReminderFlag(prefix, user, value, now = new Date()) {
  try {
    const key = reminderStorageKey(prefix, user, now);
    if (value) {
      globalThis.localStorage?.setItem(key, String(value));
    } else {
      globalThis.localStorage?.removeItem(key);
    }
  } catch {
    // приватный режим — просто не запомним
  }
}
