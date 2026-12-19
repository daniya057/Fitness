import { Platform, Text, View } from "react-native";
import { Play, ArrowRight } from "lucide-react-native";
import { SoftPress } from "../../ui/SoftPress";
import { glassStyle } from "../../ui/Glass";
import { getPalette, MONO } from "../../ui/theme";
import { isSetSession, minSets, sessionDetail } from "../workouts/catalog";
import { lookOfGroup } from "../workouts/look";
import { ACCENT_INK } from "../../ui/layout";
import { adaptation, todayPlanItem, weekPlan } from "./recommend";

export function WeekPlan({ user, onOpen }) {
  const plan = weekPlan(user);
  if (!plan.length) {
    return null;
  }

  const rest = todayPlanItem(user);
  const adapt = adaptation(user);

  return (
    <View className="mb-5">
      <Text className="mb-3 text-[13px] font-medium tracking-[1.2px] text-sage">План недели</Text>
      {adapt.mode !== "normal" && adapt.reason ? (
        <Text className="mb-3 text-[13px] leading-[18px]" style={{ color: getPalette().accent }}>
          Авторегуляция · {adapt.reason}
        </Text>
      ) : null}
      {rest?.rest ? (
        <Text className="mb-3 text-[14px] leading-5 text-sage">{rest.reason || "Сегодня по плану отдых."}</Text>
      ) : null}
      {plan.map((item) => {
        const look = lookOfGroup(item.session?.group || item.group);
        return (
          <View
            key={`${item.weekday}-${item.session?.id}`}
            className="mb-2 flex-row items-center rounded-[14px] px-4 py-3"
            style={glassStyle({
              variant: "fill",
              borderRadius: 14,
              backgroundColor: item.today ? "rgba(216,155,92,0.12)" : undefined,
            })}
          >
            <View className="mr-3 w-10">
              <Text className="text-[14px] font-semibold text-cream">{item.dayLabel}</Text>
            </View>
            <View className="flex-1">
              <Text className="text-[15px] font-semibold text-cream">{item.session?.title}</Text>
              <Text className="mt-0.5 text-[13px] text-sage">
                {item.reason || sessionDetail(item.session)}
              </Text>
            </View>
            {onOpen ? (
              <SoftPress
                onPress={() => onOpen(item.session)}
                className="h-11 w-11 items-center justify-center rounded-[11px]"
                style={{ backgroundColor: look.accent, width: 44, height: 44, borderRadius: 11 }}
              >
                    <Play size={18} color={ACCENT_INK} fill={ACCENT_INK} strokeWidth={1.8} />
              </SoftPress>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

export function TodayPlanCard({ user, onOpen }) {
  const item = todayPlanItem(user);
  if (!item?.session) {
    return null;
  }
  const palette = getPalette();

  return (
    <View className="mt-3 rounded-[14px] px-4 pb-4 pt-3" style={glassStyle({ borderRadius: 14 })}>
      <Text
        className="text-[11px] font-semibold"
        style={{ fontFamily: MONO, letterSpacing: 1.4, color: palette.accent }}
      >
        СЕГОДНЯ
      </Text>
      <Text className="mt-1 text-[17px] font-semibold text-cream" style={{ letterSpacing: -0.1 }}>
        {item.session.title}
      </Text>
      <Text className="mt-1 text-[13.5px] leading-[17px] text-sage">
        {item.reason || sessionDetail(item.session)}
      </Text>
      <Text className="mt-1 text-[12.5px] leading-4 text-sage">
        {isSetSession(item.session)
          ? `Засчитаем от ${minSets(item.session)} рабочих подходов. Разминку и дорожку в конце можно пропустить.`
          : "Засчитаем, если сделаешь хотя бы половину упражнений по времени. Паузы не считаются."}
      </Text>
      {onOpen ? (
        <SoftPress
          onPress={() => onOpen(item.session)}
          className="mt-3 flex-row items-center justify-center"
          style={{
            borderRadius: 10,
            minHeight: 44,
            backgroundColor: palette.accent,
            paddingHorizontal: 18,
            ...(Platform.OS === "web"
              ? { boxShadow: "0 8px 20px rgba(216,155,92,0.18)" }
              : { shadowColor: palette.accent, shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 }),
          }}
        >
          <View className="flex-row items-center justify-center">
            <Text className="text-[15px] font-bold" style={{ color: palette.onAccent }}>
              Начать
            </Text>
            <ArrowRight size={17} color={palette.onAccent} strokeWidth={2.4} style={{ marginLeft: 8 }} />
          </View>
        </SoftPress>
      ) : null}
    </View>
  );
}
