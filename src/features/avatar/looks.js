import { Camera, Dumbbell, Footprints, Medal, Moon, Sparkles, Sun, User, Utensils } from "lucide-react-native";
import { earnedSet } from "../achievements/catalog";

export const DEFAULT_FACE = "user";
export const DEFAULT_RING = "mint";

export const FACES = [
  { id: "user", need: null, title: "Свой", blurb: "Обычный значок", Icon: User, ink: "#D89B5C" },
  { id: "photo", need: null, title: "Фото", blurb: "Своё фото из галереи", Icon: Camera, ink: "#D89B5C" },
  { id: "first", need: "first", title: "Первый шаг", blurb: "За первую засчитанную тренировку", Icon: Medal, ink: "#EBC9A6" },
  { id: "kindStrength", need: "kindStrength", title: "Силовая", blurb: "За силовую тренировку", Icon: Dumbbell, ink: "#EDE7D6" },
  { id: "kindWalk", need: "kindWalk", title: "Прогулка", blurb: "За прогулку", Icon: Footprints, ink: "#A8B58F" },
  { id: "warmupMorning", need: "warmupMorning", title: "Утро", blurb: "За утреннюю разминку", Icon: Sun, ink: "#EBC9A6" },
  { id: "warmupEvening", need: "warmupEvening", title: "Вечер", blurb: "За вечернюю разминку", Icon: Moon, ink: "#C4B08C" },
  { id: "fuel", need: "fuel", title: "Тарелка", blurb: "За запись еды", Icon: Utensils, ink: "#9FB08A" },
];

export const RINGS = [
  { id: "mint", need: null, title: "Основа", blurb: "Базовая рамка", color: "transparent", width: 0, glow: null, layers: [] },
  { id: "streak3", need: "streak3", title: "3 дня", blurb: "Серия 3 дня подряд", color: "#9AA38E", width: 3, glow: "rgba(154,163,142,0.35)", layers: ["#9AA38E"] },
  { id: "streak7", need: "streak7", title: "Неделя", blurb: "Серия 7 дней подряд", color: "#D89B5C", width: 3, glow: "rgba(216,155,92,0.35)", layers: ["#D89B5C"] },
  { id: "streak30", need: "streak30", title: "Месяц", blurb: "Серия 30 дней подряд", color: "#EBC9A6", width: 4, glow: "rgba(235,201,166,0.4)", layers: ["#EBC9A6"] },
  { id: "shield", need: "shield", title: "Щит", blurb: "14 дней подряд, щит не списан", color: "#9AA38E", width: 3, glow: "rgba(154,163,142,0.35)", layers: ["#9AA38E"] },
  { id: "shieldSave", need: "shieldSave", title: "Спасён щитом", blurb: "Тренировка в день, когда щит спас серию", color: "#D89B5C", width: 4, glow: "rgba(216,155,92,0.45)", layers: ["#D89B5C"] },
  { id: "dailyDay", need: "dailyDay", title: "Все задания", blurb: "Закрой все задания одного дня", color: "#D89B5C", width: 2, glow: "rgba(216,155,92,0.35)", layers: ["#D89B5C", "rgba(237,231,214,0.35)"] },
  { id: "warmupDay", need: "warmupDay", title: "Утро и вечер", blurb: "Обе разминки в один день", color: "#EBC9A6", width: 3, glow: "rgba(235,201,166,0.35)", layers: ["#EBC9A6", "#D89B5C"] },
  { id: "allKinds", need: "allKinds", title: "Все типы", blurb: "Все шесть типов тренировок", color: "#9AA38E", width: 2, glow: "rgba(154,163,142,0.3)", layers: ["#9AA38E", "#D89B5C", "#EDE7D6"] },
  { id: "hundred", need: "hundred", title: "100 дней", blurb: "Серия 100 дней подряд", color: "#EBC9A6", width: 4, glow: "rgba(235,201,166,0.5)", layers: ["#EBC9A6"], sparkle: true },
];

const FACE_MAP = Object.fromEntries(FACES.map((item) => [item.id, item]));
const RING_MAP = Object.fromEntries(RINGS.map((item) => [item.id, item]));

export function faceOf(id) {
  return FACE_MAP[id] || FACE_MAP[DEFAULT_FACE];
}

export function ringOf(id) {
  return RING_MAP[id] || RING_MAP[DEFAULT_RING];
}

export function wornLook(user) {
  return {
    face: faceOf(user?.avatarFace),
    ring: ringOf(user?.avatarRing),
  };
}

export function isUnlocked(user, item) {
  if (!item?.need) {
    return true;
  }
  return earnedSet(user).has(item.need);
}
