import { useRef } from "react";
import { Platform, Pressable } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { lightTap } from "../lib/haptics";

const phoneWeb =
  Platform.OS === "web" &&
  typeof navigator !== "undefined" &&
  /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

export function SoftPress({ children, onPress, className, disabled, style, sheen = true, ...rest }) {
  const scale = useSharedValue(1);
  const sweep = useSharedValue(-1.2);
  const lastPress = useRef(0);

  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  // Внутренний слой повторяет раскладку кнопки: иначе flex-row/justify-between
  // остаются на внешнем Pressable и содержимое складывается колонкой.
  const tokens = String(className || "").split(/\s+/);
  const innerLayout = {
    ...(tokens.includes("flex-row") ? { flexDirection: "row", width: "100%" } : null),
    ...(tokens.includes("flex-1") ? { flex: 1 } : null),
    ...(tokens.includes("items-start") ? { alignItems: "flex-start" } : null),
    ...(tokens.includes("items-end") ? { alignItems: "flex-end" } : null),
    ...(tokens.includes("items-center") ? { alignItems: "center" } : null),
    ...(tokens.includes("justify-start") ? { justifyContent: "flex-start" } : null),
    ...(tokens.includes("justify-end") ? { justifyContent: "flex-end" } : null),
    ...(tokens.includes("justify-between") ? { justifyContent: "space-between" } : null),
    ...(tokens.includes("justify-center") ? { justifyContent: "center" } : null),
  };

  const sheenStyle = useAnimatedStyle(() => ({
    opacity: sweep.value > -1 && sweep.value < 1.35 ? 0.55 : 0,
    transform: [{ translateX: sweep.value * 160 }, { rotate: "18deg" }],
  }));

  const handlePress = () => {
    if (disabled) {
      return;
    }
    const now = Date.now();
    if (now - lastPress.current < 180) {
      return;
    }
    lastPress.current = now;
    lightTap();
    scale.value = withSequence(
      withTiming(0.97, { duration: 80, easing: Easing.out(Easing.quad) }),
      withSpring(1, { damping: 16, stiffness: 260 })
    );
    if (sheen) {
      sweep.value = -1.2;
      sweep.value = withTiming(1.45, { duration: 480, easing: Easing.out(Easing.cubic) });
    }
    if (onPress) {
      onPress();
    }
  };

  return (
    <Pressable
      {...rest}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      onPress={handlePress}
      disabled={disabled}
      className={className}
      style={[
        {
          position: "relative",
          overflow: "hidden",
          justifyContent: "center",
          alignItems: "center",
          opacity: disabled ? 0.5 : 1,
          ...(Platform.OS === "web" ? { cursor: disabled ? "default" : "pointer" } : null),
        },
        style,
        sheen && !phoneWeb ? { overflow: "hidden" } : null,
      ]}
    >
      <Animated.View style={[animated, { alignItems: "center", justifyContent: "center" }, innerLayout]}>
        {children}
      </Animated.View>
      {sheen ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              top: -40,
              bottom: -40,
              width: 28,
              backgroundColor: "rgba(237,231,214,0.34)",
            },
            sheenStyle,
          ]}
        />
      ) : null}
    </Pressable>
  );
}
