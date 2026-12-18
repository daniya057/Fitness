import { useState } from "react";
import { Text, View } from "react-native";
import { lightTap } from "../../lib/haptics";
import { GhostButton, PrimaryButton } from "../../ui/kit";
import { glassStyle } from "../../ui/Glass";
import { MONO } from "../../ui/theme";
import { coerceTimeId, DAY_TIME_OPTIONS, ENERGY_OPTIONS, PAIN_OPTIONS, SLEEP_OPTIONS } from "../onboarding/quiz";
import { ChoiceRow } from "../onboarding/ChoiceGrid";
import { useAuth } from "../auth/AuthContext";
import { todayCheckin } from "./recommend";
import { checkinSkipped, skipCheckin } from "./skip";

export function CheckinCard({ startOpen = false, onClose } = {}) {
  const { user, patch } = useAuth();
  const existing = todayCheckin(user);
  const [hidden, setHidden] = useState(false);
  const [energy, setEnergy] = useState(existing?.energy || "");
  const [sleep, setSleep] = useState(existing?.sleep || "");
  const [pain, setPain] = useState(Array.isArray(existing?.pain) ? existing.pain : []);
  const [time, setTime] = useState(coerceTimeId(existing?.time) || coerceTimeId(user?.quiz?.timeBudget) || "60");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (existing || !user?.quizDone || hidden || checkinSkipped("dailyHome", user.id)) {
    return null;
  }

  const postpone = async () => {
    await lightTap();
    skipCheckin("dailyHome", user.id);
    setHidden(true);
    onClose?.();
  };

  const save = async () => {
    setError("");
    if (!energy || !sleep || !time) {
      setError("Ответь коротко — три ряда");
      return;
    }
    setBusy(true);
    try {
      await patch({ checkin: { energy, sleep, pain, time } });
      onClose?.();
    } catch (err) {
      setError(err.message || "Не сохранилось");
    } finally {
      setBusy(false);
    }
  };

  if (!startOpen) {
    return null;
  }

  return (
    <View
      className="mt-5 rounded-[16px] px-5 py-5"
      style={glassStyle({
        borderRadius: 16,
        lens: false,
        backgroundColor: "rgba(30, 38, 29, 0.18)",
      })}
    >
      <Text className="text-[11px] font-semibold" style={{ fontFamily: MONO, letterSpacing: 1.4, color: "#D89B5C" }}>СЕГОДНЯ</Text>
      <Text className="mt-1 text-[20px] font-semibold text-cream">Как ты?</Text>

      <Text className="mb-2 mt-4 text-[14px] text-sage">Силы</Text>
      <ChoiceRow fill options={ENERGY_OPTIONS} value={energy} onChange={setEnergy} />
      <Text className="mb-2 text-[14px] text-sage">Сон</Text>
      <ChoiceRow fill options={SLEEP_OPTIONS} value={sleep} onChange={setSleep} />
      <Text className="mb-2 text-[14px] text-sage">Где болит</Text>
      <ChoiceRow fill options={[{ id: "none", title: "Нет" }, ...PAIN_OPTIONS]} values={pain} onChange={setPain} multi />
      <Text className="mb-2 text-[14px] text-sage">Сколько времени</Text>
      <ChoiceRow fill options={DAY_TIME_OPTIONS} value={time} onChange={setTime} />

      {error ? <Text className="mb-3 text-[14px] font-medium text-accent">{error}</Text> : null}
      <PrimaryButton label="Готово" onPress={save} busy={busy} />
      <View className="mt-3">
        <GhostButton glass label="Позже" onPress={postpone} />
      </View>
    </View>
  );
}
