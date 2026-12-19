import { useState } from "react";
import { Platform, ScrollView, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, ChevronRight, Trophy } from "lucide-react-native";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { ScreenHeader, SectionLabel } from "../../ui/kit";
import { SoftPress } from "../../ui/SoftPress";
import { glassStyle } from "../../ui/Glass";
import { getPalette, MONO } from "../../ui/theme";
import { useAuth } from "../auth/AuthContext";
import { dailyKcalTarget } from "../calories/target";
import {
  formatDayLabel,
  formatShortDate,
  heatmapWeeks,
  nutritionSummary,
  personalRecords,
  weightSummary,
  workoutStats,
} from "./stats";

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const ACCENT_INK = "#1A1710";

function plural(value, one, few, many) {
  const n = Math.abs(Math.round(Number(value) || 0));
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 14) {
    return many;
  }
  if (mod10 === 1) {
    return one;
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return few;
  }
  return many;
}

function StatCell({ label, value, accent = false }) {
  return (
    <View className="flex-1 rounded-[11px] px-3 py-2.5" style={{ backgroundColor: "rgba(237,231,214,0.06)" }}>
      <Text className="text-[18px] font-semibold tabular-nums" style={{ color: accent ? getPalette().accent : "#EDE7D6" }}>
        {value}
      </Text>
      <Text className="mt-0.5 text-[12px] leading-4 text-sage">{label}</Text>
    </View>
  );
}

function WeightChart({ series, goal }) {
  const [width, setWidth] = useState(320);
  const palette = getPalette();
  if (series.length < 2) {
    return (
      <View className="mt-4 items-center rounded-[11px] px-4 py-6" style={{ backgroundColor: "rgba(237,231,214,0.05)" }}>
        <Text className="text-center text-[14px] leading-5 text-sage">
          Отметь вес ещё раз — и здесь появится линия. Одна точка пока не рисуется.
        </Text>
      </View>
    );
  }
  const W = Math.max(260, width);
  const H = 156;
  const padX = 14;
  const padY = 18;
  const values = series.map((item) => item.kg);
  if (Number.isFinite(goal)) {
    values.push(goal);
  }
  const min = Math.min(...values) - 0.8;
  const max = Math.max(...values) + 0.8;
  const span = Math.max(1, max - min);
  const x = (index) => padX + (index / (series.length - 1)) * (W - padX * 2);
  const y = (kg) => H - padY - ((kg - min) / span) * (H - padY * 2);
  const points = series.map((item, index) => ({ x: x(index), y: y(item.kg) }));
  const line = points.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
  const area = `${line} L${points[points.length - 1].x.toFixed(1)} ${H - padY} L${points[0].x.toFixed(1)} ${H - padY} Z`;
  const last = series[series.length - 1];

  return (
    <View className="mt-3" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Svg width={W} height={H}>
        <Line
          x1={padX}
          y1={y(goal)}
          x2={W - padX}
          y2={y(goal)}
          stroke="rgba(216,155,92,0.42)"
          strokeWidth={1}
          strokeDasharray="4 4"
        />
        <Path d={area} fill="rgba(216,155,92,0.12)" />
        <Path d={line} fill="none" stroke={palette.accent} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((point, index) => (
          <Circle
            key={series[index].date}
            cx={point.x}
            cy={point.y}
            r={index === points.length - 1 ? 4.2 : 2.4}
            fill={index === points.length - 1 ? palette.accent : "rgba(237,231,214,0.7)"}
          />
        ))}
        <SvgText x={padX} y={12} fill="rgba(179,188,165,0.9)" fontSize={10}>
          {max.toFixed(1)} кг
        </SvgText>
        <SvgText x={padX} y={H - 4} fill="rgba(179,188,165,0.9)" fontSize={10}>
          {min.toFixed(1)} кг
        </SvgText>
        <SvgText x={W - padX} y={12} textAnchor="end" fill="rgba(216,155,92,0.92)" fontSize={10}>
          {formatShortDate(last.date)}
        </SvgText>
      </Svg>
    </View>
  );
}

function WeightQuickAdd({ user, patch }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const save = async () => {
    const kg = Math.round(Number(String(text).replace(",", ".")) * 10) / 10;
    if (!Number.isFinite(kg) || kg < 40 || kg > 160) {
      setMessage("Вес — от 40 до 160 кг");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      await patch({ logWeight: kg });
      setText("");
      setMessage("Записали");
    } catch (error) {
      setMessage(error.message || "Не сохранилось");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="mt-4">
      <Text className="mb-2 text-[13px] text-sage">Записать вес сегодня</Text>
      <View className="flex-row items-center" style={{ gap: 8 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={String(Number(user?.weight?.current) || 70)}
          placeholderTextColor="rgba(179,188,165,0.6)"
          keyboardType="decimal-pad"
          className="flex-1 rounded-[11px] px-4 text-[16px] text-cream"
          style={{ ...glassStyle({ variant: "fill", borderRadius: 11 }), minHeight: 46 }}
        />
        <SoftPress
          onPress={save}
          disabled={busy}
          className="items-center justify-center rounded-[11px] px-5"
          style={{ minHeight: 46, backgroundColor: getPalette().accent, opacity: busy ? 0.6 : 1 }}
        >
          <Text className="text-[14px] font-semibold" style={{ color: ACCENT_INK }}>
            {busy ? "…" : "Записать"}
          </Text>
        </SoftPress>
      </View>
      {message ? (
        <Text className="mt-2 text-[13px]" style={{ color: message === "Записали" ? getPalette().mute : getPalette().danger }}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

function Heatmap({ user }) {
  const weeks = heatmapWeeks(user, 8);
  return (
    <View className="mt-4">
      <View className="flex-row" style={{ gap: 4 }}>
        {weeks.map((week) => (
          <View key={week.start} style={{ flex: 1, gap: 4 }}>
            {week.days.map((day) => (
              <View
                key={day.date}
                style={{
                  height: 16,
                  borderRadius: 4,
                  backgroundColor: day.future
                    ? "rgba(237,231,214,0.035)"
                    : day.active
                      ? getPalette().accent
                      : "rgba(237,231,214,0.10)",
                  ...(day.today
                    ? Platform.OS === "web"
                      ? { boxShadow: "inset 0 0 0 1px rgba(237,231,214,0.72)" }
                      : { borderWidth: 1, borderColor: "rgba(237,231,214,0.72)" }
                    : null),
                }}
              />
            ))}
          </View>
        ))}
      </View>
      <View className="mt-2 flex-row justify-between">
        <Text className="text-[11px]" style={{ fontFamily: MONO, color: "rgba(179,188,165,0.72)" }}>
          8 НЕДЕЛЬ НАЗАД
        </Text>
        <Text className="text-[11px]" style={{ fontFamily: MONO, color: "rgba(179,188,165,0.72)" }}>
          СЕГОДНЯ
        </Text>
      </View>
    </View>
  );
}

function NutritionCard({ user }) {
  const summary = nutritionSummary(user, 7);
  const target = dailyKcalTarget(user);
  const max = Math.max(target.kcal, ...summary.days.map((item) => item.kcal), 1);
  const has = summary.filled > 0;

  return (
    <View className="mt-6 rounded-[16px] px-5 py-5" style={glassStyle({ borderRadius: 16 })}>
      <Text className="text-[11px] font-semibold" style={{ fontFamily: MONO, letterSpacing: 1.4, color: getPalette().accent }}>
        ПИТАНИЕ
      </Text>
      <View className="mt-1 flex-row items-end justify-between">
        <View>
          <Text className="text-[24px] font-semibold text-cream">
            {has ? `${summary.avg.kcal} ккал` : "Пока пусто"}
          </Text>
          <Text className="mt-0.5 text-[13px] text-sage">
            {has
              ? `в среднем за ${summary.filled} ${plural(summary.filled, "день", "дня", "дней")}`
              : "Запиши еду — здесь появятся средние за неделю"}
          </Text>
        </View>
        <Text className="text-[13px] text-sage">норма {target.kcal}</Text>
      </View>

      <View className="mt-5 flex-row items-end" style={{ gap: 7, height: 96 }}>
        {summary.days.map((item) => {
          const height = item.kcal ? Math.max(6, Math.round((item.kcal / max) * 86)) : 4;
          return (
            <View key={item.date} className="flex-1 items-center justify-end" style={{ height: 96 }}>
              <View
                style={{
                  width: "100%",
                  height,
                  borderRadius: 5,
                  backgroundColor: item.filled ? "rgba(216,155,92,0.72)" : "rgba(237,231,214,0.09)",
                  ...(item.date === summary.today ? { backgroundColor: getPalette().accent } : null),
                }}
              />
            </View>
          );
        })}
      </View>
      <View className="mt-2 flex-row" style={{ gap: 7 }}>
        {summary.days.map((item) => (
          <Text
            key={item.date}
            className="flex-1 text-center text-[11px]"
            style={{ fontFamily: MONO, color: item.date === summary.today ? getPalette().accent : "rgba(179,188,165,0.7)" }}
          >
            {WEEKDAYS[(new Date(`${item.date}T12:00:00.000Z`).getUTCDay() + 6) % 7]}
          </Text>
        ))}
      </View>

      {has ? (
        <View className="mt-4 flex-row" style={{ gap: 8 }}>
          <StatCell label="белки, г" value={summary.avg.protein} />
          <StatCell label="жиры, г" value={summary.avg.fat} />
          <StatCell label="углеводы, г" value={summary.avg.carbs} />
        </View>
      ) : null}
    </View>
  );
}

export default function ProgressScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, patch } = useAuth();
  const weight = weightSummary(user);
  const stats = workoutStats(user);
  const records = personalRecords(user);
  const today = stats.today;
  const recent = stats.sessions.slice(0, 8);

  const back = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/profile");
  };

  return (
    <View className="flex-1" style={{ paddingTop: insets.top, backgroundColor: "transparent" }}>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 36 }}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          glass
          title="Прогресс"
          subtitle="Вес, рекорды, ритм и питание — без таблиц и давления."
          right={
            <SoftPress
              onPress={back}
              className="flex-row items-center rounded-[11px] px-3"
              style={{ ...glassStyle({ variant: "fill", borderRadius: 11 }), minHeight: 40 }}
            >
              <ArrowLeft size={16} color={getPalette().ink} strokeWidth={2} />
              <Text className="ml-1.5 text-[13px] font-semibold text-cream">Назад</Text>
            </SoftPress>
          }
        />

        <View className="rounded-[16px] px-5 py-5" style={glassStyle({ borderRadius: 16 })}>
          <View className="flex-row items-start justify-between">
            <View>
              <Text className="text-[11px] font-semibold" style={{ fontFamily: MONO, letterSpacing: 1.4, color: getPalette().accent }}>
                ВЕС
              </Text>
              <View className="mt-1 flex-row items-baseline">
                <Text className="text-[34px] font-semibold leading-[38px] text-cream">
                  {weight.last ? weight.last.kg.toFixed(1) : "—"}
                </Text>
                <Text className="ml-1.5 text-[15px] text-sage">кг</Text>
              </View>
            </View>
            <View className="items-end">
              <Text className="text-[13px] text-sage">цель {weight.goal ? `${weight.goal.toFixed(1)} кг` : "—"}</Text>
              <Text className="mt-1 text-[13px] text-sage">ИМТ {weight.bmi ?? "—"}</Text>
            </View>
          </View>

          <WeightChart series={weight.series} goal={weight.goal} />

          <View className="mt-4 flex-row" style={{ gap: 8 }}>
            <StatCell label="старт" value={weight.first ? `${weight.first.kg.toFixed(1)} кг` : "—"} />
            <StatCell label="сейчас" value={weight.last ? `${weight.last.kg.toFixed(1)} кг` : "—"} accent />
            <StatCell
              label="изменение"
              value={`${weight.change > 0 ? "+" : ""}${weight.change.toFixed(1)} кг`}
            />
          </View>
          <WeightQuickAdd user={user} patch={patch} />
        </View>

        <View className="mt-6 rounded-[16px] px-5 py-5" style={glassStyle({ borderRadius: 16 })}>
          <Text className="text-[11px] font-semibold" style={{ fontFamily: MONO, letterSpacing: 1.4, color: getPalette().accent }}>
            РИТМ
          </Text>
          <View className="mt-3 flex-row" style={{ gap: 8 }}>
            <StatCell label="серия" value={stats.streak} accent />
            <StatCell label="лучшая" value={stats.bestStreak} />
          </View>
          <View className="mt-2 flex-row" style={{ gap: 8 }}>
            <StatCell label="тренировок" value={stats.total} />
            <StatCell label="дней с движением" value={stats.activeDays} />
          </View>
          <Heatmap user={user} />
          <Text className="mt-3 text-[13px] leading-4 text-sage">
            {stats.last30 > 0
              ? `За 30 дней движение было ${stats.last30} ${plural(stats.last30, "день", "дня", "дней")}. Пропуск не стирает прошлое.`
              : "Первый квадрат закрасится после первой тренировки. Начать можно с минуты."}
          </Text>
        </View>

        <View className="mt-6">
          <SectionLabel glass>Личные рекорды</SectionLabel>
          {records.length ? (
            <View style={{ gap: 8 }}>
              {records.slice(0, 12).map((record) => (
                <View
                  key={record.title}
                  className="flex-row items-center rounded-[14px] px-4 py-3"
                  style={glassStyle({ variant: "fill", borderRadius: 14 })}
                >
                  <View className="mr-3 h-10 w-10 items-center justify-center rounded-[11px]" style={{ backgroundColor: "rgba(216,155,92,0.14)" }}>
                    <Trophy size={18} color={getPalette().accent} strokeWidth={1.9} />
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text className="text-[15px] font-semibold text-cream" numberOfLines={1}>
                      {record.title}
                    </Text>
                    <Text className="mt-0.5 text-[12.5px] text-sage" numberOfLines={1}>
                      {record.lastDate ? `последний раз ${formatShortDate(record.lastDate)}` : "вес из зала"}
                      {record.gain > 0 ? ` · +${record.gain.toFixed(1)} кг` : ""}
                    </Text>
                  </View>
                  <Text className="ml-3 text-[20px] font-semibold tabular-nums" style={{ color: getPalette().accent }}>
                    {record.bestKg.toFixed(1)}
                  </Text>
                  <Text className="ml-1 text-[12px] text-sage">кг</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text className="text-[14px] leading-5 text-sage">
              Запиши вес в зале на экране упражнения — здесь появятся личные рекорды по движениям.
            </Text>
          )}
        </View>

        <View className="mt-6">
          <SectionLabel glass>Последние тренировки</SectionLabel>
          {recent.length ? (
            <View style={{ gap: 8 }}>
              {recent.map((item) => (
                <View
                  key={`${item.date}-${item.sessionId}-${item.title}`}
                  className="flex-row items-center rounded-[14px] px-4 py-3"
                  style={glassStyle({ variant: "fill", borderRadius: 14 })}
                >
                  <Text className="mr-3 w-14 text-[12px]" style={{ fontFamily: MONO, color: getPalette().mute }}>
                    {formatDayLabel(item.date, today)}
                  </Text>
                  <View className="min-w-0 flex-1">
                    <Text className="text-[15px] font-semibold text-cream" numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text className="mt-0.5 text-[12.5px] text-sage">
                      {item.minutes ? `${item.minutes} мин` : "движение"}
                      {item.sets ? ` · ${item.sets} подходов` : ""}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <Text className="text-[14px] leading-5 text-sage">
              История начнёт собираться с первой засчитанной тренировки.
            </Text>
          )}
        </View>

        <NutritionCard user={user} />

        <SoftPress
          onPress={() => router.replace("/workouts")}
          className="mt-6 flex-row items-center justify-between rounded-[14px] px-4 py-3.5"
          style={glassStyle({ variant: "fill", borderRadius: 14 })}
        >
          <Text className="text-[14px] font-semibold text-cream">К тренировкам</Text>
          <ChevronRight size={18} color={getPalette().accent} strokeWidth={2} />
        </SoftPress>
      </ScrollView>
    </View>
  );
}
