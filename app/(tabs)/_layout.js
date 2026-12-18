import { Pressable, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Slot, usePathname, useRouter } from "expo-router";
import { Dumbbell, Home, User, Users, Utensils } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEffect } from "react";
import Animated from "react-native-reanimated";
import { lightTap } from "../../src/lib/haptics";
import { AmbientWash, screenEnter } from "../../src/ui/Glass";
import { getPalette } from "../../src/ui/theme";
import { lockPortrait, unlockPortrait } from "../../src/ui/orientationLock";
import { ShieldNotice } from "../../src/features/streaks/ShieldNotice";

const TABS = [
  { href: "/", label: "Главная", Icon: Home, match: (path) => path === "/" },
  { href: "/workouts", label: "Тренировки", Icon: Dumbbell, match: (path) => path.startsWith("/workouts") },
  { href: "/friends", label: "Друзья", Icon: Users, match: (path) => path.startsWith("/friends") },
  { href: "/calories", label: "Калории", Icon: Utensils, match: (path) => path.startsWith("/calories") },
  { href: "/profile", label: "Профиль", Icon: User, match: (path) => path.startsWith("/profile") },
];

const BAR_BG = "#111710";
const INK = "#EDE7D6";

export default function TabsLayout() {
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const palette = getPalette();

  useEffect(() => {
    lockPortrait()?.catch?.(() => {});
    return () => {
      unlockPortrait()?.catch?.(() => {});
    };
  }, []);

  return (
    <View className="flex-1" style={{ backgroundColor: palette.bg, overflow: "hidden" }}>
      <StatusBar style="light" />
      <AmbientWash />
      <View className="flex-1" style={{ minHeight: 0 }}>
        <Animated.View key={pathname} entering={screenEnter} style={{ flex: 1, minHeight: 0 }}>
          <Slot />
        </Animated.View>
      </View>
      <View
        className="flex-row items-stretch"
        style={{
          flexShrink: 0,
          zIndex: 1,
          backgroundColor: BAR_BG,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: "rgba(237,231,214,0.13)",
          paddingHorizontal: 4,
          paddingBottom: Math.max(insets.bottom, 8),
          height: 62 + Math.max(insets.bottom, 8),
        }}
      >
        {TABS.map((tab) => {
          const active = tab.match(pathname);
          return (
            <Pressable
              key={tab.href}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tab.label}
              className="relative flex-1 items-center justify-center"
              style={{ minHeight: 52 }}
              onPress={() => {
                lightTap();
                router.replace(tab.href);
              }}
            >
              {active ? (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: -1,
                    left: 10,
                    right: 10,
                    height: 2,
                    backgroundColor: palette.accent,
                  }}
                />
              ) : null}
              <tab.Icon
                size={21}
                color={active ? palette.accent : "rgba(179,188,165,0.62)"}
                strokeWidth={active ? 2 : 1.8}
              />
              {/* Подпись есть всегда, чтобы высота бара не прыгала между экранами. */}
              <Text
                className="mt-1 text-[11px] font-bold leading-[12px]"
                numberOfLines={1}
                style={{ color: active ? INK : "rgba(179,188,165,0.62)", opacity: active ? 1 : 0 }}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <ShieldNotice />
    </View>
  );
}
