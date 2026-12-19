import { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Bell, X } from "lucide-react-native";
import { glassStyle } from "../../ui/Glass";
import { SoftPress } from "../../ui/SoftPress";
import { getPalette, MONO } from "../../ui/theme";
import { useAuth } from "../auth/AuthContext";
import { sessionForUser } from "../workouts/catalog";
import { useSession } from "../workouts/sessionStore";
import {
  notificationPermission,
  readReminderFlag,
  reminderFor,
  showBrowserReminder,
  writeReminderFlag,
} from "./reminders";

export function ReminderCard() {
  const router = useRouter();
  const { user } = useAuth();
  const open = useSession((state) => state.open);
  const [tick, setTick] = useState(0);
  const [hidden, setHidden] = useState("");

  useEffect(() => {
    const id = setInterval(() => setTick((value) => value + 1), 60 * 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setHidden("");
  }, [user?.id]);

  const reminder = useMemo(() => reminderFor(user), [user, tick]);
  const hiddenKey = user ? readReminderFlag("hidden", user) : "";

  useEffect(() => {
    if (!reminder || notificationPermission() !== "granted") {
      return;
    }
    const notified = readReminderFlag("notified", user);
    if (notified === reminder.key) {
      return;
    }
    if (showBrowserReminder(reminder)) {
      writeReminderFlag("notified", user, reminder.key);
    }
  }, [reminder, user]);

  if (!user || !reminder || hidden === reminder.key || hiddenKey === reminder.key) {
    return null;
  }

  const dismiss = () => {
    writeReminderFlag("hidden", user, reminder.key);
    setHidden(reminder.key);
  };

  const start = () => {
    dismiss();
    const session = reminder.session ? sessionForUser(reminder.session, user) : null;
    if (session) {
      open(session);
      router.replace("/workouts");
    }
  };

  const accent = getPalette().accent;

  return (
    <View
      className="mt-3 rounded-[14px] px-4 py-4"
      style={glassStyle({
        borderRadius: 14,
        backgroundColor: "rgba(216,155,92,0.09)",
        borderColor: "rgba(216,155,92,0.32)",
      })}
    >
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center">
          <Bell size={13} color={accent} strokeWidth={2} />
          <Text
            className="ml-1.5 text-[11px] font-semibold"
            style={{ fontFamily: MONO, letterSpacing: 1.3, color: accent }}
          >
            {reminder.kind === "streak" ? "СЕРИЯ" : reminder.kind === "rest" ? "ОТДЫХ" : "НАПОМИНАНИЕ"}
          </Text>
        </View>
        <SoftPress onPress={dismiss} className="items-center justify-center rounded-[9px]" style={{ width: 32, height: 32 }} sheen={false}>
          <X size={15} color={getPalette().mute} strokeWidth={2} />
        </SoftPress>
      </View>
      <Text className="mt-1 text-[16px] font-semibold leading-5 text-cream">{reminder.title}</Text>
      <Text className="mt-1 text-[13.5px] leading-[18px] text-sage">{reminder.text}</Text>
      <View className="mt-3 flex-row items-center" style={{ gap: 10 }}>
        <SoftPress
          onPress={start}
          className="items-center justify-center rounded-[10px] px-5"
          style={{ minHeight: 42, backgroundColor: accent }}
        >
          <Text className="text-[14px] font-semibold" style={{ color: getPalette().onAccent }}>
            {reminder.cta}
          </Text>
        </SoftPress>
        <SoftPress onPress={dismiss} className="items-center justify-center px-2" style={{ minHeight: 42 }} sheen={false}>
          <Text className="text-[13px] font-medium text-sage">Скрыть до завтра</Text>
        </SoftPress>
      </View>
    </View>
  );
}
