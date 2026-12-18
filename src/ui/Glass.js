import { useEffect } from "react";
import { Platform, View } from "react-native";
import { getPalette } from "./theme";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";

export const GLASS_BG = "#121711";

function onPhone() {
  if (Platform.OS === "ios" || Platform.OS === "android") {
    return true;
  }
  if (typeof navigator === "undefined") {
    return false;
  }
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
}

// Плоская панель Field Notes: тёплая бумага на оливковом холсте, без стеклянной мути.
export function glassStyle(extra) {
  const input = extra || {};
  const variant = input.variant === "fill" ? "fill" : "material";
  const rest = { ...input };
  delete rest.variant;
  delete rest.lens;

  const tone = getPalette();
  const radius = Number(rest.borderRadius);
  const thick = variant === "material" && (Number.isFinite(radius) ? radius >= 20 : true);

  const base =
    variant === "fill"
      ? {
          backgroundColor: tone.fill,
          borderWidth: 1,
          borderColor: tone.line,
        }
      : {
          backgroundColor: tone.panel,
          borderWidth: 1,
          borderColor: tone.line,
          ...(Platform.OS === "web"
            ? {
                backgroundImage: "linear-gradient(180deg, rgba(37, 47, 36, 0.98), rgba(29, 38, 28, 0.98))",
                boxShadow: thick ? "0 14px 30px rgba(0,0,0,0.22)" : "0 8px 18px rgba(0,0,0,0.16)",
              }
            : {
                backgroundColor: tone.panel,
                borderColor: tone.line,
                shadowColor: "#000000",
                shadowOpacity: 0.32,
                shadowRadius: thick ? 18 : 10,
                shadowOffset: { width: 0, height: thick ? 12 : 6 },
                elevation: thick ? 6 : 3,
              }),
        };

  return { ...base, ...rest };
}

function Glow() {
  const opacity = useSharedValue(0.18);
  const native = Platform.OS !== "web";

  useEffect(() => {
    opacity.value = withRepeat(withTiming(0.34, { duration: 2800, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [opacity]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: "absolute", top: -42, alignSelf: "center", width: 240, height: 240 }, style]}
    >
      {native ? (
        // На телефоне нет CSS blur — мягкий ореол из вложенных кругов.
        [1, 0.78, 0.56, 0.34].map((k) => (
          <View
            key={k}
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 120 - 120 * k,
              left: 120 - 120 * k,
              width: 240 * k,
              height: 240 * k,
              borderRadius: 120 * k,
              backgroundColor: "rgba(216, 155, 92, 0.16)",
              opacity: k === 1 ? 0.28 : 0.44,
            }}
          />
        ))
      ) : (
        <View
          pointerEvents="none"
          style={{
            flex: 1,
            borderRadius: 120,
            backgroundColor: "rgba(216, 155, 92, 0.13)",
            filter: "blur(38px)",
          }}
        />
      )}
    </Animated.View>
  );
}

export function AccentGlow({ size = 120, pulse = false, color = "rgba(216,155,92,0.20)" }) {
  const opacity = useSharedValue(pulse ? 0.62 : 1);

  useEffect(() => {
    if (!pulse) {
      return;
    }
    opacity.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [pulse, opacity]);

  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          top: "50%",
          left: "50%",
          width: size,
          height: size,
          marginTop: -size / 2,
          marginLeft: -size / 2,
          borderRadius: size / 2,
          backgroundColor: color,
          ...(Platform.OS === "web"
            ? {
                filter: "blur(20px)",
                boxShadow: `0 0 ${Math.round(size * 0.32)}px ${Math.round(size * 0.08)}px ${color}`,
              }
            : {
                shadowColor: getPalette().accent,
                shadowOpacity: 0.7,
                shadowRadius: Math.round(size * 0.32),
                shadowOffset: { width: 0, height: 0 },
                elevation: 4,
              }),
        },
        fade,
      ]}
    />
  );
}

export function GlassPanel({ children, style, delay = 0, glow = false }) {
  return (
    <Animated.View
      entering={
        onPhone()
          ? FadeIn.duration(380).delay(delay)
          : FadeInDown.duration(520).delay(delay).springify().damping(18).stiffness(150)
      }
      style={[glassStyle({ borderRadius: 16 }), style]}
    >
      {glow ? <Glow /> : null}
      {children}
    </Animated.View>
  );
}

const WASH_RINGS = [1, 0.84, 0.68, 0.52, 0.36];

function WashBlob({ size, color, blur, style, position }) {
  const native = Platform.OS !== "web";
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", width: size, height: size }, position, style]}>
      {native ? (
        // Без CSS blur на телефоне рисуем мягкий переход из вложенных полупрозрачных кругов.
        WASH_RINGS.map((k) => (
          <View
            key={k}
            pointerEvents="none"
            style={{
              position: "absolute",
              top: (size * (1 - k)) / 2,
              left: (size * (1 - k)) / 2,
              width: size * k,
              height: size * k,
              borderRadius: (size * k) / 2,
              backgroundColor: color,
              opacity: 0.42,
            }}
          />
        ))
      ) : (
        <View
          pointerEvents="none"
          style={{ flex: 1, borderRadius: size / 2, backgroundColor: color, filter: `blur(${blur}px)` }}
        />
      )}
    </Animated.View>
  );
}

export function AmbientWash() {
  const drift = useSharedValue(0);

  useEffect(() => {
    drift.value = withRepeat(withTiming(1, { duration: 11000, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [drift]);

  const left = useAnimatedStyle(() => ({
    opacity: 0.32 + drift.value * 0.22,
    transform: [{ translateX: -12 + drift.value * 28 }, { translateY: drift.value * 22 }],
  }));
  const right = useAnimatedStyle(() => ({
    opacity: 0.24 + (1 - drift.value) * 0.2,
    transform: [{ translateX: 10 - drift.value * 22 }, { translateY: -drift.value * 16 }],
  }));

  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
      <WashBlob size={300} color={getPalette().orb} blur={30} position={{ top: -100, right: -70 }} style={right} />
      <WashBlob size={260} color={getPalette().orbDeep} blur={38} position={{ top: 320, left: -90 }} style={left} />
    </View>
  );
}

export function screenEnter() {
  "worklet";
  return {
    initialValues: {
      opacity: 0,
    },
    animations: {
      opacity: withTiming(1, { duration: 380, easing: Easing.out(Easing.cubic) }),
    },
  };
}

export function movePill(shared, next) {
  shared.value = withSpring(next, { damping: 18, stiffness: 190, mass: 0.7 });
}
