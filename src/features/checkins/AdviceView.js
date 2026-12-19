import { Text, View } from "react-native";
import { glassStyle } from "../../ui/Glass";
import { getPalette } from "../../ui/theme";
import { FOCUS_LABELS } from "../onboarding/quiz";
import {
  adaptation,
  dayLoad,
  loadLabel,
  macroTargets,
  nutrientHints,
  quizOf,
  todayCheckin,
  todayPlanItem,
  weekPlan,
} from "./recommend";
import { WeekPlan } from "./WeekPlan";

export function AdviceView({ user, onOpen }) {
  const quiz = quizOf(user);
  const macros = macroTargets(user);
  const hints = nutrientHints(user);
  const plan = weekPlan(user);
  const today = todayPlanItem(user);
  const load = loadLabel(dayLoad(todayCheckin(user)));
  const adapt = adaptation(user);

  return (
    <View>
      <View className="mb-5 rounded-[16px] px-5 py-5" style={glassStyle({ borderRadius: 16 })}>
        <Text className="text-[14px] text-sage">Собрали из твоих ответов</Text>
        <Text className="mt-1 text-[22px] font-semibold text-cream">{FOCUS_LABELS[quiz.focus]}</Text>
        {load ? (
          <Text className="mt-2 text-[14px]" style={{ color: getPalette().accent }}>
            {load}
          </Text>
        ) : null}
        {today?.reason ? <Text className="mt-2 text-[14px] leading-5 text-sage">{today.reason}</Text> : null}
        {adapt.mode !== "normal" && adapt.reason && adapt.reason !== today?.reason ? (
          <Text className="mt-2 text-[14px] leading-5" style={{ color: getPalette().accent }}>
            Авторегуляция · {adapt.reason}
          </Text>
        ) : null}
      </View>

      {plan.length ? <WeekPlan user={user} onOpen={onOpen} /> : null}

      <View className="mb-5 rounded-[16px] px-5 py-5" style={glassStyle({ borderRadius: 16 })}>
        <Text className="text-[13px] font-medium tracking-[1.2px] text-sage">ПИТАНИЕ</Text>
        <Text className="mt-2 text-[32px] font-semibold text-cream">{macros.kcal}</Text>
        <Text className="text-[14px] text-sage">ккал в день · {macros.meals} приёма</Text>
        <View className="mt-4 flex-row">
          <MacroCell label="Белок" value={`${macros.protein} г`} />
          <MacroCell label="Жиры" value={`${macros.fat} г`} />
          <MacroCell label="Углеводы" value={`${macros.carbs} г`} />
        </View>
        {macros.safe ? (
          <Text className="mt-3 text-[14px] leading-5 text-sage">
            Дефицит не предлагаем: возраст до 18 или ИМТ ниже нормы.
          </Text>
        ) : null}
      </View>

      {hints.length ? (
        <View className="mb-5 rounded-[16px] px-5 py-5" style={glassStyle({ borderRadius: 16 })}>
          <Text className="text-[13px] font-medium tracking-[1.2px] text-sage">ОРИЕНТИР ПО РАЦИОНУ</Text>
          {hints.map((line) => (
            <Text key={line} className="mt-2 text-[14px] leading-5 text-cream">
              {line}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function MacroCell({ label, value }) {
  return (
    <View className="flex-1">
      <Text className="text-[18px] font-semibold text-cream">{value}</Text>
      <Text className="mt-0.5 text-[13px] text-sage">{label}</Text>
    </View>
  );
}
