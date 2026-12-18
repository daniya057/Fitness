import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Eye, EyeOff } from "lucide-react-native";
import { SoftPress } from "./SoftPress";
import { glassStyle } from "./Glass";
import { getPalette, MONO } from "./theme";
import { ctaFill } from "./cta";

const INK = "#1A1710";
const LIGHT_ACCENT = "#2E7D32";

export function ScreenHeader({ title, subtitle, right, glass = false, eyebrow }) {
  return (
    <View className="mb-6 pt-2">
      <View className="flex-row items-start justify-between">
        <View className="min-w-0 flex-1 pr-3">
          {eyebrow ? (
            <Text
              className="mb-1 text-[11px] font-semibold tracking-[1.2px]"
              style={{ fontFamily: MONO, color: glass ? getPalette().mute : "#666666" }}
              numberOfLines={1}
            >
              {eyebrow}
            </Text>
          ) : null}
          <Text
            className={`text-[28px] font-semibold leading-9 ${glass ? "text-cream" : "text-ink"}`}
            numberOfLines={2}
          >
            {title}
          </Text>
        </View>
        {right}
      </View>
      {subtitle ? (
        <Text className={`mt-2 text-[14px] leading-5 ${glass ? "text-sage" : "text-mute"}`}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

export function SectionLabel({ children, glass = false }) {
  return (
    <Text
      className="mb-2 text-[11px] font-semibold tracking-[1.4px]"
      style={{ fontFamily: MONO, textTransform: "uppercase", color: glass ? getPalette().accent : "#2E7D32" }}
    >
      {children}
    </Text>
  );
}

export function PrimaryButton({ label, onPress, busy, disabled, glass = true }) {
  const idle = !(disabled || busy);
  const backgroundColor = glass
    ? idle
      ? getPalette().accent
      : "rgba(216,155,92,0.42)"
    : idle
      ? LIGHT_ACCENT
      : "#66BB6A";
  return (
    <SoftPress
      onPress={onPress}
      disabled={disabled || busy}
      className="w-full items-center justify-center"
      style={ctaFill(backgroundColor)}
    >
      <Text className="text-[16px] font-semibold" style={{ color: glass ? INK : "#FFFFFF" }}>
        {busy ? "Секунду" : label}
      </Text>
    </SoftPress>
  );
}

export function GhostButton({ label, onPress, glass = false }) {
  return (
    <SoftPress
      onPress={onPress}
      className={`w-full items-center justify-center ${glass ? "" : "bg-card"}`}
      style={
        glass
          ? {
              ...glassStyle({ variant: "fill", borderRadius: 11 }),
              minHeight: 48,
              paddingHorizontal: 20,
            }
          : { minHeight: 48, borderRadius: 11, paddingHorizontal: 20 }
      }
    >
      <Text className={`text-[16px] font-medium ${glass ? "text-cream" : "text-ink"}`}>{label}</Text>
    </SoftPress>
  );
}

export function MintButton({ label, onPress }) {
  return (
    <SoftPress
      onPress={onPress}
      className="items-center justify-center bg-mint"
      style={{ minHeight: 48, paddingHorizontal: 20, borderRadius: 11 }}
    >
      <Text className="text-[16px] font-medium" style={{ color: INK }}>
        {label}
      </Text>
    </SoftPress>
  );
}

export function TextLink({ label, onPress, danger = false }) {
  return (
    <SoftPress
      sheen={false}
      onPress={onPress}
      className="items-center justify-center px-2"
      style={{ minHeight: 44 }}
    >
      <Text
        className="text-[15px] font-semibold"
        style={{ color: danger ? "rgba(201,123,90,0.95)" : getPalette().accent }}
      >
        {label}
      </Text>
    </SoftPress>
  );
}

export function PillButton({ label, onPress, tone = "ghost", disabled, wide = false }) {
  const on = tone === "glassOn";
  const fill = tone === "fill" || tone === "glass";
  const mint = tone === "mint";
  const accent = tone === "accent";
  const canvas = tone === "canvas";
  return (
    <SoftPress
      onPress={onPress}
      disabled={disabled}
      className={`${wide ? "w-full " : ""}items-center justify-center`}
      sheen={false}
      style={
        on
          ? {
              minHeight: 46,
              paddingHorizontal: 16,
              borderRadius: 9,
              backgroundColor: getPalette().accent,
            }
          : fill
            ? {
                ...glassStyle({ variant: "fill", borderRadius: 9 }),
                minHeight: 46,
                paddingHorizontal: 16,
              }
            : {
                minHeight: 44,
                paddingHorizontal: 16,
                borderRadius: 9,
                backgroundColor: mint ? getPalette().accentSoft : accent ? LIGHT_ACCENT : canvas ? "#FFFFFF" : "#F8F9FA",
                ...(canvas ? { borderWidth: 1, borderColor: "rgba(26,26,26,0.1)" } : null),
              }
      }
    >
      <Text
        className="text-[15px] font-semibold"
        style={{
          color: on || mint ? INK : accent ? "#FFFFFF" : fill ? getPalette().ink : "#1A1A1A",
        }}
      >
        {label}
      </Text>
    </SoftPress>
  );
}

export function Field({ label, inputName, glass = false, secureTextEntry, onFocus, onBlur, ...props }) {
  const [shown, setShown] = useState(false);
  const [focused, setFocused] = useState(false);
  const secret = Boolean(secureTextEntry);
  const hidden = secret && !shown;
  return (
    <View className="mb-4">
      <Text
        className="mb-2 text-[11px] font-semibold tracking-[1.2px]"
        style={{ fontFamily: MONO, textTransform: "uppercase", color: glass ? getPalette().mute : "#666666" }}
      >
        {label}
      </Text>
      <View>
        <TextInput
          className={`rounded-[11px] px-4 text-[16px] ${glass ? "text-cream" : "bg-card text-ink"}`}
          placeholderTextColor={glass ? getPalette().faint : "#A9B29C"}
          selectionColor={glass ? getPalette().accent : LIGHT_ACCENT}
          style={[
            { minHeight: 48, paddingVertical: 12, paddingRight: secret ? 52 : 16 },
            glass ? glassStyle({ variant: "fill", borderRadius: 11 }) : { borderWidth: 1, borderColor: "transparent" },
            focused
              ? glass
                ? { borderColor: "rgba(216,155,92,0.62)", backgroundColor: "rgba(35,44,34,0.96)" }
                : { borderColor: LIGHT_ACCENT }
              : null,
          ]}
          nativeID={inputName}
          secureTextEntry={hidden}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          {...(inputName ? { name: inputName } : {})}
          {...props}
        />
        {secret ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={shown ? "Скрыть пароль" : "Показать пароль"}
            onPress={() => setShown((prev) => !prev)}
            hitSlop={8}
            style={{ position: "absolute", right: 8, top: 0, bottom: 0, width: 44, alignItems: "center", justifyContent: "center" }}
          >
            {shown ? (
              <EyeOff size={18} color={glass ? getPalette().mute : "#666666"} strokeWidth={1.8} />
            ) : (
              <Eye size={18} color={glass ? getPalette().mute : "#666666"} strokeWidth={1.8} />
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function StatRow({ label, value, last, glass = false }) {
  return (
    <View>
      <View className="flex-row items-center justify-between py-4">
        <Text className={`text-[14px] ${glass ? "text-cream" : "text-ink"}`}>{label}</Text>
        <Text className={`ml-4 flex-1 text-right text-[14px] font-medium ${glass ? "text-sage" : "text-mute"}`}>
          {value}
        </Text>
      </View>
      {last ? null : (
        <View
          className="h-px"
          style={{ backgroundColor: glass ? "rgba(237,231,214,0.10)" : "rgba(26,26,26,0.05)" }}
        />
      )}
    </View>
  );
}
