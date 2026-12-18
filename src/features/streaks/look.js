import { Flame } from "lucide-react-native";

function daysWord(count) {
  const n = Math.abs(Math.round(Number(count) || 0));
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (n === 0) {
    return "дней";
  }
  if (mod100 >= 11 && mod100 <= 14) {
    return "дней подряд";
  }
  if (mod10 === 1) {
    return "день подряд";
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return "дня подряд";
  }
  return "дней подряд";
}

export const FLAME_INK = "#D89B5C";
export const FLAME_GLOW = "rgba(216, 155, 92, 0.5)";

function stage(card, ink, mute, flame, glow, iconBg, chip, radius, accent) {
  return {
    card,
    ink,
    mute,
    flame,
    glow,
    iconBg,
    chip,
    Icon: Flame,
    fillIcon: true,
    radius,
    accent,
  };
}

// Field Notes: тёплая бумага, олива и янтарь — стадии различаются оттенком и силой свечения.
const STAGES = {
  0: stage("#1E261D", "#EDE7D6", "#9AA38E", "#9AA38E", "rgba(154, 163, 142, 0.32)", "#232C21", "#1E261D", 10, "#9AA38E"),
  1: stage("#1E261D", "#EDE7D6", "#9AA38E", "#D89B5C", FLAME_GLOW, "#232C21", "#1E261D", 10, "#D89B5C"),
  3: stage("#26301F", "#EDE7D6", "#9AA38E", "#D89B5C", "rgba(216, 155, 92, 0.6)", "#2D3724", "#26301F", 10, "#D89B5C"),
  10: stage("#2E2618", "#EDE7D6", "#EBC9A6", "#EBC9A6", "rgba(235, 201, 166, 0.62)", "#3A2F1D", "#2E2618", 10, "#EBC9A6"),
  20: stage("#3A2F1D", "#EDE7D6", "#EBC9A6", "#D89B5C", "rgba(216, 155, 92, 0.7)", "#463823", "#3A2F1D", 10, "#D89B5C"),
  100: stage("#45361F", "#EDE7D6", "#EBC9A6", "#EBC9A6", "rgba(235, 201, 166, 0.8)", "#523F24", "#45361F", 10, "#EBC9A6"),
};

export function lookOfStreak(raw) {
  const days = Math.max(0, Math.round(Number(raw) || 0));
  const key = days >= 100 ? 100 : days >= 20 ? 20 : days >= 10 ? 10 : days >= 3 ? 3 : days >= 1 ? 1 : 0;
  const pack = STAGES[key];
  return {
    days,
    stage: key,
    unit: daysWord(days),
    ...pack,
  };
}
