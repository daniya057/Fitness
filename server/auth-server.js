const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { LINKS, loadEnv } = require("./env");
const { lookupBarcode, searchNutrition } = require("./nutrition");
const { noteProgramProgress, openProgramLevel } = require("./program-level");
const { publicAvatar, setAvatarPhoto, wearAvatar } = require("./avatar");
const {
  acceptRequest,
  declineRequest,
  ensureFriends,
  ensureNudges,
  forgetPerson,
  markNudgesSeen,
  normalizeAsymmetric,
  nudgeFriend,
  packSocial,
  publicCard,
  removeFriend,
  requestFriend,
  searchPeople,
  unreadNudges,
} = require("./friends");
const { mailConfigured, sendCodeEmail, sendTextEmail } = require("./mail");
const { recognizeFoodPhoto } = require("./food-vision");
const { readShareOrigin } = require("./share-url");
const { settleStreak, shieldNoticeOpen, utcDay } = require("./streak");
const { addDaysIso, applyTimeZone, DEFAULT_TZ, localClock, todayOf, weekStartOf } = require("./day");
const { USERS_DIR } = require("./storage");

loadEnv();

const {
  adminUserView,
  applyAdminUserPatch,
  buildStats,
  clientIp,
  createSession,
  findSession,
  loadCatalog,
  revokeSession,
  saveCatalog,
  removeUserFile,
  tooManyLogins,
  verifyAdminLogin,
} = require("./admin-lib");

const RESET_MS = 15 * 60 * 1000;
const PORT = Number(process.env.AUTH_PORT) || Number(process.env.PORT) || LINKS.apiPort;
const ACHIEVEMENTS_PATH = path.join(__dirname, "..", "data", "content", "achievements.json");
const WORKOUTS_PATH = path.join(__dirname, "..", "data", "content", "workouts.json");

function send(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(json),
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
  });
  res.end(json);
}

function readBody(req, maxBytes = 0) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const fail = (error) => {
      if (settled) {
        return;
      }
      settled = true;
      reject(error);
    };
    req.on("data", (chunk) => {
      if (settled) {
        return;
      }
      size += chunk.length;
      if (maxBytes && size > maxBytes) {
        fail(Object.assign(new Error("too_large"), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) {
        return;
      }
      settled = true;
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("bad_json"));
      }
    });
    req.on("error", fail);
  });
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function checkPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) {
    return false;
  }
  const next = crypto.scryptSync(password, salt, 64).toString("hex");
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(next, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function userPath(id) {
  if (!/^[a-f0-9]{16}$/.test(id)) {
    return null;
  }
  return path.join(USERS_DIR, `${id}.json`);
}

const ALLOWED_GOALS = ["strength", "run", "nutrition", "walk", "stretch", "bike"];
const ALLOWED_SEX = ["male", "female"];
const ALLOWED_EXPERIENCE = ["none", "m1_3", "m3_6", "m6_12", "y1"];
const ALLOWED_PLACE = ["home", "homeGear", "gym", "anywhere"];
const ALLOWED_TIME = ["30", "60", "90", "120"];
const ALLOWED_PAIN = ["knees", "back", "lumbar", "shoulders", "wrists", "neck"];
const ALLOWED_DIET = ["all", "noMeat", "noFish", "noDairy", "noGluten", "noNuts"];
const ALLOWED_MEALS = ["2", "3", "4", "5", "varies"];
const ALLOWED_FOCUS = ["habit", "loss", "strength", "energy", "posture"];
const ALLOWED_ENERGY = ["low", "ok", "high"];
const ALLOWED_SLEEP = ["bad", "ok", "good"];
const ALLOWED_DAY_TIME = ["30", "60", "90", "120"];
const ALLOWED_FEEL = ["easy", "ok", "hard", "veryHard"];
const ALLOWED_WEEK_MOOD = ["great", "ok", "hard"];
const ALLOWED_BLOCKER = ["time", "tired", "forgot", "bored", "pain", "none"];
const ALLOWED_FAVORITE = ["strength", "cardio", "stretch", "short", "circuit"];
const ALLOWED_PACE = ["slower", "same", "harder"];
const ALLOWED_REMINDER_TONE = ["soft", "firm"];
const CHECKINS_MAX = 90;
const WEEKLY_MAX = 26;
const WEIGHT_LOG_MAX = 300;
const WORKOUT_LOG_MAX = 240;
const NUTRITION_DAYS_MAX = 90;
const GYM_LOG_MAX = 24;
const REMINDER_DEFAULT_TIME = "19:00";

function ageFromBirthDate(iso) {
  const birth = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(birth.getTime())) {
    return null;
  }
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const month = now.getMonth() - birth.getMonth();
  if (month < 0 || (month === 0 && now.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

const SLOT_WEEKDAYS = {
  1: [0],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 5],
  5: [0, 1, 2, 3, 4],
  6: [0, 1, 2, 3, 4, 5],
  7: [0, 1, 2, 3, 4, 5, 6],
};

function parseTrainDays(raw) {
  return [...new Set((Array.isArray(raw) ? raw : []).map((item) => Math.round(Number(item))))]
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    .sort((a, b) => a - b);
}

function defaultTrainDays(count) {
  const days = Math.max(1, Math.min(7, Math.round(Number(count) || 3)));
  return SLOT_WEEKDAYS[days] || SLOT_WEEKDAYS[3];
}

function applyTrainDays(record, raw, fallbackCount) {
  const parsed = parseTrainDays(raw);
  const next = parsed.length ? parsed : defaultTrainDays(fallbackCount || record.daysPerWeek || 3);
  record.trainDays = next;
  record.daysPerWeek = next.length;
  return next;
}

function applyQuizFields(record, body, { keepStart }) {
  const current = Number(body.weight);
  const goal = Number(body.goal);
  const heightCm = Math.round(Number(body.heightCm));
  const birthDate = String(body.birthDate || "");
  const age = ageFromBirthDate(birthDate);
  const pickedDays = parseTrainDays(body.trainDays);
  const daysPerWeek = pickedDays.length || Math.round(Number(body.daysPerWeek));
  const goals = Array.isArray(body.goals)
    ? [...new Set(body.goals.filter((item) => ALLOWED_GOALS.includes(item)))]
    : [];

  if (!Number.isFinite(current) || current < 40 || current > 160) {
    return "Вес — от 40 до 160 кг";
  }
  if (!Number.isFinite(goal) || goal < 40 || goal > 160) {
    return "Желаемый вес — от 40 до 160 кг";
  }
  if (!Number.isFinite(heightCm) || heightCm < 140 || heightCm > 210) {
    return "Рост — от 140 до 210 см";
  }
  if (!age || age < 10 || age > 100) {
    return "Укажи дату рождения в календаре";
  }
  if (goals.length < 1) {
    return "Выбери хотя бы одно направление";
  }
  if (!Number.isFinite(daysPerWeek) || daysPerWeek < 1 || daysPerWeek > 7) {
    return "Дни недели — от 1 до 7";
  }
  const experience = String(body.experience || "");
  if (!ALLOWED_EXPERIENCE.includes(experience)) {
    return "Выбери, как давно занимаешься";
  }

  const sex = String(body.sex || "").trim();
  if (ALLOWED_SEX.includes(sex)) {
    record.sex = sex;
  } else if (!keepStart || !ALLOWED_SEX.includes(record.sex)) {
    return "Укажи пол";
  }

  const start = keepStart && Number.isFinite(Number(record.weight?.start))
    ? Number(record.weight.start)
    : current;

  record.onboardingDone = true;
  record.heightCm = heightCm;
  record.birthDate = birthDate;
  record.age = age;
  record.goals = goals;
  applyTrainDays(record, pickedDays.length ? pickedDays : body.trainDays, daysPerWeek);
  record.experience = experience;
  record.weight = {
    start: clamp(start, 40, 160),
    current: clamp(current, 40, 160),
    goal: clamp(goal, 40, 160),
  };
  stampWeight(record, current);
  if (body.quiz) {
    applyQuizExtra(record, body);
  }
  return null;
}

function pickAllowed(list, value, fallback) {
  return list.includes(value) ? value : fallback;
}

function coerceTime(value, fallback) {
  const raw = String(value || "");
  if (ALLOWED_TIME.includes(raw)) {
    return raw;
  }
  if (raw === "3" || raw === "10" || raw === "20") {
    return "30";
  }
  return fallback;
}

function uniqueAllowed(list, values) {
  return [...new Set((Array.isArray(values) ? values : []).filter((item) => list.includes(item)))];
}

function sanitizeQuiz(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  let diet = uniqueAllowed(ALLOWED_DIET, source.diet);
  if (diet.includes("all") && diet.length > 1) {
    diet = diet.filter((item) => item !== "all");
  }
  if (!diet.length) {
    diet = ["all"];
  }
  const foodSkipRaw = Array.isArray(source.foodSkip) ? source.foodSkip : String(source.foodSkip || "").split(/[,;\n]+/);
  const foodSkipSeen = new Set();
  const foodSkip = [];
  for (const item of foodSkipRaw) {
    const label = String(item || "").replace(/\s+/g, " ").trim().slice(0, 32);
    const key = label.toLowerCase().replace(/ё/g, "е");
    if (!label || foodSkipSeen.has(key)) {
      continue;
    }
    foodSkipSeen.add(key);
    foodSkip.push(label);
    if (foodSkip.length >= 12) {
      break;
    }
  }
  return {
    place: pickAllowed(ALLOWED_PLACE, String(source.place || ""), "home"),
    timeBudget: coerceTime(source.timeBudget, "60"),
    restrictions: uniqueAllowed(ALLOWED_PAIN, source.restrictions),
    diet,
    meals: pickAllowed(ALLOWED_MEALS, String(source.meals || ""), "3"),
    focus: pickAllowed(ALLOWED_FOCUS, String(source.focus || ""), "habit"),
    foodSkip,
    foodSkipSet: source.foodSkipSet === false ? false : Boolean(source.foodSkipSet) || foodSkip.length > 0,
  };
}

function applyQuizExtra(record, body) {
  record.quiz = sanitizeQuiz(body.quiz || body);
  record.quizDone = true;
  return null;
}

function applyCheckin(record, body) {
  const raw = body.checkin;
  if (!raw || typeof raw !== "object") {
    return "Непонятный чек-ин";
  }
  const date = todayOf(record);
  const energy = pickAllowed(ALLOWED_ENERGY, String(raw.energy || ""), "");
  const sleep = pickAllowed(ALLOWED_SLEEP, String(raw.sleep || ""), "");
  const time = coerceTime(raw.time, coerceTime(record.quiz?.timeBudget, "60"));
  if (!energy || !sleep || !time) {
    return "Ответь: силы, сон и время";
  }
  let pain = uniqueAllowed(ALLOWED_PAIN, raw.pain);
  if (Array.isArray(raw.pain) && raw.pain.includes("none")) {
    pain = [];
  }
  const list = Array.isArray(record.checkins) ? record.checkins.filter((item) => item.date !== date) : [];
  const prev = (Array.isArray(record.checkins) ? record.checkins : []).find((item) => item.date === date);
  list.push({
    date,
    energy,
    sleep,
    pain,
    time,
    feel: prev && ALLOWED_FEEL.includes(prev.feel) ? prev.feel : null,
  });
  record.checkins = list.slice(-CHECKINS_MAX);
  return null;
}

function applyCheckinFeel(record, feel) {
  const next = String(feel || "");
  if (!ALLOWED_FEEL.includes(next)) {
    return "Как зашло — один из четырёх ответов";
  }
  const date = todayOf(record);
  const list = Array.isArray(record.checkins) ? [...record.checkins] : [];
  const index = list.findIndex((item) => item.date === date);
  if (index >= 0) {
    list[index] = { ...list[index], feel: next };
  } else {
    list.push({
      date,
      energy: "ok",
      sleep: "ok",
      pain: [],
      time: coerceTime(record.quiz?.timeBudget, "60"),
      feel: next,
    });
  }
  record.checkins = list.slice(-CHECKINS_MAX);
  return null;
}

function weekActivityCount(record) {
  ensureActivityDates(record);
  const start = weekStartOf(todayOf(record));
  const end = addDaysIso(start, 7);
  const dates = Array.isArray(record.activityDates) ? record.activityDates : [];
  return dates.filter((day) => day >= start && day < end).length;
}

function friendCountOf(record) {
  if (!Array.isArray(record?.friends)) {
    return 0;
  }
  return [...new Set(record.friends.filter((id) => typeof id === "string" && id))].length;
}

function socialPayload(record) {
  const list = listUsers();
  const migrated = normalizeAsymmetric(list);
  const byId = usersById(list);
  const self = byId.get(record.id) || record;
  const social = packSocial(self, list, byId);
  saveDirty([...migrated, ...social.dirty]);
  return {
    friends: social.friends,
    incoming: social.incoming,
    outgoing: social.outgoing,
    user: publicUser(self),
  };
}

function stampSessionFlags(record, session) {
  if (!session) {
    return;
  }
  if (session.custom) {
    record.customPlay = true;
  }
  if (session.group === "short") {
    record.shortDone = true;
  }
  if (!session.daily && !session.warmup && session.group !== "short" && session.group !== "meal" && !session.custom) {
    record.longDone = true;
  }
}

function backfillSessionFlags(record) {
  if (record.shortDone && record.longDone && record.customPlay) {
    return;
  }
  const done = Array.isArray(record.sessionsDone) ? record.sessionsDone : [];
  if (!done.length) {
    return;
  }
  if (done.some((id) => String(id).startsWith("short-"))) {
    record.shortDone = true;
  }
  if (done.some((id) => String(id).startsWith("custom-"))) {
    record.customPlay = true;
  }
  if (record.longDone) {
    return;
  }
  const catalog = loadWorkoutsFile();
  const sessions = Array.isArray(catalog.sessions) ? catalog.sessions : [];
  const known = new Set(done);
  for (const session of sessions) {
    if (!session || !known.has(session.id)) {
      continue;
    }
    if (session.daily || session.warmup || session.group === "short" || session.group === "meal") {
      continue;
    }
    record.longDone = true;
    break;
  }
}

function applyWeeklyReview(record, body) {
  const raw = body.weeklyReview;
  if (!raw || typeof raw !== "object") {
    return "Непонятный обзор недели";
  }
  const mood = pickAllowed(ALLOWED_WEEK_MOOD, String(raw.mood || ""), "");
  const favorite = pickAllowed(ALLOWED_FAVORITE, String(raw.favorite || ""), "");
  const pace = pickAllowed(ALLOWED_PACE, String(raw.pace || ""), "same");
  if (!mood || !favorite) {
    return "Настроение и любимый тип";
  }
  let blockers = uniqueAllowed(ALLOWED_BLOCKER, raw.blockers);
  if (blockers.includes("none")) {
    blockers = [];
  }
  const nextDays = Math.round(Number(raw.nextDays));
  if (!Number.isFinite(nextDays) || nextDays < 1 || nextDays > 7) {
    return "Дней на следующей неделе — от 1 до 7";
  }
  const start = weekStartOf(String(raw.weekStart || todayOf(record)));
  const weightKg = Number(raw.weightKg);
  const weight =
    !raw.skippedWeight && Number.isFinite(weightKg) && weightKg >= 40 && weightKg <= 160
      ? clamp(weightKg, 40, 160)
      : null;
  const list = Array.isArray(record.weeklyReviews) ? record.weeklyReviews.filter((item) => item.weekStart !== start) : [];
  list.push({
    weekStart: start,
    mood,
    blockers,
    favorite,
    nextDays,
    pace,
    weightKg: weight,
    skippedWeight: Boolean(raw.skippedWeight) || weight == null,
  });
  record.weeklyReviews = list.slice(-WEEKLY_MAX);
  if (Array.isArray(raw.trainDays) && parseTrainDays(raw.trainDays).length) {
    applyTrainDays(record, raw.trainDays, nextDays);
  } else {
    record.daysPerWeek = nextDays;
    if (!parseTrainDays(record.trainDays).length) {
      applyTrainDays(record, [], nextDays);
    }
  }
  if (weight != null && record.weight) {
    record.weight = { ...record.weight, current: weight };
    stampWeight(record, weight);
  }
  return null;
}

function emptyFuelLog(record) {
  return { date: todayOf(record), items: [] };
}

function countedFuelItems(items) {
  const times = (Array.isArray(items) ? items : [])
    .map((item) => Date.parse(item?.loggedAt))
    .filter((at) => Number.isFinite(at))
    .sort((a, b) => a - b);
  let count = 0;
  let last = 0;
  for (const at of times) {
    if (!count || at - last >= FUEL_GAP_MS) {
      count += 1;
      last = at;
    }
  }
  return count;
}

function ensureFuelLog(record) {
  if (!record.fuelLog || record.fuelLog.date !== todayOf(record) || !Array.isArray(record.fuelLog.items)) {
    archiveNutritionDay(record, record.fuelLog);
    record.fuelLog = emptyFuelLog(record);
    return true;
  }
  const items = record.fuelLog.items;
  if (!items.some((item) => !item?.loggedAt)) {
    return false;
  }
  const missing = items.filter((item) => !item?.loggedAt).length;
  const now = Date.now();
  let index = 0;
  record.fuelLog = {
    date: record.fuelLog.date,
    items: items.map((item) => {
      if (item?.loggedAt) {
        return item;
      }
      const at = new Date(now - (missing - 1 - index) * FUEL_GAP_MS).toISOString();
      index += 1;
      return { ...item, loggedAt: at };
    }),
  };
  return true;
}

function ensureDayLogs(record) {
  return ensureFuelLog(record);
}

function round1(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

function ensureWeightLog(record) {
  if (Array.isArray(record.weightLog)) {
    return false;
  }
  const list = [];
  const startKg = Number(record.weight?.start);
  const currentKg = Number(record.weight?.current);
  const createdDay = String(record.createdAt || new Date().toISOString()).slice(0, 10);
  if (Number.isFinite(startKg) && startKg >= 40 && startKg <= 160) {
    list.push({ date: DAY_ISO.test(createdDay) ? createdDay : todayOf(record), kg: round1(startKg) });
  }
  if (Number.isFinite(currentKg) && currentKg >= 40 && currentKg <= 160) {
    const day = todayOf(record);
    if (list.length && list[0].date === day) {
      list[0].kg = round1(currentKg);
    } else {
      list.push({ date: day, kg: round1(currentKg) });
    }
  }
  record.weightLog = list;
  return true;
}

/** Запоминает вес с датой. Один день — одна точка, повторная запись заменяет. */
function stampWeight(record, kg, day) {
  const value = Number(kg);
  if (!Number.isFinite(value) || value < 40 || value > 160) {
    return false;
  }
  ensureWeightLog(record);
  const iso = DAY_ISO.test(String(day || "")) ? String(day) : todayOf(record);
  const list = record.weightLog.filter((item) => item && item.date !== iso);
  list.push({ date: iso, kg: round1(value) });
  record.weightLog = list
    .filter((item) => item && DAY_ISO.test(item.date) && Number(item.kg) >= 40 && Number(item.kg) <= 160)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-WEIGHT_LOG_MAX);
  return true;
}

function nutritionTotals(items) {
  return (Array.isArray(items) ? items : []).reduce(
    (acc, item) => ({
      kcal: Math.round(acc.kcal + (Number(item?.kcal) || 0)),
      protein: round1(acc.protein + (Number(item?.protein) || 0)),
      fat: round1(acc.fat + (Number(item?.fat) || 0)),
      carbs: round1(acc.carbs + (Number(item?.carbs) || 0)),
    }),
    { kcal: 0, protein: 0, fat: 0, carbs: 0 }
  );
}

function archiveNutritionDay(record, log) {
  const date = String(log?.date || "").slice(0, 10);
  if (!DAY_ISO.test(date)) {
    return false;
  }
  const items = Array.isArray(log?.items) ? log.items : [];
  const prev = Array.isArray(record.nutritionDays) ? record.nutritionDays : [];
  const list = prev.filter((item) => item && item.date !== date);
  if (items.length) {
    list.push({ date, ...nutritionTotals(items), meals: items.length });
  }
  const changed = items.length ? true : list.length !== prev.length;
  record.nutritionDays = list
    .filter((item) => item && DAY_ISO.test(item.date))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-NUTRITION_DAYS_MAX);
  return changed;
}

function ensureNutritionDays(record) {
  if (Array.isArray(record.nutritionDays)) {
    return false;
  }
  record.nutritionDays = [];
  archiveNutritionDay(record, record.fuelLog);
  return true;
}

function defaultReminderDays(record) {
  const days = parseTrainDays(record.trainDays);
  return days.length ? days : defaultTrainDays(record.daysPerWeek || 3);
}

function sanitizeReminderTime(value, fallback) {
  const raw = String(value || "").trim();
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) {
    return raw;
  }
  return fallback;
}

function ensureReminders(record) {
  const raw = record.reminders;
  const fresh =
    raw &&
    typeof raw === "object" &&
    !Array.isArray(raw) &&
    ALLOWED_REMINDER_TONE.includes(raw.tone) &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(String(raw.time || "")) &&
    Array.isArray(raw.days);
  if (fresh) {
    return false;
  }
  record.reminders = {
    enabled: raw?.enabled !== false,
    time: sanitizeReminderTime(raw?.time, REMINDER_DEFAULT_TIME),
    tone: ALLOWED_REMINDER_TONE.includes(raw?.tone) ? raw.tone : "soft",
    smart: raw?.smart !== false,
    email: raw?.email === true,
    days: parseTrainDays(raw?.days).length ? parseTrainDays(raw?.days) : defaultReminderDays(record),
    lastEmailDate: raw?.lastEmailDate || null,
  };
  return true;
}

function applyReminders(record, raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return "Непонятные напоминания";
  }
  ensureReminders(record);
  const prev = record.reminders;
  const days = parseTrainDays(raw.days);
  record.reminders = {
    enabled: raw.enabled !== false,
    time: sanitizeReminderTime(raw.time, prev.time || REMINDER_DEFAULT_TIME),
    tone: ALLOWED_REMINDER_TONE.includes(raw.tone) ? raw.tone : prev.tone || "soft",
    smart: raw.smart !== false,
    email: raw.email === true,
    days: days.length ? days : prev.days || defaultReminderDays(record),
    lastEmailDate: prev.lastEmailDate || null,
  };
  return "";
}

function publicReminders(record) {
  const value = record.reminders || {};
  return {
    enabled: value.enabled !== false,
    time: sanitizeReminderTime(value.time, REMINDER_DEFAULT_TIME),
    tone: ALLOWED_REMINDER_TONE.includes(value.tone) ? value.tone : "soft",
    smart: value.smart !== false,
    email: value.email === true,
    days: Array.isArray(value.days) ? value.days : defaultReminderDays(record),
  };
}

function ensureBestStreak(record) {
  const best = Math.max(
    Number(record.bestStreak) || 0,
    Number(record.streak) || 0,
    Number(record.cleanStreak) || 0
  );
  if (best !== Number(record.bestStreak || 0)) {
    record.bestStreak = best;
    return true;
  }
  return false;
}

function ensureStatus(record) {
  if (record.status === "Двигаюсь мягко") {
    record.status = "";
    return true;
  }
  return false;
}

const START_FREEZES = 1;

function ensureFreezes(record) {
  if (record.freezesLeft == null || record.freezesLeft === "") {
    record.freezesLeft = START_FREEZES;
    return true;
  }
  const next = clamp(Math.round(Number(record.freezesLeft) || 0), 0, 20);
  if (next !== Number(record.freezesLeft)) {
    record.freezesLeft = next;
    return true;
  }
  record.freezesLeft = next;
  return false;
}

function dayGap(from, to) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return 0;
  }
  return Math.round((end - start) / 86400000);
}

const ACTIVITY_KINDS = ["strength", "run", "nutrition", "walk", "stretch", "bike"];
const FUEL_GAP_MS = 20000;

function clampBlockSec(value, fallback = 30) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) {
    return fallback;
  }
  return Math.max(10, Math.min(90, n));
}

function workSecondsOf(session) {
  const moves = Array.isArray(session?.moves) ? session.moves : [];
  if (session?.custom) {
    return moves.reduce((sum, move) => {
      const sets = Math.max(1, Math.min(6, Math.round(Number(move.sets) || 1)));
      return sum + sets * clampBlockSec(move.sec, 30);
    }, 0);
  }
  const rounds = Math.max(1, Math.min(8, Math.round(Number(session?.rounds) || 1)));
  const one = moves.reduce((sum, move) => sum + clampBlockSec(move.sec, 30), 0);
  return rounds * one;
}

function isSetLike(session) {
  return Boolean(session?.format === "sets" || session?.custom || (session?.place === "gym" && session?.kind !== "cardio"));
}

function workSetCountOf(session) {
  const moves = Array.isArray(session?.moves) ? session.moves : [];
  return moves
    .filter((move) => !move.warmup && !move.finisher)
    .reduce((sum, move) => sum + Math.max(1, Math.min(6, Math.round(Number(move.sets) || 1))), 0);
}

function minActivitySecOf(session) {
  if (!session) {
    return 60;
  }
  if (isSetLike(session)) {
    return Math.max(1, Math.ceil(workSetCountOf(session) / 2));
  }
  return Math.max(1, Math.round(workSecondsOf(session) / 2));
}

function activityNeedOf(session, body) {
  const catalogNeed = minActivitySecOf(session);
  const clientNeed = Number(body?.activityNeed);
  if (!Number.isFinite(clientNeed) || clientNeed < 1) {
    return catalogNeed;
  }
  // Клиент считает порог по fitted-сессии (обычно >= каталога). Не даём занизить порог.
  return Math.max(catalogNeed, Math.min(clientNeed, Math.max(catalogNeed * 4, clientNeed)));
}

function activityCounted(session, body) {
  const need = activityNeedOf(session, body);
  if (isSetLike(session)) {
    return Number(body?.workSetsDone) >= need;
  }
  return Number(body?.elapsedSec) >= need;
}

function findActivitySession(record, sessionId, workouts) {
  const id = String(sessionId || "").trim();
  if (!id) {
    return null;
  }
  const catalog = (Array.isArray(workouts?.sessions) ? workouts.sessions : []).find((item) => item && item.id === id);
  if (catalog) {
    return catalog;
  }
  const mine = Array.isArray(record?.customSessions) ? record.customSessions : [];
  return mine.find((item) => item && item.id === id) || null;
}
const ACTIVITY_DATES_MAX = 400;
const DAY_ISO = /^\d{4}-\d{2}-\d{2}$/;

function ensureActivityDates(record) {
  if (Array.isArray(record.activityDates)) {
    return false;
  }
  record.activityDates = record.lastActivityDate && DAY_ISO.test(record.lastActivityDate) ? [record.lastActivityDate] : [];
  return true;
}

function stampActivityDate(record, day) {
  ensureActivityDates(record);
  const date = DAY_ISO.test(day) ? day : todayOf(record);
  if (record.lastActivityDate && DAY_ISO.test(record.lastActivityDate) && !record.activityDates.includes(record.lastActivityDate)) {
    record.activityDates.push(record.lastActivityDate);
  }
  if (!record.activityDates.includes(date)) {
    record.activityDates.push(date);
  }
  record.activityDates = record.activityDates.filter((item) => DAY_ISO.test(item)).sort().slice(-ACTIVITY_DATES_MAX);
}

function applyActivity(record) {
  const today = todayOf(record);
  stampActivityDate(record, today);
  if (record.lastActivityDate === today) {
    return false;
  }
  const gap = record.lastActivityDate ? dayGap(record.lastActivityDate, today) : 0;
  if (gap > 1) {
    record.returned = true;
    record.cleanStreak = 1;
  } else {
    record.cleanStreak = clamp((Number(record.cleanStreak) || 0) + 1, 1, 10000);
  }
  record.lastActivityDate = today;
  record.streak = clamp((Number(record.streak) || 0) + 1, 1, 10000);
  record.activityCount = clamp((Number(record.activityCount) || 0) + 1, 0, 100000);
  record.bestStreak = Math.max(Number(record.bestStreak) || 0, Number(record.streak) || 0);
  return true;
}

function rememberWorkout(record, session, body) {
  if (!session) {
    return;
  }
  const date = todayOf(record);
  const sessionId = String(session.id || body?.activitySession || "").trim().slice(0, 80);
  const title = String(session.title || "Тренировка").trim().slice(0, 80);
  const elapsed = Number(body?.elapsedSec) || 0;
  const sets = Number(body?.workSetsDone) || 0;
  const list = Array.isArray(record.workoutLog) ? record.workoutLog.filter((item) => item && item.date) : [];
  const entry = {
    date,
    sessionId,
    title,
    kind: String(session.kind || "").slice(0, 20),
    group: String(session.group || "").slice(0, 20),
    minutes: Math.max(1, Math.round(elapsed / 60)),
    sets: Math.max(0, Math.round(sets)),
  };
  const same = list.findIndex((item) => item.date === date && item.sessionId === sessionId);
  if (same >= 0) {
    list[same] = entry;
  } else {
    list.push(entry);
  }
  record.workoutLog = list.slice(-WORKOUT_LOG_MAX);
}

function rememberActivity(record, body, session) {
  const kind = String(body?.activityKind || "");
  if (ACTIVITY_KINDS.includes(kind)) {
    if (!Array.isArray(record.kindsDone)) {
      record.kindsDone = [];
    }
    if (!record.kindsDone.includes(kind)) {
      record.kindsDone.push(kind);
    }
    if (!Array.isArray(record.todayKinds)) {
      record.todayKinds = [];
    }
    if (!record.todayKinds.includes(kind)) {
      record.todayKinds.push(kind);
    }
  }
  const sessionId = String(body?.activitySession || "").trim().slice(0, 80);
  if (sessionId) {
    if (!Array.isArray(record.todaySessions)) {
      record.todaySessions = [];
    }
    if (!record.todaySessions.includes(sessionId)) {
      record.todaySessions.push(sessionId);
    }
    if (!Array.isArray(record.sessionsDone)) {
      record.sessionsDone = [];
    }
    if (!record.sessionsDone.includes(sessionId) && record.sessionsDone.length < 80) {
      record.sessionsDone.push(sessionId);
    }
  }
  const hour = Number(body?.activityHour);
  if (Number.isInteger(hour) && hour >= 0 && hour <= 23) {
    if (hour < 9) {
      record.dawn = true;
    }
    if (hour >= 21) {
      record.late = true;
    }
  }
  const weekday = Number(body?.activityWeekday);
  if (weekday === 0 || weekday === 6) {
    record.weekend = true;
  }
  rememberWorkout(record, session, body);
}

function kindsDoneSet(record) {
  return new Set(Array.isArray(record.kindsDone) ? record.kindsDone : []);
}

function loadWorkoutsFile() {
  try {
    return JSON.parse(fs.readFileSync(WORKOUTS_PATH, "utf8"));
  } catch {
    return { sessions: [], experienceRank: {}, unlockEvery: 3 };
  }
}

function dailyFitsPlace(session, place) {
  const where = String(session?.place || "any");
  if (where === "any") {
    return true;
  }
  if (place === "anywhere") {
    return true;
  }
  if (place === "gym") {
    return where === "gym";
  }
  return where !== "gym";
}

function loadDailyPool(place) {
  try {
    const data = JSON.parse(fs.readFileSync(WORKOUTS_PATH, "utf8"));
    const sessions = Array.isArray(data.sessions) ? data.sessions : [];
    return sessions
      .filter((item) => item && item.daily && item.id && dailyFitsPlace(item, place))
      .map((item) => {
        const moves = Array.isArray(item.moves) ? item.moves : [];
        const titles = [];
        const seen = new Set();
        for (const move of moves) {
          const title = String(move.title || "").trim();
          const key = title.toLowerCase().replace(/ё/g, "е");
          if (!title || seen.has(key)) {
            continue;
          }
          seen.add(key);
          titles.push(title);
          if (titles.length >= 2) {
            break;
          }
        }
        const sessionTitle = String(item.title || "Мини-тренировка");
        const hint = titles.filter((title) => title.toLowerCase() !== sessionTitle.toLowerCase()).join(" · ");
        return {
          id: item.id,
          title: sessionTitle,
          hint: hint || "Коротко, ~2 минуты",
          rule: "session",
          sessionId: item.id,
          kind: item.kind || "",
        };
      });
  } catch {
    return [];
  }
}

function dailyHash(text) {
  let hash = 2166136261;
  const value = String(text || "");
  for (let i = 0; i < value.length; i += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  }
  return hash >>> 0;
}

function pickDailyTasks(userId, day, place) {
  const pool = loadDailyPool(place);
  let state = dailyHash(`${userId}|${day}|${place || "home"}`);
  const picked = [];
  while (picked.length < 3 && pool.length) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const index = state % pool.length;
    const [next] = pool.splice(index, 1);
    picked.push(next);
  }
  return picked;
}

function ensureDaily(record) {
  const today = todayOf(record);
  const place = String(record?.quiz?.place || "home");
  const tasks = record.daily && Array.isArray(record.daily.tasks) ? record.daily.tasks : [];
  const fresh =
    record.daily &&
    record.daily.date === today &&
    record.daily.place === place &&
    tasks.length > 0 &&
    tasks.every((task) => task.rule === "session" && task.sessionId);
  if (fresh) {
    return false;
  }
  record.daily = {
    date: today,
    place,
    tasks: pickDailyTasks(record.id, today, place),
    done: [],
    shieldGranted: false,
  };
  record.todayKinds = [];
  record.todaySessions = [];
  return true;
}

function dailyTaskMet(record, task) {
  if (task.rule === "session") {
    return Array.isArray(record.todaySessions) && record.todaySessions.includes(task.sessionId);
  }
  if (task.rule === "any") {
    return record.lastActivityDate === todayOf(record);
  }
  if (task.rule === "kind") {
    return Array.isArray(record.todayKinds) && record.todayKinds.includes(task.kind);
  }
  if (task.rule === "fuel") {
    const items = record.fuelLog && Array.isArray(record.fuelLog.items) ? record.fuelLog.items : [];
    return countedFuelItems(items) >= (Number(task.need) || 1);
  }
  return false;
}

function scoreDaily(record) {
  let changed = ensureDaily(record);
  if (record.dailyDoneCount == null) {
    record.dailyDoneCount = 0;
    changed = true;
  }
  if (record.dailyClearDays == null) {
    record.dailyClearDays = 0;
    changed = true;
  }
  const tasks = Array.isArray(record.daily.tasks) ? record.daily.tasks : [];
  const prev = new Set(Array.isArray(record.daily.done) ? record.daily.done : []);
  const done = new Set(prev);
  for (const task of tasks) {
    if (dailyTaskMet(record, task)) {
      done.add(task.id);
    }
  }
  if (done.size !== prev.size) {
    changed = true;
  }
  record.dailyDoneCount += [...done].filter((id) => !prev.has(id)).length;
  record.daily.done = [...done];
  const dailyIds = new Set(tasks.map((task) => task.sessionId).filter(Boolean));
  const planDone = (Array.isArray(record.todaySessions) ? record.todaySessions : []).some((id) => {
    const key = String(id || "");
    return key && !key.startsWith("warmup-") && !dailyIds.has(key);
  });
  const allTasks = tasks.length > 0 && tasks.every((task) => done.has(task.id));
  const anyToday = record.lastActivityDate === todayOf(record);
  if (!record.daily.shieldGranted && (allTasks || planDone || anyToday)) {
    record.freezesLeft = clamp((Number(record.freezesLeft) || 0) + 1, 0, 20);
    record.daily.shieldGranted = true;
    // Счётчик «закрытых дней заданий» — только когда закрыты все три дейлика.
    if (allTasks) {
      record.dailyClearDays += 1;
    }
    changed = true;
  }
  return changed;
}

function loadAchievements() {
  try {
    const data = JSON.parse(fs.readFileSync(ACHIEVEMENTS_PATH, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function achievementMet(record, item) {
  const need = Number(item.need) || 1;
  if (item.rule === "streak") {
    return (Number(record.streak) || 0) >= need;
  }
  if (item.rule === "activity") {
    return (Number(record.activityCount) || 0) >= need;
  }
  if (item.rule === "onboarding") {
    return Boolean(record.onboardingDone);
  }
  if (item.rule === "fuel") {
    const items = record.fuelLog && Array.isArray(record.fuelLog.items) ? record.fuelLog.items : [];
    return countedFuelItems(items) >= need;
  }
  if (item.rule === "clean") {
    return !record.shieldUsed && (Number(record.cleanStreak) || 0) >= need;
  }
  if (item.rule === "return") {
    return Boolean(record.returned);
  }
  if (item.rule === "kind") {
    return kindsDoneSet(record).has(item.kind);
  }
  if (item.rule === "kinds") {
    const done = kindsDoneSet(record);
    return ACTIVITY_KINDS.every((id) => done.has(id));
  }
  if (item.rule === "dawn") {
    return Boolean(record.dawn);
  }
  if (item.rule === "late") {
    return Boolean(record.late);
  }
  if (item.rule === "weekend") {
    return Boolean(record.weekend);
  }
  if (item.rule === "shieldSave") {
    return Boolean(record.shieldSavedDate) && record.shieldSavedDate === record.lastActivityDate;
  }
  if (item.rule === "dailyCount") {
    return (Number(record.dailyDoneCount) || 0) >= need;
  }
  if (item.rule === "dailyClear") {
    return (Number(record.dailyClearDays) || 0) >= need;
  }
  if (item.rule === "session") {
    return Array.isArray(record.sessionsDone) && record.sessionsDone.includes(item.sessionId);
  }
  if (item.rule === "sessionsToday") {
    const needIds = Array.isArray(item.sessionIds) ? item.sessionIds : [];
    const today = Array.isArray(record.todaySessions) ? record.todaySessions : [];
    return needIds.length > 0 && needIds.every((id) => today.includes(id));
  }
  if (item.rule === "weekDays") {
    return weekActivityCount(record) >= need;
  }
  if (item.rule === "checkins") {
    return (Array.isArray(record.checkins) ? record.checkins.length : 0) >= need;
  }
  if (item.rule === "weeklyReviews") {
    return (Array.isArray(record.weeklyReviews) ? record.weeklyReviews.length : 0) >= need;
  }
  if (item.rule === "customMade") {
    return (Array.isArray(record.customSessions) ? record.customSessions.length : 0) >= need;
  }
  if (item.rule === "customPlay") {
    return Boolean(record.customPlay);
  }
  if (item.rule === "shortDone") {
    return Boolean(record.shortDone);
  }
  if (item.rule === "longDone") {
    return Boolean(record.longDone);
  }
  if (item.rule === "friends") {
    return friendCountOf(record) >= need;
  }
  return false;
}

function ensureAchievements(record) {
  let seeded = false;
  if (record.activityCount == null || record.activityCount === "") {
    record.activityCount = Number(record.streak) || 0;
    seeded = true;
  }
  if (record.shieldUsed == null) {
    record.shieldUsed = (Number(record.freezesLeft) || 0) < START_FREEZES;
    seeded = true;
  }
  if (record.cleanStreak == null || record.cleanStreak === "") {
    const gap = record.lastActivityDate ? dayGap(record.lastActivityDate, todayOf(record)) : 99;
    record.cleanStreak = gap <= 1 ? Number(record.streak) || 0 : 0;
    seeded = true;
  }
  if (record.returned == null) {
    record.returned = false;
    seeded = true;
  }
  if (ensureBestStreak(record)) {
    seeded = true;
  }
  if (!Array.isArray(record.kindsDone)) {
    record.kindsDone = [];
    seeded = true;
  }
  if (!Array.isArray(record.sessionsDone)) {
    record.sessionsDone = [];
    seeded = true;
  }
  if (settleStreak(record, todayOf(record)).changed) {
    seeded = true;
  }
  if (scoreDaily(record)) {
    seeded = true;
  }
  backfillSessionFlags(record);
  const catalog = loadAchievements().filter((item) => item && item.id);
  const known = new Set(catalog.map((item) => item.id));
  const prev = Array.isArray(record.achievements) ? record.achievements.filter((id) => known.has(id)) : [];
  const earned = new Set(prev);
  let changed = seeded || !Array.isArray(record.achievements) || prev.length !== record.achievements.length;
  for (const item of catalog) {
    if (earned.has(item.id)) {
      continue;
    }
    if (achievementMet(record, item)) {
      earned.add(item.id);
      changed = true;
    }
  }
  const next = [...earned];
  if (next.length !== prev.length) {
    changed = true;
  }
  record.achievements = next;
  const count = clamp(Math.round(Number(record.activityCount) || 0), 0, 100000);
  if (record.activityCount !== count) {
    record.activityCount = count;
    changed = true;
  }
  return changed;
}

function finiteNonNeg(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 0) {
    return 0;
  }
  return n;
}

function sanitizeFuelLog(incoming, previous, record) {
  const today = todayOf(record);
  if (!incoming || typeof incoming !== "object" || incoming.date !== today) {
    return emptyFuelLog(record);
  }
  const prevAt = new Map();
  if (previous && previous.date === today && Array.isArray(previous.items)) {
    for (const item of previous.items) {
      if (item?.id && typeof item.loggedAt === "string" && item.loggedAt) {
        prevAt.set(item.id, item.loggedAt);
      }
    }
  }
  const now = new Date().toISOString();
  const raw = Array.isArray(incoming.items) ? incoming.items.slice(0, 80) : [];
  const items = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const foodId = String(item.foodId || "").trim().slice(0, 80);
    const label = String(item.label || "").trim().slice(0, 80);
    if (!foodId && !label) {
      continue;
    }
    const grams = Math.round(Number(item.grams));
    if (!Number.isFinite(grams) || grams < 1) {
      continue;
    }
    const id = String(item.id || "").trim().slice(0, 40) || `log-${items.length + 1}`;
    items.push({
      id,
      foodId,
      grams,
      label: label || foodId,
      kcal: finiteNonNeg(item.kcal),
      protein: finiteNonNeg(item.protein),
      fat: finiteNonNeg(item.fat),
      carbs: finiteNonNeg(item.carbs),
      loggedAt: prevAt.get(id) || now,
    });
  }
  return { date: today, items };
}

const CUSTOM_MAX = 12;
const CUSTOM_MOVES_MAX = 8;
const CUSTOM_HOLD = new Set([
  "Планка",
  "Планка на коленях",
  "Планка на прямых руках",
  "Боковая планка слева",
  "Боковая планка справа",
  "Стена-стул",
  "Поза ребёнка",
  "Растяжка груди у стены",
  "Наклон к ногам сидя",
  "Наклон к ногам стоя",
  "Растяжка сгибателей бедра",
  "Скрутка лёжа",
  "Поза голубя упрощённая",
  "Дыхание лёжа",
]);

function customMoveSec(title, reps) {
  const count = Math.max(1, Math.min(40, Math.round(Number(reps) || 10)));
  if (CUSTOM_HOLD.has(title)) {
    return Math.max(10, Math.min(90, count));
  }
  return Math.max(10, Math.min(90, count * 3));
}

function sanitizeCustomSession(raw) {
  const title = String(raw?.title || "")
    .trim()
    .slice(0, 32);
  if (title.length < 2) {
    return null;
  }
  const incoming = Array.isArray(raw?.moves) ? raw.moves : [];
  const moves = [];
  for (const item of incoming.slice(0, CUSTOM_MOVES_MAX)) {
    const moveTitle = String(item?.title || "")
      .trim()
      .slice(0, 40);
    if (moveTitle.length < 2) {
      continue;
    }
    const reps = Math.max(1, Math.min(40, Math.round(Number(item.reps) || 10)));
    const sets = Math.max(1, Math.min(6, Math.round(Number(item.sets) || 3)));
    moves.push({
      title: moveTitle,
      reps,
      sets,
      sec: customMoveSec(moveTitle, reps),
    });
  }
  if (!moves.length) {
    return null;
  }
  const given = String(raw?.id || "").trim();
  const id = /^custom-[a-z0-9]{6,24}$/i.test(given) ? given : `custom-${crypto.randomBytes(6).toString("hex")}`;
  return {
    id,
    custom: true,
    group: "custom",
    kind: "strength",
    title,
    restSec: 15,
    roundRestSec: 40,
    moves,
  };
}

function ensureCustomSessions(record) {
  if (!Array.isArray(record.customSessions)) {
    record.customSessions = [];
  }
}

function applyCustomSessions(record, body) {
  ensureCustomSessions(record);
  if (body.deleteCustom) {
    const id = String(body.deleteCustom).trim();
    record.customSessions = record.customSessions.filter((item) => item && item.id !== id);
    return "";
  }
  if (!body.saveCustom) {
    return "";
  }
  const next = sanitizeCustomSession(body.saveCustom);
  if (!next) {
    return "Добавь имя и хотя бы одно упражнение";
  }
  const exists = record.customSessions.some((item) => item && item.id === next.id);
  if (!exists && record.customSessions.length >= CUSTOM_MAX) {
    return "Слишком много своих тренировок";
  }
  record.customSessions = [...record.customSessions.filter((item) => item && item.id !== next.id), next];
  return "";
}

function loadKgOf(raw) {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const kg = Number(raw.kg);
    return Number.isFinite(kg) ? kg : 0;
  }
  const kg = Number(raw);
  return Number.isFinite(kg) ? kg : 0;
}

function loadHistoryOf(raw) {
  if (raw && typeof raw === "object" && Array.isArray(raw.history)) {
    return raw.history.map(Number).filter((n) => Number.isFinite(n) && n > 0).slice(-12);
  }
  const kg = loadKgOf(raw);
  return kg > 0 ? [kg] : [];
}

function loadLogOf(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.log)) {
    return [];
  }
  return raw.log
    .map((item) => ({ date: String(item?.date || "").slice(0, 10), kg: round1(item?.kg) }))
    .filter((item) => DAY_ISO.test(item.date) && item.kg > 0 && item.kg <= 400)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-GYM_LOG_MAX);
}

function applyGymLoad(record, payload) {
  const title = String(payload?.title || "").trim().slice(0, 40);
  if (title.length < 2) {
    return "Нет упражнения";
  }
  if (!record.gymLoads || typeof record.gymLoads !== "object" || Array.isArray(record.gymLoads)) {
    record.gymLoads = {};
  }
  const prev = record.gymLoads[title];
  const prevKg = loadKgOf(prev);
  let kg = Math.round(Number(payload?.kg) * 10) / 10;
  if (payload?.bump) {
    kg = Math.round((prevKg + 2.5) * 10) / 10;
  }
  if (!Number.isFinite(kg) || kg < 0 || kg > 400) {
    return "Вес от 0 до 400 кг";
  }
  if (kg === 0) {
    delete record.gymLoads[title];
  } else {
    const history = loadHistoryOf(prev);
    if (prevKg > 0 && prevKg !== kg) {
      history.push(prevKg);
    }
    const log = loadLogOf(prev);
    const date = todayOf(record);
    const last = log[log.length - 1];
    if (last && last.date === date) {
      log[log.length - 1] = { date, kg };
    } else {
      log.push({ date, kg });
    }
    record.gymLoads[title] = {
      kg,
      history: history.slice(-12),
      log: log.slice(-GYM_LOG_MAX),
    };
  }
  const keys = Object.keys(record.gymLoads);
  if (keys.length > 48) {
    delete record.gymLoads[keys[0]];
  }
  return "";
}

function publicUser(record) {
  ensureDayLogs(record);
  ensureFreezes(record);
  ensureStatus(record);
  ensureWeightLog(record);
  ensureNutritionDays(record);
  ensureReminders(record);
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    status: record.status || "",
    weight: record.weight,
    weightLog: Array.isArray(record.weightLog) ? record.weightLog : [],
    streak: record.streak || 0,
    bestStreak: Math.max(Number(record.bestStreak) || 0, Number(record.streak) || 0),
    freezesLeft: record.freezesLeft,
    lastActivityDate: record.lastActivityDate || null,
    activityDates: Array.isArray(record.activityDates) ? record.activityDates : record.lastActivityDate ? [record.lastActivityDate] : [],
    activityCount: record.activityCount || 0,
    cleanStreak: record.cleanStreak || 0,
    returned: Boolean(record.returned),
    kindsDone: Array.isArray(record.kindsDone) ? record.kindsDone : [],
    sessionsDone: Array.isArray(record.sessionsDone) ? record.sessionsDone : [],
    todaySessions: Array.isArray(record.todaySessions) ? record.todaySessions : [],
    dailyDoneCount: record.dailyDoneCount || 0,
    dailyClearDays: record.dailyClearDays || 0,
    shieldNotice: shieldNoticeOpen(record, todayOf(record)),
    timeZone: record.timeZone || DEFAULT_TZ,
    daily: record.daily
      ? {
          date: record.daily.date,
          tasks: Array.isArray(record.daily.tasks) ? record.daily.tasks : [],
          done: Array.isArray(record.daily.done) ? record.daily.done : [],
          shieldGranted: Boolean(record.daily.shieldGranted),
        }
      : null,
    achievements: Array.isArray(record.achievements) ? record.achievements : [],
    onboardingDone: Boolean(record.onboardingDone),
    heightCm: record.heightCm || null,
    birthDate: record.birthDate || null,
    age: record.age || null,
    sex: ALLOWED_SEX.includes(record.sex) ? record.sex : null,
    goals: Array.isArray(record.goals) ? record.goals : [],
    daysPerWeek: record.daysPerWeek || null,
    trainDays: parseTrainDays(record.trainDays),
    experience: ALLOWED_EXPERIENCE.includes(record.experience) ? record.experience : null,
    programLevel: openProgramLevel(record, loadWorkoutsFile().experienceRank),
    levelProgress: Math.max(0, Math.round(Number(record.levelProgress) || 0)),
    progressLevel: Math.round(Number(record.progressLevel)) || 0,
    fuelLog: record.fuelLog,
    nutritionDays: Array.isArray(record.nutritionDays) ? record.nutritionDays : [],
    workoutLog: Array.isArray(record.workoutLog) ? record.workoutLog : [],
    reminders: publicReminders(record),
    emailVerified: record.emailVerified !== false,
    ...publicAvatar(record),
    incomingNudges: unreadNudges(record, usersById(listUsers())),
    customSessions: Array.isArray(record.customSessions) ? record.customSessions : [],
    gymLoads: record.gymLoads && typeof record.gymLoads === "object" && !Array.isArray(record.gymLoads) ? record.gymLoads : {},
    quizDone: Boolean(record.quizDone || (record.onboardingDone && record.quiz && typeof record.quiz === "object")),
    inviteHidden: Boolean(record.inviteHidden),
    quiz: record.quiz || null,
    checkins: Array.isArray(record.checkins) ? record.checkins : [],
    weeklyReviews: Array.isArray(record.weeklyReviews) ? record.weeklyReviews : [],
    friendCount: friendCountOf(record),
    customPlay: Boolean(record.customPlay),
    shortDone: Boolean(record.shortDone),
    longDone: Boolean(record.longDone),
    createdAt: record.createdAt,
  };
}

function listUsers() {
  const users = [];
  for (const name of fs.readdirSync(USERS_DIR)) {
    if (!name.endsWith(".json")) {
      continue;
    }
    try {
      const raw = fs.readFileSync(path.join(USERS_DIR, name), "utf8");
      const record = JSON.parse(raw);
      if (record && record.id) {
        users.push(record);
      }
    } catch (error) {
      console.error("Не прочитал карточку", name, error && error.message ? error.message : error);
    }
  }
  return users;
}

// Атомарная запись: сначала во временный файл, потом переименование.
// Так аккаунт не побьётся, если сервер перезапустится посреди сохранения.
function saveUser(record) {
  const file = userPath(record.id);
  if (!file) {
    return;
  }
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  fs.renameSync(tmp, file);
}

/** Очередь записи карточки пользователя — без гонок lost-update между PATCH/GET. */
const userWriteQueues = new Map();

function withUserLock(userId, fn) {
  const id = String(userId || "");
  const prev = userWriteQueues.get(id) || Promise.resolve();
  const run = prev.then(() => fn(), () => fn());
  userWriteQueues.set(
    id,
    run.finally(() => {
      if (userWriteQueues.get(id) === run) {
        userWriteQueues.delete(id);
      }
    }),
  );
  return run;
}

function loadUserById(id) {
  const file = userPath(id);
  if (!fs.existsSync(file)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function findByEmail(email) {
  const needle = String(email || "").trim().toLowerCase();
  return listUsers().find((user) => user.email === needle) || null;
}

function findById(id) {
  const needle = String(id || "");
  return listUsers().find((user) => user.id === needle) || null;
}

function usersById(list) {
  return new Map((list || []).map((user) => [user.id, user]));
}

function saveDirty(records) {
  const seen = new Set();
  for (const record of records || []) {
    if (!record?.id || seen.has(record.id)) {
      continue;
    }
    seen.add(record.id);
    record.updatedAt = new Date().toISOString();
    saveUser(record);
  }
}

function makeResetCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function resetStillValid(record) {
  const until = Date.parse(record?.resetExpires);
  return Boolean(record?.resetCodeHash) && Number.isFinite(until) && until > Date.now();
}

function verifyStillValid(record) {
  const until = Date.parse(record?.verifyExpires);
  return Boolean(record?.verifyCodeHash) && Number.isFinite(until) && until > Date.now();
}

function stampVerifyCode(record) {
  const code = makeResetCode();
  record.verifyCodeHash = hashPassword(code);
  record.verifyExpires = new Date(Date.now() + RESET_MS).toISOString();
  return code;
}

function findByToken(token) {
  if (!token) {
    return null;
  }
  const record = listUsers().find((user) => Array.isArray(user.tokens) && user.tokens.includes(token)) || null;
  if (!record || record.disabled) {
    return null;
  }
  return record;
}

function bearer(req, queryToken) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }
  return queryToken || "";
}
function setCorsHeaders(req, res) {
  const allowedOrigins = new Set([
    "https://fitness-1-bn5m.onrender.com",
    "http://localhost:8081",
    "http://127.0.0.1:8081",
  ]);
  const origin = req.headers.origin;

  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }

  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const route = `${req.method} ${url.pathname}`;

  try {
    if (route === "POST /register") {
      const body = await readBody(req);
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (name.length < 2) {
        send(res, 400, { error: "Укажи имя" });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        send(res, 400, { error: "Нужна нормальная почта" });
        return;
      }
      if (password.length < 6) {
        send(res, 400, { error: "Пароль от 6 символов" });
        return;
      }
      if (findByEmail(email)) {
        send(res, 409, { error: "Такая почта уже есть" });
        return;
      }

      const token = crypto.randomBytes(24).toString("hex");
      const now = new Date().toISOString();
      const record = {
        id: crypto.randomBytes(8).toString("hex"),
        name,
        email,
        passwordHash: hashPassword(password),
        status: "",
        streak: 0,
        activityCount: 0,
        achievements: [],
        lastActivityDate: null,
        activityDates: [],
        freezesLeft: START_FREEZES,
        onboardingDone: false,
        quizDone: false,
        quiz: sanitizeQuiz({ place: "home", timeBudget: "60", meals: "3", focus: "habit", diet: ["all"] }),
        trainDays: [0, 2, 4],
        daysPerWeek: 3,
        inviteHidden: false,
        checkins: [],
        weeklyReviews: [],
        sex: null,
        heightCm: null,
        birthDate: null,
        age: null,
        goals: [],
        experience: null,
        weight: {
          start: 70,
          current: 70,
          goal: 70,
        },
        fuelLog: { date: now.slice(0, 10), items: [] },
        tokens: [token],
        emailVerified: true,
        avatarFace: "user",
        avatarRing: "mint",
        avatarPhoto: "",
        friends: [],
        incomingRequests: [],
        nudges: [],
        customSessions: [],
        createdAt: now,
        updatedAt: now,
      };
      applyTimeZone(record, body.timeZone);
      record.fuelLog = emptyFuelLog(record);
      ensureWeightLog(record);
      ensureNutritionDays(record);
      ensureReminders(record);
      ensureAchievements(record);
      saveUser(record);
      send(res, 201, {
        token,
        user: publicUser(record),
      });
      return;
    }

    if (route === "POST /login") {
      const body = await readBody(req);
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const record = findByEmail(email);
      if (!record || !checkPassword(password, record.passwordHash)) {
        send(res, 401, { error: "Почта или пароль не подошли" });
        return;
      }
      if (record.disabled) {
        send(res, 403, { error: "Аккаунт отключён" });
        return;
      }
      const token = crypto.randomBytes(24).toString("hex");
      record.tokens = [...(record.tokens || []), token].slice(-8);
      applyTimeZone(record, body.timeZone);
      ensureWeightLog(record);
      ensureNutritionDays(record);
      ensureReminders(record);
      ensureAchievements(record);
      ensureStatus(record);
      record.updatedAt = new Date().toISOString();
      saveUser(record);
      send(res, 200, { token, user: publicUser(record) });
      return;
    }

    if (route === "POST /password/forgot") {
      const body = await readBody(req);
      const ip = clientIp(req);
      if (tooManyLogins(ip)) {
        send(res, 429, { error: "Слишком много попыток, подожди" });
        return;
      }
      const email = String(body.email || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        send(res, 400, { error: "Нужна нормальная почта" });
        return;
      }
      const record = findByEmail(email);
      if (!record || record.disabled) {
        send(res, 200, { ok: true });
        return;
      }
      const code = makeResetCode();
      record.resetCodeHash = hashPassword(code);
      record.resetExpires = new Date(Date.now() + RESET_MS).toISOString();
      record.updatedAt = new Date().toISOString();
      saveUser(record);
      const mailed = await sendCodeEmail({ to: email, code, kind: "reset" });
      send(res, 200, {
        ok: true,
        mailed: mailed.sent,
        code,
      });
      return;
    }

    if (route === "POST /email/verify") {
      const body = await readBody(req);
      const record = findByToken(bearer(req, body.token));
      if (!record) {
        send(res, 401, { error: "Нужно войти" });
        return;
      }
      const ip = clientIp(req);
      if (tooManyLogins(ip)) {
        send(res, 429, { error: "Слишком много попыток, подожди" });
        return;
      }
      if (record.emailVerified !== false) {
        send(res, 200, { user: publicUser(record) });
        return;
      }
      const code = String(body.code || "").replace(/\D/g, "");
      if (code.length !== 6 || !verifyStillValid(record) || !checkPassword(code, record.verifyCodeHash)) {
        send(res, 401, { error: "Код не подошёл или устарел" });
        return;
      }
      record.emailVerified = true;
      record.verifyCodeHash = "";
      record.verifyExpires = null;
      record.updatedAt = new Date().toISOString();
      saveUser(record);
      send(res, 200, { user: publicUser(record) });
      return;
    }

    if (route === "POST /email/resend") {
      const body = await readBody(req);
      const record = findByToken(bearer(req, body.token));
      if (!record) {
        send(res, 401, { error: "Нужно войти" });
        return;
      }
      const ip = clientIp(req);
      if (tooManyLogins(ip)) {
        send(res, 429, { error: "Слишком много попыток, подожди" });
        return;
      }
      if (record.emailVerified !== false) {
        send(res, 200, { ok: true });
        return;
      }
      const code = stampVerifyCode(record);
      record.updatedAt = new Date().toISOString();
      saveUser(record);
      const mailed = await sendCodeEmail({ to: record.email, code, kind: "verify" });
      send(res, 200, {
        ok: true,
        mailed: mailed.sent,
        ...(mailed.sent ? {} : { code }),
      });
      return;
    }

    if (route === "POST /password/reset") {
      const body = await readBody(req);
      const ip = clientIp(req);
      if (tooManyLogins(ip)) {
        send(res, 429, { error: "Слишком много попыток, подожди" });
        return;
      }
      const email = String(body.email || "").trim().toLowerCase();
      const code = String(body.code || "").replace(/\D/g, "");
      const password = String(body.password || "");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        send(res, 400, { error: "Нужна нормальная почта" });
        return;
      }
      if (code.length !== 6) {
        send(res, 400, { error: "Код — шесть цифр" });
        return;
      }
      if (password.length < 6) {
        send(res, 400, { error: "Пароль от 6 символов" });
        return;
      }
      const record = findByEmail(email);
      if (!record || record.disabled || !resetStillValid(record) || !checkPassword(code, record.resetCodeHash)) {
        send(res, 401, { error: "Код не подошёл или устарел" });
        return;
      }
      const token = crypto.randomBytes(24).toString("hex");
      record.passwordHash = hashPassword(password);
      record.resetCodeHash = "";
      record.resetExpires = null;
      record.tokens = [token];
      ensureAchievements(record);
      ensureStatus(record);
      record.updatedAt = new Date().toISOString();
      saveUser(record);
      send(res, 200, { token, user: publicUser(record) });
      return;
    }

    if (route === "POST /logout") {
      const body = await readBody(req);
      const token = bearer(req, body.token);
      const record = findByToken(token);
      if (record) {
        record.tokens = (record.tokens || []).filter((item) => item !== token);
        record.updatedAt = new Date().toISOString();
        saveUser(record);
      }
      send(res, 200, { ok: true });
      return;
    }

    if (route === "GET /me") {
      const record = findByToken(bearer(req, url.searchParams.get("token")));
      if (!record) {
        send(res, 401, { error: "Нужно войти" });
        return;
      }
      const zoneChanged = applyTimeZone(record, url.searchParams.get("timeZone"));
      if (
        zoneChanged ||
        ensureDayLogs(record) ||
        ensureFreezes(record) ||
        ensureWeightLog(record) ||
        ensureNutritionDays(record) ||
        ensureReminders(record) ||
        ensureAchievements(record) ||
        ensureStatus(record) ||
        ensureFriends(record) ||
        ensureNudges(record) ||
        ensureActivityDates(record)
      ) {
        record.updatedAt = new Date().toISOString();
        saveUser(record);
      }
      send(res, 200, { user: publicUser(record) });
      return;
    }

    if (route === "PATCH /me") {
      const body = await readBody(req);
      const record = findByToken(bearer(req, body.token));
      if (!record) {
        send(res, 401, { error: "Нужно войти" });
        return;
      }
      applyTimeZone(record, body.timeZone);
      if (typeof body.name === "string") {
        const name = body.name.trim();
        if (name.length < 2) {
          send(res, 400, { error: "Укажи имя" });
          return;
        }
        record.name = name;
      }
      if (typeof body.status === "string") {
        record.status = body.status.trim();
      }

      if (body.logWeight != null) {
        const kg = Number(body.logWeight);
        if (!Number.isFinite(kg) || kg < 40 || kg > 160) {
          send(res, 400, { error: "Вес — от 40 до 160 кг" });
          return;
        }
        const weight = record.weight && typeof record.weight === "object" ? record.weight : {};
        record.weight = {
          start: Number(weight.start) || kg,
          current: clamp(kg, 40, 160),
          goal: Number(weight.goal) || kg,
        };
        stampWeight(record, kg);
      }

      if (Object.prototype.hasOwnProperty.call(body, "avatarPhoto")) {
        const photoError = setAvatarPhoto(record, body.avatarPhoto);
        if (photoError) {
          send(res, 400, { error: photoError });
          return;
        }
      }

      if (body.avatarFace != null || body.avatarRing != null) {
        const error = wearAvatar(
          record,
          body.avatarFace != null ? body.avatarFace : record.avatarFace,
          body.avatarRing != null ? body.avatarRing : record.avatarRing
        );
        if (error) {
          send(res, 400, { error });
          return;
        }
      }

      if (body.onboardingDone === true || body.updateProfile === true) {
        const error = applyQuizFields(record, body, { keepStart: body.updateProfile === true });
        if (error) {
          send(res, 400, { error });
          return;
        }
      }

      if (body.saveQuiz === true) {
        applyQuizExtra(record, body);
      }

      if (Object.prototype.hasOwnProperty.call(body, "trainDays")) {
        applyTrainDays(record, body.trainDays, body.daysPerWeek || record.daysPerWeek);
      }

      if (body.checkin) {
        const error = applyCheckin(record, body);
        if (error) {
          send(res, 400, { error });
          return;
        }
      }

      if (body.checkinFeel) {
        const error = applyCheckinFeel(record, body.checkinFeel);
        if (error) {
          send(res, 400, { error });
          return;
        }
      }

      if (body.weeklyReview) {
        const error = applyWeeklyReview(record, body);
        if (error) {
          send(res, 400, { error });
          return;
        }
      }

      if (body.reminders) {
        const error = applyReminders(record, body.reminders);
        if (error) {
          send(res, 400, { error });
          return;
        }
      }

      if (Object.prototype.hasOwnProperty.call(body, "fuelLog")) {
        record.fuelLog = sanitizeFuelLog(body.fuelLog, record.fuelLog, record);
        archiveNutritionDay(record, record.fuelLog);
      } else {
        ensureFuelLog(record);
      }

      const customError = applyCustomSessions(record, body);
      if (customError) {
        send(res, 400, { error: customError });
        return;
      }

      if (body.gymLoad) {
        const loadError = applyGymLoad(record, body.gymLoad);
        if (loadError) {
          send(res, 400, { error: loadError });
          return;
        }
      }

      if (Array.isArray(body.gymLoadBump)) {
        for (const title of body.gymLoadBump) {
          const loadError = applyGymLoad(record, { title, bump: true });
          if (loadError) {
            send(res, 400, { error: loadError });
            return;
          }
        }
      }

      delete record.stepLog;
      delete record.stepGoal;
      ensureFreezes(record);
      settleStreak(record, todayOf(record));
      ensureDaily(record);
      if (body.shieldNoticeSeen === true && record.shieldSavedDate) {
        record.shieldNoticeSeen = record.shieldSavedDate;
      }
      if (body.nudgeSeen === true) {
        markNudgesSeen(record);
      }
      if (body.inviteHidden === true) {
        record.inviteHidden = true;
      }
      if (body.activityDone === true) {
        const workouts = loadWorkoutsFile();
        const sessionId = String(body.activitySession || "").trim();
        const session = findActivitySession(record, sessionId, workouts);
        if (activityCounted(session, body)) {
          applyActivity(record);
          rememberActivity(record, body, session);
          stampSessionFlags(record, session);
          noteProgramProgress(record, session, {
            unlockEvery: workouts.unlockEvery,
            experienceRank: workouts.experienceRank,
          });
        }
      }
      ensureWeightLog(record);
      ensureNutritionDays(record);
      ensureReminders(record);
      ensureAchievements(record);

      record.updatedAt = new Date().toISOString();
      saveUser(record);
      send(res, 200, { user: publicUser(record) });
      return;
    }

    const personGet = url.pathname.match(/^\/people\/([a-f0-9]{16})$/);
    if (req.method === "GET" && personGet) {
      const viewer = findByToken(bearer(req, url.searchParams.get("token")));
      if (!viewer) {
        send(res, 401, { error: "Нужно войти" });
        return;
      }
      const target = findById(personGet[1]);
      if (!target) {
        send(res, 404, { error: "Нет такого человека" });
        return;
      }
      const shown = publicCard(target);
      saveDirty(shown.changed ? [target] : []);
      send(res, 200, { person: shown.card });
      return;
    }

    if (route === "GET /people") {
      const record = findByToken(bearer(req, url.searchParams.get("token")));
      if (!record) {
        send(res, 401, { error: "Нужно войти" });
        return;
      }
      const found = searchPeople(listUsers(), url.searchParams.get("q"), record.id);
      if (found.error) {
        send(res, 400, { error: found.error });
        return;
      }
      saveDirty(found.dirty);
      send(res, 200, { people: found.people });
      return;
    }

    if (route === "GET /friends") {
      const record = findByToken(bearer(req, url.searchParams.get("token")));
      if (!record) {
        send(res, 401, { error: "Нужно войти" });
        return;
      }
      send(res, 200, socialPayload(record));
      return;
    }

    if (route === "POST /friends") {
      const body = await readBody(req);
      const record = findByToken(bearer(req, body.token));
      if (!record) {
        send(res, 401, { error: "Нужно войти" });
        return;
      }
      const target = findById(body.id);
      const result = requestFriend(record, target);
      if (result.error) {
        send(res, 400, { error: result.error });
        return;
      }
      const stamp = new Date().toISOString();
      if (result.status === "friends") {
        ensureAchievements(record);
        if (target) {
          ensureAchievements(target);
        }
      }
      record.updatedAt = stamp;
      saveUser(record);
      if (target) {
        target.updatedAt = stamp;
        saveUser(target);
      }
      send(res, 200, { ...socialPayload(record), status: result.status });
      return;
    }

    const friendAction = url.pathname.match(/^\/friends\/([a-f0-9]{16})\/(accept|decline)$/);
    if (req.method === "POST" && friendAction) {
      const body = await readBody(req);
      const record = findByToken(bearer(req, body.token));
      if (!record) {
        send(res, 401, { error: "Нужно войти" });
        return;
      }
      const target = findById(friendAction[1]);
      const result = friendAction[2] === "accept" ? acceptRequest(record, target) : declineRequest(record, target);
      if (result.error) {
        send(res, 400, { error: result.error });
        return;
      }
      const stamp = new Date().toISOString();
      record.updatedAt = stamp;
      if (result.status === "friends") {
        ensureAchievements(record);
        if (target) {
          ensureAchievements(target);
        }
      }
      saveUser(record);
      if (target) {
        target.updatedAt = stamp;
        saveUser(target);
      }
      send(res, 200, { ...socialPayload(record), status: result.status });
      return;
    }

    const friendDelete = url.pathname.match(/^\/friends\/([a-f0-9]{16})$/);
    if (req.method === "DELETE" && friendDelete) {
      const body = await readBody(req).catch(() => ({}));
      const record = findByToken(bearer(req, body.token));
      if (!record) {
        send(res, 401, { error: "Нужно войти" });
        return;
      }
      const target = findById(friendDelete[1]);
      const error = removeFriend(record, target);
      if (error) {
        send(res, 400, { error });
        return;
      }
      const stamp = new Date().toISOString();
      record.updatedAt = stamp;
      saveUser(record);
      if (target) {
        target.updatedAt = stamp;
        saveUser(target);
      }
      send(res, 200, socialPayload(record));
      return;
    }

    const friendNudge = url.pathname.match(/^\/friends\/([a-f0-9]{16})\/nudge$/);
    if (req.method === "POST" && friendNudge) {
      const body = await readBody(req);
      const record = findByToken(bearer(req, body.token));
      if (!record) {
        send(res, 401, { error: "Нужно войти" });
        return;
      }
      const target = findById(friendNudge[1]);
      const error = nudgeFriend(record, target);
      if (error) {
        send(res, 400, { error });
        return;
      }
      target.updatedAt = new Date().toISOString();
      saveUser(target);
      send(res, 200, { ok: true });
      return;
    }

    if (route === "GET /catalog") {
      send(res, 200, loadCatalog());
      return;
    }

    if (route === "GET /invite-origin") {
      send(res, 200, { origin: readShareOrigin() });
      return;
    }

    if (route === "POST /admin/login") {
      const body = await readBody(req);
      const ip = clientIp(req);
      if (tooManyLogins(ip)) {
        send(res, 429, { error: "Слишком много попыток, подожди" });
        return;
      }
      const login = String(body.login || "").trim();
      const password = String(body.password || "");
      if (!verifyAdminLogin(login, password)) {
        send(res, 401, { error: "Логин или пароль не подошли" });
        return;
      }
      const token = createSession();
      send(res, 200, { token });
      return;
    }

    if (route === "POST /admin/logout") {
      const body = await readBody(req);
      revokeSession(bearer(req, body.token));
      send(res, 200, { ok: true });
      return;
    }

    if (route === "GET /admin/stats") {
      if (!findSession(bearer(req, url.searchParams.get("token")))) {
        send(res, 401, { error: "Нужна админ-сессия" });
        return;
      }
      send(res, 200, { stats: buildStats(listUsers()) });
      return;
    }

    if (route === "GET /admin/users") {
      if (!findSession(bearer(req, url.searchParams.get("token")))) {
        send(res, 401, { error: "Нужна админ-сессия" });
        return;
      }
      send(res, 200, { users: listUsers().map(adminUserView) });
      return;
    }

    const adminUserMatch = url.pathname.match(/^\/admin\/users\/([a-f0-9]{16})$/);
    if (adminUserMatch && (req.method === "PATCH" || req.method === "DELETE")) {
      const body = req.method === "DELETE" ? {} : await readBody(req);
      if (!findSession(bearer(req, body.token))) {
        send(res, 401, { error: "Нужна админ-сессия" });
        return;
      }
      const targetId = adminUserMatch[1];
      const record = findById(targetId);
      if (!record) {
        send(res, 404, { error: "Нет такого человека" });
        return;
      }
      if (req.method === "DELETE") {
        const dirty = forgetPerson(listUsers(), targetId);
        if (!removeUserFile(targetId)) {
          send(res, 404, { error: "Нет такого человека" });
          return;
        }
        for (const row of dirty) {
          row.updatedAt = new Date().toISOString();
          saveUser(row);
        }
        send(res, 200, { ok: true, id: targetId });
        return;
      }
      const nextEmail = body.email != null ? String(body.email).trim().toLowerCase() : "";
      const taken = Boolean(nextEmail && findByEmail(nextEmail) && findByEmail(nextEmail).id !== record.id);
      const error = applyAdminUserPatch(record, body, taken);
      if (error) {
        send(res, 400, { error });
        return;
      }
      saveUser(record);
      send(res, 200, { user: adminUserView(record) });
      return;
    }

    if (route === "GET /admin/catalog") {
      if (!findSession(bearer(req, url.searchParams.get("token")))) {
        send(res, 401, { error: "Нужна админ-сессия" });
        return;
      }
      send(res, 200, loadCatalog());
      return;
    }

    if (route === "PUT /admin/catalog") {
      const body = await readBody(req);
      if (!findSession(bearer(req, body.token))) {
        send(res, 401, { error: "Нужна админ-сессия" });
        return;
      }
      send(res, 200, saveCatalog(body));
      return;
    }

    if (route === "GET /" || route === "GET /health") {
      send(res, 200, { ok: true, users: "data/users" });
      return;
    }

    const barcodeMatch = url.pathname.match(/^\/barcode\/(\d{8,14})$/);
    if (req.method === "GET" && barcodeMatch) {
      try {
        const food = await lookupBarcode(barcodeMatch[1]);
        if (!food) {
          send(res, 404, { error: "Не нашли в базе, поищи названием" });
          return;
        }
        send(res, 200, { food });
      } catch {
        send(res, 502, { error: "База штрихкодов не ответила" });
      }
      return;
    }

    if (route === "POST /foods/photo") {
      const body = await readBody(req, 6 * 1024 * 1024);
      const record = findByToken(bearer(req, body.token));
      if (!record) {
        send(res, 401, { error: "Нужно войти" });
        return;
      }
      const result = await recognizeFoodPhoto(body.image, { description: body.description });
      if (result.error) {
        send(res, result.status || 502, { error: result.message, code: result.error });
        return;
      }
      send(res, 200, { items: result.items, note: result.note, provider: result.provider });
      return;
    }

    if (route === "GET /foods/search") {
      const q = String(url.searchParams.get("q") || "").trim();
      try {
        const foods = await searchNutrition(q);
        send(res, 200, { foods });
      } catch {
        send(res, 502, { error: "Поиск по базам не ответил" });
      }
      return;
    }

    send(res, 404, { error: "Нет такого маршрута" });
  } catch (error) {
    const status = Number(error?.status) || 500;
    if (status === 413) {
      send(res, 413, { error: "Слишком большой запрос" });
      return;
    }
    console.error("API error on", req.method, req.url, error);
    send(res, status, {
      error: "Сервер не смог сохранить данные",
      details: error && error.message ? error.message : String(error),
    });

  }
});

function sweepStreaks() {
  for (const record of listUsers()) {
    try {
      if (ensureDayLogs(record) || ensureFreezes(record) || ensureAchievements(record) || ensureStatus(record)) {
        record.updatedAt = new Date().toISOString();
        saveUser(record);
      }
    } catch (error) {
      console.error("серия:", record && record.id, error && error.message);
    }
  }
}

function reminderEmailFor(record, now = new Date()) {
  if (!mailConfigured() || record.disabled || !record.email || record.emailVerified === false) {
    return null;
  }
  ensureReminders(record);
  const settings = record.reminders;
  if (!settings || settings.enabled === false || settings.email !== true) {
    return null;
  }
  const today = todayOf(record, now);
  if (settings.lastEmailDate === today || record.lastActivityDate === today) {
    return null;
  }
  const [hour, minute] = String(settings.time || REMINDER_DEFAULT_TIME)
    .split(":")
    .map((item) => Number(item) || 0);
  const clock = localClock(record.timeZone, now);
  if (clock.hour * 60 + clock.minute < hour * 60 + minute) {
    return null;
  }
  const weekday = (new Date(`${today}T12:00:00.000Z`).getUTCDay() + 6) % 7;
  const planned = Array.isArray(settings.days) && settings.days.includes(weekday);
  const streak = Number(record.streak) || 0;
  const j = new Date(`${today}T12:00:00.000Z`);
  const monthNames = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  const dateLabel = `${j.getUTCDate()} ${monthNames[j.getUTCMonth()]}`;
  const name = String(record.name || "").trim() || "Привет";
  let subject = "Сегодня короткая тренировка";
  let text = `${name}, по плану сегодня слот движения. Хватит и разминки на минуту — серия засчитается.`;
  if (streak >= 1 && !planned) {
    subject = `Серия ${streak} ${streak === 1 ? "день" : streak < 5 ? "дня" : "дней"} — не потеряй`;
    text = `${name}, день ещё не закрыт (${dateLabel}). Минута движения — и серия продолжится.`;
  } else if (streak >= 7) {
    subject = `Серия ${streak} дней подряд`;
    text = `${name}, сегодня по плану тренировка. Закрой день — серия продолжится.`;
  }
  return { to: record.email, subject, text };
}

async function sweepReminders() {
  if (!mailConfigured()) {
    return;
  }
  const now = new Date();
  for (const record of listUsers()) {
    try {
      const mail = reminderEmailFor(record, now);
      if (!mail) {
        continue;
      }
      const result = await sendTextEmail(mail);
      if (result.sent) {
        ensureReminders(record);
        record.reminders = { ...record.reminders, lastEmailDate: todayOf(record, now) };
        record.updatedAt = new Date().toISOString();
        saveUser(record);
      }
    } catch (error) {
      console.error("напоминание:", record && record.id, error && error.message);
    }
  }
}

server.on("error", (error) => {
  if (error && error.code === "EADDRINUSE") {
    console.error(`Порт ${PORT} уже занят. API уже запущен: http://localhost:${PORT}`);
    process.exit(0);
  }
  console.error(error);
  process.exit(1);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Пользователи: ${USERS_DIR}`);
  console.log(`Auth API: http://localhost:${PORT}`);
  console.log(
    process.env.ADMIN_PASSWORD
      ? "Админка: пароль из keys/.env"
      : "Админка: пароль в keys/admin/BOOTSTRAP.txt"
  );
  sweepStreaks();
  sweepReminders();
  setInterval(sweepStreaks, 15 * 60 * 1000);
  setInterval(sweepReminders, 5 * 60 * 1000);
});
