import { useEffect, useState } from "react";
import { Platform, Pressable, Text, TextInput, View } from "react-native";
import { Bell, BellOff, Check, Mail } from "lucide-react-native";
import { glassStyle } from "../../ui/Glass";
import { PrimaryButton } from "../../ui/kit";
import { getPalette, MONO } from "../../ui/theme";
import { DaysPicker } from "../onboarding/DaysPicker";
import { ChoiceRow } from "../onboarding/ChoiceGrid";
import {
  REMINDER_TIME_OPTIONS,
  REMINDER_TONES,
  askNotificationPermission,
  notificationPermission,
  reminderSettings,
  reminderSupport,
} from "./reminders";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function ToggleRow({ title, hint, on, onPress, Icon }) {
  return (
    <Pressable
      onPress={onPress}
      className="mt-3 flex-row items-center rounded-[11px] px-3.5 py-3"
      style={glassStyle({ variant: "fill", borderRadius: 11 })}
    >
      <Icon size={18} color={on ? getPalette().accent : getPalette().mute} strokeWidth={1.9} />
      <View className="ml-3 min-w-0 flex-1">
        <Text className="text-[14px] font-semibold text-cream">{title}</Text>
        {hint ? <Text className="mt-0.5 text-[12.5px] leading-4 text-sage">{hint}</Text> : null}
      </View>
      <View
        className="ml-3 items-center justify-center rounded-[7px]"
        style={{
          width: 24,
          height: 24,
          borderWidth: 1.5,
          borderColor: on ? getPalette().accent : "rgba(216,155,92,0.45)",
          backgroundColor: on ? getPalette().accent : "transparent",
        }}
      >
        {on ? <Check size={14} color={getPalette().onAccent} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
}

export function ReminderSettings({ user, patch }) {
  const initial = reminderSettings(user);
  const [enabled, setEnabled] = useState(initial.enabled);
  const [time, setTime] = useState(initial.time);
  const [tone, setTone] = useState(initial.tone);
  const [smart, setSmart] = useState(initial.smart);
  const [email, setEmail] = useState(initial.email);
  const [days, setDays] = useState(() => initial.days.map(String));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [permission, setPermission] = useState(() => notificationPermission());

  useEffect(() => {
    const next = reminderSettings(user);
    setEnabled(next.enabled);
    setTime(next.time);
    setTone(next.tone);
    setSmart(next.smart);
    setEmail(next.email);
    setDays(next.days.map(String));
  }, [user?.reminders]);

  const save = async () => {
    setError("");
    setSaved("");
    if (!TIME_RE.test(time)) {
      setError("Время в формате ЧЧ:ММ, например 19:00");
      return;
    }
    if (!days.length) {
      setError("Выбери хотя бы один день");
      return;
    }
    setBusy(true);
    try {
      await patch({
        reminders: {
          enabled,
          time,
          tone,
          smart,
          email,
          days: days.map(Number),
        },
      });
      setSaved("Сохранено");
    } catch (err) {
      setError(err.message || "Не сохранилось");
    } finally {
      setBusy(false);
    }
  };

  const allowBrowser = async () => {
    const next = await askNotificationPermission();
    setPermission(next);
  };

  const webHint =
    permission === "granted"
      ? "Браузерные уведомления разрешены. Они сработают, пока вкладка открыта."
      : permission === "denied"
        ? "Браузер уведомления запретил. Карточка в приложении всё равно работает."
        : "Можно разрешить уведомления браузера — они приходят, пока вкладка открыта.";

  return (
    <View className="mt-6 rounded-[16px] px-5 py-5" style={glassStyle({ borderRadius: 16 })}>
      <View className="flex-row items-center justify-between">
        <View className="min-w-0 flex-1 pr-3">
          <Text className="text-[11px] font-semibold" style={{ fontFamily: MONO, letterSpacing: 1.4, color: getPalette().accent }}>
            НАПОМИНАНИЯ
          </Text>
          <Text className="mt-1 text-[18px] font-semibold text-cream">
            {enabled ? "Включены" : "Выключены"}
          </Text>
        </View>
        <View className="h-10 w-10 items-center justify-center rounded-[11px]" style={{ backgroundColor: "rgba(216,155,92,0.14)" }}>
          {enabled ? (
            <Bell size={19} color={getPalette().accent} strokeWidth={1.9} />
          ) : (
            <BellOff size={19} color={getPalette().mute} strokeWidth={1.9} />
          )}
        </View>
      </View>
      <Text className="mt-2 text-[13px] leading-[18px] text-sage">
        Мягкое напоминание про серию, пропуски и план на сегодня. Без пуш-сервиса: карточка на Главной и уведомление
        браузера, если разрешишь.
      </Text>

      <ToggleRow
        title="Напоминать"
        hint="Карточка на Главной появляется после выбранного времени"
        on={enabled}
        onPress={() => setEnabled((value) => !value)}
        Icon={enabled ? Bell : BellOff}
      />

      <Text className="mb-2 mt-4 text-[14px] text-sage">Время</Text>
      <ChoiceRow
        options={REMINDER_TIME_OPTIONS.map((item) => ({ id: item, title: item }))}
        value={time}
        onChange={setTime}
        fill
      />
      <TextInput
        value={time}
        onChangeText={setTime}
        placeholder="19:00"
        placeholderTextColor="rgba(179,188,165,0.6)"
        className="rounded-[11px] px-4 text-[15px] text-cream"
        style={{ ...glassStyle({ variant: "fill", borderRadius: 11 }), minHeight: 44 }}
      />

      <Text className="mb-2 mt-4 text-[14px] text-sage">Тон</Text>
      <ChoiceRow options={REMINDER_TONES} value={tone} onChange={setTone} fill />

      <View className="mt-1">
        <DaysPicker
          label="В какие дни напоминать"
          values={days}
          onChange={(next) => setDays(next)}
        />
      </View>

      <ToggleRow
        title="Умные поводы"
        hint="Серия под угрозой, пропуск, возвращение после паузы"
        on={smart}
        onPress={() => setSmart((value) => !value)}
        Icon={Bell}
      />

      {user?.email ? (
        <ToggleRow
          title="Письмо на почту"
          hint="Если на сервере настроена отправка. По умолчанию выключено."
          on={email}
          onPress={() => setEmail((value) => !value)}
          Icon={Mail}
        />
      ) : null}

      {reminderSupport() ? (
        <View className="mt-3">
          <Text className="text-[12.5px] leading-4 text-sage">{webHint}</Text>
          {permission === "default" ? (
            <Pressable
              onPress={allowBrowser}
              className="mt-2 self-start rounded-[9px] px-3 py-2"
              style={{ backgroundColor: "rgba(216,155,92,0.16)" }}
            >
              <Text className="text-[13px] font-semibold" style={{ color: getPalette().accent }}>
                Разрешить уведомления браузера
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : Platform.OS !== "web" ? (
        <Text className="mt-3 text-[12.5px] leading-4 text-sage">
          На телефоне напоминание показывается карточкой внутри приложения — системные пуши появятся позже.
        </Text>
      ) : null}

      {error ? <Text className="mt-3 text-[14px] font-medium text-accent">{error}</Text> : null}
      {saved ? <Text className="mt-3 text-[14px] font-medium" style={{ color: getPalette().mute }}>{saved}</Text> : null}
      <View className="mt-4">
        <PrimaryButton label="Сохранить напоминания" onPress={save} busy={busy} />
      </View>
    </View>
  );
}
