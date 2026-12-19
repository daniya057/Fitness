import { useEffect, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { ArrowRight, Check, ChevronRight, Shield, Sun, Sunset } from "lucide-react-native";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { lightTap } from "../../lib/haptics";
import { GlassPanel, glassStyle } from "../../ui/Glass";
import { getPalette, MONO } from "../../ui/theme";
import { useDayCountdown } from "./useDayCountdown";
import { useAuth } from "../auth/AuthContext";
import { sumLog, utcDay } from "../calories/foods";
import { dailyKcalTarget } from "../calories/target";
import { AchievementPlaque } from "../achievements/plaque";
import { ProfileChip } from "../avatar/ProfileChip";
import { NudgeBanner } from "../friends/NudgeBanner";
import { HomeCheckins } from "../checkins/HomeCheckins";
import { ReminderCard } from "../reminders/ReminderCard";
import { PlanTuneCard } from "../onboarding/PlanTune";
import { TodayPlanCard } from "../checkins/WeekPlan";
import { todayPlanItem } from "../checkins/recommend";
import { sessionById, sessionForUser, warmupSessions } from "../workouts/catalog";
import { activityDaySet } from "../workouts/WorkoutCalendar";
import { useSession } from "../workouts/sessionStore";
import { localHour, zoneOf } from "../../lib/day";

const ACCENT = "#D89B5C";
const SOFT = "#EBC9A6";
const SAGE = "#B3BCA5";
const CREAM = "#EDE7D6";
const INK = "#1A1710";
const WEB = Platform.OS === "web";
const WEEK_LABELS = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"];

function freezeWord(count) {
  const n = Math.abs(Math.round(Number(count) || 0));
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 14) {
    return "щитов";
  }
  if (mod10 === 1) {
    return "щит";
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return "щита";
  }
  return "щитов";
}

function dayWord(count) {
  const n = Math.abs(Math.round(Number(count) || 0));
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 14) {
    return "дней";
  }
  if (mod10 === 1) {
    return "день";
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return "дня";
  }
  return "дней";
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function mondayIndex(jsDay) {
  return (jsDay + 6) % 7;
}

function weekOf(today, done) {
  const todayDate = new Date(`${today}T00:00:00.000Z`);
  const back = mondayIndex(todayDate.getUTCDay());
  const list = [];
  for (let i = 0; i < 7; i += 1) {
    const date = new Date(todayDate);
    date.setUTCDate(todayDate.getUTCDate() - back + i);
    const iso = date.toISOString().slice(0, 10);
    list.push({
      iso,
      day: date.getUTCDate(),
      label: WEEK_LABELS[i],
      done: done.has(iso) && iso !== today,
      current: iso === today,
    });
  }
  return list;
}

function dateEyebrow(today) {
  const [year, month, day] = String(today || "").split("-");
  if (!year || !month || !day) {
    return "АРЕНА";
  }
  return `АРЕНА · ${day}.${month}.${year.slice(2)}`;
}

// Тёплый янтарный отсвет в правом верхнем углу, как на бумажной странице.
function Wash() {
  if (!WEB) {
    return null;
  }
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundImage:
          "radial-gradient(300px 240px at 100% 0%, rgba(216,155,92,0.12), transparent 70%), linear-gradient(180deg, #181F17 0%, #121711 100%)",
      }}
    />
  );
}

function StatCell({ label, value, divider = false }) {
  return (
    <View
      className="flex-1 items-center"
      style={divider ? { borderLeftWidth: 1, borderLeftColor: "rgba(237,231,214,0.10)" } : null}
    >
      <Text className="text-[24px] font-bold tabular-nums text-cream">{value}</Text>
      <Text className="mt-0.5 text-[12.5px] text-sage">{label}</Text>
    </View>
  );
}

function weightProgress(weight) {
  const start = Number(weight?.start);
  const current = Number(weight?.current);
  const goal = Number(weight?.goal);
  if (![start, current, goal].every(Number.isFinite)) {
    return 0;
  }
  const total = goal - start;
  if (total === 0) {
    return current === goal ? 1 : 0;
  }
  return Math.max(0, Math.min(1, (current - start) / total));
}

function WeightFill({ progress }) {
  const [width, setWidth] = useState(0);
  const scale = useSharedValue(0);

  useEffect(() => {
    scale.value = withTiming(Math.max(0, Math.min(1, progress)), { duration: 900, easing: Easing.out(Easing.cubic) });
  }, [progress, scale]);

  // Сдвигаем полосу влево внутри обрезающего контейнера: работает и в вебе, и на телефоне.
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: -(1 - scale.value) * width }],
  }));

  return (
    <View style={{ height: "100%", width: "100%" }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Animated.View
        style={[
          {
            height: "100%",
            width: "100%",
            borderRadius: 4,
            backgroundColor: getPalette().bar,
          },
          style,
        ]}
      />
    </View>
  );
}

function Ruler({ days }) {
  return (
    <View
      className="mt-2 flex-row"
      style={{ borderTopWidth: 1, borderTopColor: "rgba(237,231,214,0.13)" }}
    >
      {days.map((item) => (
        <View
          key={item.iso}
          className="flex-1 items-center"
          style={{
            paddingTop: 7,
            paddingBottom: 2,
            borderLeftWidth: item.label === "ПН" ? 0 : 1,
            borderLeftColor: "rgba(237,231,214,0.07)",
          }}
        >
          <View
            style={{
              height: 4,
              marginHorizontal: 3,
              marginBottom: 6,
              alignSelf: "stretch",
              borderRadius: 1,
              backgroundColor: item.current ? "transparent" : item.done ? ACCENT : "rgba(237,231,214,0.12)",
              ...(item.current
                ? WEB
                  ? { boxShadow: "inset 0 0 0 1px rgba(237,231,214,0.6)" }
                  : { borderWidth: 1, borderColor: "rgba(237,231,214,0.6)" }
                : null),
            }}
          />
          <Text
            style={{
              fontFamily: MONO,
              fontSize: 12.5,
              fontWeight: "600",
              color: item.current ? CREAM : "rgba(237,231,214,0.82)",
              fontVariant: ["tabular-nums"],
            }}
          >
            {pad(item.day)}
          </Text>
          <Text
            style={{
              marginTop: 2,
              fontFamily: MONO,
              fontSize: 11,
              fontWeight: "600",
              letterSpacing: 0.5,
              color: item.current ? SAGE : "rgba(179,188,165,0.92)",
            }}
          >
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

export default function ArenaScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const palette = getPalette();
  const openRaw = useSession((state) => state.open);
  const openSession = (session) => openRaw(sessionForUser(session, user));
  const day = useDayCountdown();
  const streak = user?.streak || 0;
  const freezesLeft = Number(user?.freezesLeft) || 0;
  const weight = user?.weight || { start: 70, current: 70, goal: 70 };
  const dailyTasks = Array.isArray(user?.daily?.tasks) ? user.daily.tasks : [];
  const dailyDone = new Set(Array.isArray(user?.daily?.done) ? user.daily.done : []);
  const todaySessions = new Set(Array.isArray(user?.todaySessions) ? user.todaySessions : []);
  const warmups = warmupSessions();
  const toGoal = weightProgress(weight);
  const taskTotal = dailyTasks.length || 3;
  const today = utcDay();
  const planItem = todayPlanItem(user);
  const restDay = Boolean(planItem?.rest);
  const hideDailies = Boolean(planItem?.session && !planItem?.rest);
  const eveningOpen = localHour(zoneOf(user)) >= 18 && user?.lastActivityDate !== today;
  const eaten = useMemo(() => {
    const items = user?.fuelLog?.date === today ? user.fuelLog.items || [] : [];
    return sumLog(items).kcal;
  }, [user, today]);
  const target = useMemo(() => dailyKcalTarget(user), [user]);
  const weekDays = useMemo(() => weekOf(today, activityDaySet(user)), [today, user]);

  const openTask = (task) => {
    lightTap();
    const session = sessionById(task?.sessionId);
    if (session) {
      openSession(session);
    }
    router.replace("/workouts");
  };

  const openWarmup = (session) => {
    lightTap();
    if (session) {
      openSession(session);
    }
    router.replace("/workouts");
  };

  const openCalories = () => {
    lightTap();
    router.replace("/calories");
  };

  const openRewards = () => {
    lightTap();
    router.replace("/rewards");
  };

  return (
    <View className="flex-1" style={{ paddingTop: insets.top, backgroundColor: palette.bg }}>
      <StatusBar style="light" />
      <Wash />
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="mb-3 flex-row items-start justify-between pt-2">
          <View className="min-w-0 flex-1 pr-3">
            <Text
              className="text-[11px] font-semibold"
              style={{ fontFamily: MONO, letterSpacing: 1.2, color: SAGE }}
              numberOfLines={1}
            >
              {dateEyebrow(today)}
            </Text>
            <Text
              className="mt-1 text-[28px] font-semibold leading-[34px] text-cream"
              style={{ letterSpacing: -0.5 }}
              numberOfLines={1}
            >
              Дней подряд
            </Text>
          </View>
          <ProfileChip />
        </View>

        <GlassPanel
          delay={0}
          style={{
            borderRadius: 14,
            borderLeftWidth: 3,
            borderLeftColor: ACCENT,
            paddingTop: 13,
            paddingBottom: 12,
            paddingLeft: 15,
            paddingRight: 14,
            overflow: "hidden",
          }}
        >
          <View className="flex-row items-center justify-between">
            <Text
              className="text-[11px] font-semibold"
              style={{ fontFamily: MONO, letterSpacing: 1.4, color: ACCENT }}
            >
              СЕРИЯ
            </Text>
            <View
              className="flex-row items-center"
              style={{
                borderRadius: 9,
                borderWidth: 1,
                borderColor: "rgba(216,155,92,0.42)",
                paddingHorizontal: 8,
                paddingVertical: 4,
              }}
            >
              <Shield size={12} color={ACCENT} strokeWidth={2} />
              <Text
                className="ml-1.5 text-[12px] font-semibold"
                style={{ color: SOFT }}
              >
                {freezesLeft} {freezeWord(freezesLeft)}
              </Text>
            </View>
          </View>

          <View className="mt-0.5 flex-row items-baseline">
            <Text
              className="text-[72px] font-bold text-cream"
              style={{ lineHeight: 76, letterSpacing: -2.5, fontVariant: ["tabular-nums"] }}
            >
              {streak}
            </Text>
            <Text className="ml-2 text-[16px] font-semibold text-sage">{dayWord(streak)}</Text>
          </View>

          <Ruler days={weekDays} />

          <Text className="mt-2 text-[13.5px] leading-[17px] text-sage">
            {streak === 0
              ? "Закрой сегодня — будет 1. Щит спасёт, если день выпадет."
              : `Закрой сегодня — будет ${streak + 1}. Щит спасёт, если день выпадет.`}
          </Text>
        </GlassPanel>

        <TodayPlanCard
          user={user}
          onOpen={(session) => {
            openSession(session);
            router.replace("/workouts");
          }}
        />

        <ReminderCard />

        <View className="mt-1">
          <NudgeBanner />
          <PlanTuneCard />
        </View>

        <HomeCheckins />

        {warmups.length > 0 && !restDay ? (
          <View className="mt-5">
            <Text
              className="text-[11px] font-semibold"
              style={{ fontFamily: MONO, letterSpacing: 1.8, color: ACCENT }}
            >
              1 МИНУТА
            </Text>
            <Text className="mt-0.5 text-[16px] font-semibold text-cream">Разминка</Text>
            <View className="mt-3 flex-row gap-2">
              {warmups.map((item) => {
                const on = todaySessions.has(item.id);
                const evening = item.id === "warmup-evening";
                const Icon = evening ? Sunset : Sun;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => openWarmup(item)}
                    className="flex-1 rounded-[11px] px-3 py-3.5"
                    style={glassStyle({
                      variant: "fill",
                      borderRadius: 11,
                      backgroundColor: on ? "rgba(216,155,92,0.16)" : undefined,
                      borderColor: on ? "rgba(216,155,92,0.45)" : undefined,
                    })}
                  >
                    <Icon size={18} color={on ? ACCENT : "rgba(237,231,214,0.72)"} strokeWidth={1.9} />
                    <Text className="mt-2 text-[14px] font-semibold text-cream">{evening ? "Вечер" : "Утро"}</Text>
                    <Text className="mt-0.5 text-[12px] text-sage">{on ? "уже сегодня" : "1 мин"}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <Pressable
          onPress={openCalories}
          className="mt-5 flex-row rounded-[14px] px-4 py-4"
          style={glassStyle({ borderRadius: 14 })}
        >
          <StatCell label="Цель, ккал" value={target.kcal} />
          <StatCell label="Съедено" value={eaten} divider />
        </Pressable>

        {hideDailies ? (
          <Text className="mt-5 text-center text-[13px] leading-4 text-sage">
            Сегодня один список: карточка плана выше. {user?.daily?.shieldGranted ? "Щит за сегодня уже есть." : "Закроешь план — будет щит."}
          </Text>
        ) : (
          <View className="mt-4 rounded-[14px] px-4 pb-0.5 pt-3" style={glassStyle({ borderRadius: 14 })}>
            <View className="flex-row items-baseline justify-between">
              <Text className="text-[15px] font-semibold text-cream">Задания дня</Text>
              <Text
                className="text-[13px]"
                style={{ fontFamily: MONO, color: SAGE, fontVariant: ["tabular-nums"] }}
              >
                {dailyDone.size} / {taskTotal}
              </Text>
            </View>
            <View
              className="mt-2"
              style={{ borderTopWidth: 1, borderTopColor: "rgba(237,231,214,0.13)" }}
            >
              {dailyTasks.map((task, index) => {
                const on = dailyDone.has(task.id);
                return (
                  <Pressable
                    key={task.id}
                    onPress={() => openTask(task)}
                    className="flex-row items-center py-2.5"
                    style={{
                      minHeight: 50,
                      borderBottomWidth: index === dailyTasks.length - 1 ? 0 : 1,
                      borderBottomColor: "rgba(237,231,214,0.09)",
                    }}
                  >
                    <Text
                      className="mr-2.5 text-[11px]"
                      style={{ fontFamily: MONO, color: "rgba(179,188,165,0.8)", width: 18 }}
                    >
                      {pad(index + 1)}
                    </Text>
                    <View
                      className="mr-2.5 items-center justify-center"
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 6,
                        borderWidth: 1.5,
                        borderColor: on ? ACCENT : "rgba(216,155,92,0.5)",
                        backgroundColor: on ? ACCENT : "transparent",
                      }}
                    >
                      {on ? <Check size={12} color={INK} strokeWidth={3.2} /> : null}
                    </View>
                    <View className="min-w-0 flex-1">
                      <Text className="text-[14px] font-semibold text-cream">{task.title}</Text>
                      <Text className="mt-0.5 text-[12.5px] leading-4 text-sage">{task.hint}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <Pressable
          onPress={() => {
            lightTap();
            router.push("/progress");
          }}
          className="mt-4 rounded-[14px] px-4 py-3.5"
          style={glassStyle({ borderRadius: 14 })}
        >
          <View className="mb-2.5 flex-row items-center justify-between">
            <Text className="text-[13.5px] text-sage">
              Текущий: <Text className="font-semibold text-cream">{Number(weight.current).toFixed(1)} кг</Text>
            </Text>
            <View className="flex-row items-center">
              <Text className="text-[13.5px] text-sage">
                Цель: <Text className="font-semibold text-cream">{Number(weight.goal).toFixed(1)} кг</Text>
              </Text>
              <ChevronRight size={15} color={SAGE} strokeWidth={2} style={{ marginLeft: 6 }} />
            </View>
          </View>
          <View className="h-2 overflow-hidden rounded-[4px]" style={{ backgroundColor: "rgba(237,231,214,0.10)" }}>
            <WeightFill progress={toGoal} />
          </View>
          <Text className="mt-2 text-[12px] text-sage">Прогресс, рекорды и история</Text>
        </Pressable>

        <View className="mt-4 flex-row items-baseline justify-between">
          <Text
            className="text-[11px] font-semibold"
            style={{ fontFamily: MONO, letterSpacing: 1.3, color: SAGE }}
          >
            ДО КОНЦА ДНЯ
          </Text>
          <Text
            className="text-[14px] font-bold"
            style={{ fontFamily: MONO, color: SOFT, fontVariant: ["tabular-nums"] }}
          >
            {day.clock}
          </Text>
        </View>
        <Text className="mt-0.5 text-[12.5px] leading-4 text-sage">
          {eveningOpen
            ? planItem?.rest
              ? "День ещё открыт. Хватит короткой разминки — серия засчитается."
              : "День ещё открыт. Закрой план, пока сутки не кончились."
            : planItem?.rest
              ? "Хватит короткой разминки — серия засчитается."
              : "Закрой сегодня — серия продолжится."}
        </Text>

        <Animated.View entering={FadeInDown.duration(560).delay(290).springify().damping(18)}>
          <AchievementPlaque user={user} onPress={openRewards} tone="glass" nearby />
        </Animated.View>
      </ScrollView>
    </View>
  );
}
