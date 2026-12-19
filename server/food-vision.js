// Распознавание еды по фото через бесплатный тариф Google AI Studio (Gemini API).
// Ключ живёт только на сервере: keys/.env → GEMINI_API_KEY. Без ключа честно
// отвечаем no_key, клиент предлагает поиск названием.

const MAX_IMAGE_CHARS = 5 * 1024 * 1024;
const MAX_ITEMS = 8;
const TIMEOUT_MS = 28000;
const DEFAULT_MODEL = "gemini-3.5-flash-lite";

const DATA_URL_RE = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;

const MAX_DESCRIPTION_CHARS = 300;

function cleanDescription(value) {
  return String(value || "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_DESCRIPTION_CHARS);
}

function buildPrompt(description) {
  const userNote = cleanDescription(description);
  return [
    "Ты оцениваешь еду на фотографии для дневника калорий. Точность веса порции важнее всего.",
    "Верни строго JSON без пояснений вокруг:",
    '{"items":[{"name":"название блюда по-русски","grams":число,"kcal":число,"protein":число,"fat":число,"carbs":число,"confidence":число от 0 до 1}],"note":"короткая оговорка"}',
    "Описание от пользователя (доверяй ему: состав, количество, вес, размер тарелки):",
    userNote ? `«${userNote}»` : "пользователь описание не дал — ориентируйся только на фото.",
    "Правила:",
    "- items — только видимая еда и напитки, до 6 позиций; если на фото нет еды, items пустой, а в note напиши, что не видно еды.",
    "- Сначала мысленно определи масштаб по предметам на фото: столовая тарелка ~26–28 см, чайная ложка ~5 г, столовая ~15–20 г, ладонь ~100–150 г мяса/рыбы, кулак ~150–200 г гарнира, стакан 250 мл, бутылка 500 мл, упаковка — по этикетке.",
    "- grams — вес съедобной части именно этой порции (без костей, посуды и упаковки). Не занижай и не завышай:",
    "  • полноценная тарелка с гарниром и белком обычно 350–650 г суммарно;",
    "  • гарнир (гречка, рис, макароны, картофель) 150–250 г; мясо/рыба/котлета 120–220 г;",
    "  • суп/борщ 300–400 г; салат 150–250 г; выпечка 80–180 г; один фрукт 120–200 г;",
    "  • напиток 200–500 мл (считай 1 мл ≈ 1 г); яйцо ~50–60 г за штуку.",
    "- Если в описании указан вес, количество штук, «половина», «большая порция» — обязательно используй это как основу для grams (количество × вес одной штуки).",
    "- Если видна упаковка с таблицей КБЖУ, возьми КБЖУ с этикетки. Для сложных блюд разбей мысленно на ингредиенты и посчитай КБЖУ на получившийся вес.",
    "- kcal/protein/fat/carbs — на всю порцию grams, не на 100 г. Проверь: 4×белки + 9×жиры + 4×углеводы ≈ kcal (±15%).",
    "- confidence — насколько уверен в оценке веса и состава: 0.85–0.95 для простых продуктов и упаковок с этикеткой, 0.5–0.75 для сложных блюд, 0.3–0.5 если масштаб или состав непонятны.",
    "- note — одна короткая фраза про оценку (например: «оценка по фото, проверь порцию»); без медицинских советов.",
  ].join("\n");
}

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          grams: { type: "NUMBER" },
          kcal: { type: "NUMBER" },
          protein: { type: "NUMBER" },
          fat: { type: "NUMBER" },
          carbs: { type: "NUMBER" },
          confidence: { type: "NUMBER" },
        },
        required: ["name", "grams", "kcal", "protein", "fat", "carbs", "confidence"],
      },
    },
    note: { type: "STRING" },
  },
  required: ["items", "note"],
};


function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function round1(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

function finitePositive(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function parseImageDataUrl(image) {
  const raw = String(image || "").trim();
  if (!raw) {
    return { status: 400, error: "bad_image", message: "Прикрепи фото" };
  }
  if (raw.length > MAX_IMAGE_CHARS) {
    return { status: 413, error: "too_large", message: "Фото слишком большое — выбери поменьше" };
  }
  const match = raw.match(DATA_URL_RE);
  if (!match) {
    return { status: 400, error: "bad_image", message: "Поддерживаются JPG, PNG, WEBP или GIF" };
  }
  const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const data = match[2].replace(/\s+/g, "");
  if (data.length < 64) {
    return { status: 400, error: "bad_image", message: "Фото не прочиталось" };
  }
  return { mimeType, data };
}

function extractJson(text) {
  const raw = String(text || "").trim();
  if (!raw) {
    return null;
  }
  const fenced = raw.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  try {
    return JSON.parse(fenced);
  } catch {
    // Иногда модель добавляет пару слов вокруг JSON.
  }
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");
  if (start < 0 || end <= start) {
    return null;
  }
  try {
    return JSON.parse(fenced.slice(start, end + 1));
  } catch {
    return null;
  }
}

function sanitizeItem(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const name = String(raw.name || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  if (name.length < 2) {
    return null;
  }
  const grams = clamp(Math.round(finitePositive(raw.grams, 100) || 100), 1, 3000);
  let protein = clamp(round1(finitePositive(raw.protein, 0)), 0, 500);
  let fat = clamp(round1(finitePositive(raw.fat, 0)), 0, 500);
  let carbs = clamp(round1(finitePositive(raw.carbs, 0)), 0, 500);
  let kcal = Math.round(clamp(finitePositive(raw.kcal, 0), 0, 6000));
  if (!kcal && (protein || fat || carbs)) {
    kcal = Math.round(protein * 4 + fat * 9 + carbs * 4);
  }
  if (kcal > 0 && !protein && !fat && !carbs) {
    // Модель не дала БЖУ — оставляем нули, не выдумываем.
    protein = 0;
    fat = 0;
    carbs = 0;
  }
  const confidence = clamp(round1(finitePositive(raw.confidence, 0.65) || 0.65), 0, 1);
  return { name, grams, kcal, protein, fat, carbs, confidence };
}

function sanitizeVisionResult(raw) {
  const itemsRaw = Array.isArray(raw?.items) ? raw.items : [];
  const items = [];
  for (const item of itemsRaw) {
    const clean = sanitizeItem(item);
    if (!clean) {
      continue;
    }
    items.push(clean);
    if (items.length >= MAX_ITEMS) {
      break;
    }
  }
  const noteRaw = String(raw?.note || "").replace(/\s+/g, " ").trim().slice(0, 140);
  const note = noteRaw || (items.length ? "Оценка по фото — проверь вес порции." : "");
  return { items, note };
}

async function recognizeFoodPhoto(image, { description = "", fetchImpl = fetch } = {}) {
  const parsed = parseImageDataUrl(image);
  if (parsed.error) {
    return parsed;
  }
  const key = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  if (!key) {
    return {
      status: 503,
      error: "no_key",
      message: "Фото-разбор не подключён: добавь бесплатный GEMINI_API_KEY в keys/.env на сервере",
    };
  }
  const model = String(process.env.GEMINI_VISION_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null;
  let response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: buildPrompt(description) },
              { inlineData: { mimeType: parsed.mimeType, data: parsed.data } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.15,
          maxOutputTokens: 1400,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
      signal: controller?.signal,
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      return { status: 504, error: "timeout", message: "Распознавание задумалось. Попробуй ещё раз или впиши вручную." };
    }
    return { status: 502, error: "network", message: "Сервис распознавания недоступен. Попробуй позже." };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const apiMessage = String(data?.error?.message || "").slice(0, 180);
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      return {
        status: 502,
        error: "key",
        message: "Ключ Gemini не подошёл или закончился бесплатный лимит",
      };
    }
    if (response.status === 429) {
      return {
        status: 429,
        error: "quota",
        message: "Бесплатный лимит Gemini на сегодня исчерпан. Попробуй позже или впиши вручную.",
      };
    }
    console.error("food vision:", response.status, apiMessage);
    return { status: 502, error: "provider", message: "Сервис распознавания не ответил. Попробуй ещё раз." };
  }
  const text = (data?.candidates?.[0]?.content?.parts || [])
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .join("")
  const parsedJson = extractJson(text);
  if (!parsedJson) {
    return { status: 502, error: "parse", message: "Не получилось разобрать ответ. Попробуй другое фото." };
  }
  const result = sanitizeVisionResult(parsedJson);
  if (!result.items.length && !result.note) {
    result.note = "На фото не видно еды — попробуй снять ближе.";
  }
  return { provider: "gemini", model, ...result };
}

module.exports = {
  parseImageDataUrl,
  buildPrompt,
  cleanDescription,
  extractJson,
  sanitizeVisionResult,
  recognizeFoodPhoto,
  MAX_IMAGE_CHARS,
};
