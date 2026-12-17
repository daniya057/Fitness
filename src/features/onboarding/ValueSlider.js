import { useMemo, useRef, useState } from "react";
import { PanResponder, Text, View } from "react-native";
import { lightTap } from "../../lib/haptics";
import { getPalette } from "../../ui/theme";

export function ValueSlider({ label, value, min, max, step, unit, onChange, bare = false, glass = false }) {
  const [width, setWidth] = useState(1);
  const lastHaptic = useRef(0);
  const live = useRef({});
  live.current = { width, min, max, step, value, onChange };
  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min || 1)));

  const applyX = (x) => {
    const s = live.current;
    const t = Math.max(0, Math.min(1, x / (s.width || 1)));
    const raw = s.min + t * (s.max - s.min);
    const snapped = Math.round(raw / s.step) * s.step;
    const next = Math.max(s.min, Math.min(s.max, Number(snapped.toFixed(1))));
    if (next !== s.value) {
      const now = Date.now();
      if (now - lastHaptic.current > 90) {
        lastHaptic.current = now;
        lightTap();
      }
      s.onChange(next);
    }
  };
  const applyRef = useRef(applyX);
  applyRef.current = applyX;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // Вертикальный скролл страницы должен забирать жест себе.
        onPanResponderTerminationRequest: () => true,
        onShouldBlockNativeResponder: () => false,
        onPanResponderGrant: (event) => applyRef.current(event.nativeEvent.locationX),
        onPanResponderMove: (event) => applyRef.current(event.nativeEvent.locationX),
      }),
    []
  );

  const pretty = Number.isInteger(step) ? String(Math.round(value)) : value.toFixed(1);

  return (
    <View className={bare ? "" : "mb-6"}>
      {bare ? null : (
        <View className="mb-2 flex-row items-end justify-between">
          <Text className={`text-[13px] font-medium ${glass ? "text-white/55" : "text-mute"}`}>{label}</Text>
          <Text className={`text-[22px] font-semibold ${glass ? "text-white" : "text-ink"}`}>
            {pretty} <Text className={`text-[13px] font-normal ${glass ? "text-white/55" : "text-mute"}`}>{unit}</Text>
          </Text>
        </View>
      )}
      <View className="h-10 justify-center" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        <View
          pointerEvents="none"
          className={`h-[8px] overflow-hidden rounded-full ${glass ? "" : "bg-card"}`}
          style={glass ? { backgroundColor: "rgba(255,255,255,0.12)" } : undefined}
        >
          <View className="h-full rounded-full bg-accent" style={{ width: `${ratio * 100}%`, backgroundColor: glass ? getPalette().bar : undefined }} />
        </View>
        <View
          pointerEvents="none"
          className={`absolute h-6 w-6 rounded-full border-2 border-accent ${glass ? "" : "bg-canvas"}`}
          style={{ left: Math.max(0, ratio * width - 12), backgroundColor: glass ? getPalette().bg : undefined, borderColor: glass ? getPalette().bar : undefined }}
        />
        {/* Прозрачный слой поверх: координаты касания всегда считаются от всего ползунка. */}
        <View className="absolute inset-0" {...pan.panHandlers} />
      </View>
    </View>
  );
}
