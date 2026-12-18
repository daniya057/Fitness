import { Platform } from "react-native";

// Field Notes: оливково-графитовый холст, тёплая бумага и янтарный акцент.
export const MONO = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "ui-monospace, SFMono-Regular, Menlo, monospace",
});

const palette = {
  bg: "#121711",
  bgTop: "#181F17",
  panel: "#1E261D",
  panelSoft: "#232C21",
  ink: "#EDE7D6",
  mute: "#B3BCA5",
  faint: "rgba(179,188,165,0.6)",
  accent: "#D89B5C",
  accentSoft: "#EBC9A6",
  bar: "#D89B5C",
  track: "rgba(237,231,214,0.12)",
  orb: "rgba(216, 155, 92, 0.12)",
  orbDeep: "rgba(110, 130, 100, 0.10)",
  pill: "rgba(216,155,92,0.18)",
  fill: "rgba(30, 38, 29, 0.92)",
  line: "rgba(237,231,214,0.16)",
  card: "#1E261D",
  onAccent: "#1A1710",
  danger: "#C97B5A",
};

if (Platform.OS === "web" && typeof document !== "undefined") {
  document.documentElement.style.backgroundColor = palette.bg;
  document.body.style.backgroundColor = palette.bg;
  delete document.documentElement.dataset.theme;
  if (typeof localStorage !== "undefined") {
    localStorage.removeItem("fitness-theme");
  }
}

export function getPalette() {
  return palette;
}
