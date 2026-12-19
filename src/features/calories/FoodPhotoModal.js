import { useEffect, useState } from "react";
import { Image as RNImage, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { Camera, Minus, Plus, Sparkles, Upload, Wand2, X } from "lucide-react-native";
import { useBackClose } from "../../lib/back";
import { GhostButton, PrimaryButton } from "../../ui/kit";
import { SoftPress } from "../../ui/SoftPress";
import { glassStyle } from "../../ui/Glass";
import { getPalette } from "../../ui/theme";
import { useAuth } from "../auth/AuthContext";
import { pickFoodPhoto, photoFoodToCatalog, recognizeFoodPhoto } from "./photoFood";

const NATIVE = Platform.OS !== "web";

function friendlyError(error) {
  const message = String(error?.message || "");
  if (error?.code === "no_key" || error?.status === 503 || /GEMINI/i.test(message)) {
    return "Фото-разбор пока не подключён на сервере. Он бесплатный, но нужен ключ GEMINI_API_KEY в keys/.env. А пока можно найти еду по названию или сканером.";
  }
  if (error?.code === "quota" || error?.status === 429) {
    return message || "Бесплатный лимит распознавания на сегодня исчерпан. Попробуй позже или найди еду вручную.";
  }
  return message || "Не получилось распознать. Попробуй ещё раз или впиши названием.";
}

function GramsInput({ value, onChange }) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const apply = (raw) => {
    const digits = String(raw).replace(/\D/g, "").slice(0, 4);
    setDraft(digits);
    if (!digits) {
      return;
    }
    const next = Math.max(1, Math.min(3000, Number(digits)));
    if (next !== value) {
      onChange(next);
    }
  };

  return (
    <TextInput
      value={draft}
      onChangeText={apply}
      onBlur={() => {
        if (!draft || Number(draft) < 1) {
          setDraft(String(value));
        } else {
          const clamped = Math.max(1, Math.min(3000, Number(draft)));
          setDraft(String(clamped));
          if (clamped !== value) {
            onChange(clamped);
          }
        }
      }}
      keyboardType="number-pad"
      selectTextOnFocus
      className="text-center text-[17px] font-semibold tabular-nums text-cream"
      style={{
        width: 52,
        paddingVertical: 0,
        borderBottomWidth: 1,
        borderBottomColor: "rgba(216,155,92,0.45)",
      }}
    />
  );
}

function Stepper({ value, onChange }) {
  return (
    <View className="flex-row items-center" style={{ gap: 6 }}>
      <SoftPress
        onPress={() => onChange(Math.max(10, value - 10))}
        className="items-center justify-center rounded-[9px]"
        style={{ width: 38, height: 38, ...glassStyle({ variant: "fill", borderRadius: 9 }) }}
        sheen={false}
        accessibilityLabel="Меньше порция"
      >
        <Minus size={16} color={getPalette().ink} strokeWidth={2} />
      </SoftPress>
      <View className="flex-row items-baseline">
        <GramsInput value={value} onChange={onChange} />
        <Text className="ml-1 text-[13px] text-sage">г</Text>
      </View>
      <SoftPress
        onPress={() => onChange(Math.min(3000, value + 10))}
        className="items-center justify-center rounded-[9px]"
        style={{ width: 38, height: 38, ...glassStyle({ variant: "fill", borderRadius: 9 }) }}
        sheen={false}
        accessibilityLabel="Больше порция"
      >
        <Plus size={16} color={getPalette().ink} strokeWidth={2} />
      </SoftPress>
    </View>
  );
}

export function FoodPhotoModal({ onClose, onPick }) {
  const { token } = useAuth();
  const [photo, setPhoto] = useState(null);
  const [description, setDescription] = useState("");
  const [descFocused, setDescFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [items, setItems] = useState([]);
  const [note, setNote] = useState("");
  const [analyzed, setAnalyzed] = useState(false);

  useBackClose(onClose);

  const analyze = async (dataUrl = photo?.data, text = description) => {
    if (!dataUrl || busy) {
      return;
    }
    setBusy(true);
    setError("");
    setItems([]);
    setNote("");
    setAnalyzed(false);
    try {
      const result = await recognizeFoodPhoto(dataUrl, token, text);
      const next = Array.isArray(result.items)
        ? result.items.map((item, index) => ({
            ...item,
            key: `${index}-${item.name}`,
            editGrams: Math.max(1, Math.round(Number(item.grams) || 100)),
          }))
        : [];
      setItems(next);
      setNote(result.note || "");
      setAnalyzed(true);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const choose = async (source) => {
    setError("");
    try {
      const picked = await pickFoodPhoto(source);
      if (!picked) {
        return;
      }
      setPhoto(picked);
      setItems([]);
      setNote("");
      setAnalyzed(false);
    } catch (err) {
      setError(err.message || "Фото не выбралось");
    }
  };

  const changeGrams = (index, value) => {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, editGrams: value } : item)));
  };

  const add = (item, index) => {
    const food = photoFoodToCatalog(item, item.editGrams, index);
    onPick(food, item.editGrams);
  };

  return (
    <KeyboardAvoidingView
      className="absolute inset-0 z-30 justify-end"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ backgroundColor: "rgba(0,0,0,0.55)" }}
    >
      <View
        className="rounded-t-[28px]"
        style={[glassStyle({ borderRadius: 16, backgroundColor: "rgba(30,38,29,0.97)" }), { maxHeight: "94%" }]}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, paddingTop: 20 }}
        >
          <View className="flex-row items-start justify-between">
            <View className="min-w-0 flex-1 pr-3">
              <Text className="text-[11px] font-semibold" style={{ color: getPalette().accent, letterSpacing: 1.3 }}>
                ФОТО
              </Text>
              <Text className="mt-1 text-[22px] font-semibold text-cream">Что на тарелке?</Text>
              <Text className="mt-1.5 text-[13.5px] leading-[18px] text-sage">
                Сними еду — оценим вес порции и КБЖУ. Опиши блюдо словами, если хочешь точнее: состав, количество, граммы.
              </Text>
            </View>
            <SoftPress
              onPress={onClose}
              className="items-center justify-center rounded-[11px]"
              style={{ width: 40, height: 40, ...glassStyle({ variant: "fill", borderRadius: 11 }) }}
              sheen={false}
              accessibilityLabel="Закрыть"
            >
              <X size={18} color={getPalette().ink} strokeWidth={2} />
            </SoftPress>
          </View>

          {photo ? (
            <View className="mt-4 overflow-hidden rounded-[14px]" style={{ backgroundColor: "rgba(237,231,214,0.06)" }}>
              <RNImage
                source={{ uri: photo.uri }}
                style={{ width: "100%", height: 190 }}
                resizeMode="cover"
              />
            </View>
          ) : (
            <View
              className="mt-4 items-center rounded-[14px] px-4 py-7"
              style={glassStyle({ variant: "fill", borderRadius: 14 })}
            >
              <Sparkles size={24} color={getPalette().accent} strokeWidth={1.8} />
              <Text className="mt-2 text-center text-[13.5px] leading-5 text-sage">
                Фото уходит на сервер приложения и разбирается через бесплатный тариф Gemini. Ключ хранится только на
                сервере. Без ключа подскажем, как искать вручную.
              </Text>
            </View>
          )}

          {!photo ? (
            <View className="mt-4">
              <PrimaryButton label="Выбрать фото" onPress={() => choose("library")} busy={busy} />
              {NATIVE ? (
                <View className="mt-3">
                  <GhostButton glass label="Снять на камеру" onPress={() => choose("camera")} />
                </View>
              ) : null}
              <View className="mt-3">
                <GhostButton glass label="Закрыть" onPress={onClose} />
              </View>
            </View>
          ) : (
            <View className="mt-4">
              <Text className="mb-2 text-[13px] font-medium text-sage">
                Что это? <Text style={{ color: "rgba(179,188,165,0.65)" }}>необязательно</Text>
              </Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                onFocus={() => setDescFocused(true)}
                onBlur={() => setDescFocused(false)}
                placeholder="Например: гречка с куриной грудкой, большая тарелка, 250 г"
                placeholderTextColor="rgba(179,188,165,0.6)"
                selectionColor={getPalette().accent}
                multiline
                maxLength={300}
                className="rounded-[11px] px-4 py-3 text-[15px] leading-5 text-cream"
                style={{
                  ...glassStyle({ variant: "fill", borderRadius: 11 }),
                  borderWidth: 1,
                  borderColor: descFocused ? "rgba(216,155,92,0.62)" : "transparent",
                  outlineStyle: "none",
                  minHeight: 74,
                  textAlignVertical: "top",
                }}
              />
              <Text className="mt-1.5 text-[12px] leading-4 text-sage">
                Напиши состав, количество штук или вес в граммах — модель использует это для оценки порции. Потом граммы
                всё равно можно поправить.
              </Text>

              <View className="mt-3">
                <PrimaryButton
                  label={analyzed ? "Пересчитать с описанием" : "Распознать"}
                  onPress={() => analyze()}
                  busy={busy}
                />
              </View>

              {busy ? (
                <View className="mt-3 rounded-[11px] px-4 py-3" style={glassStyle({ variant: "fill", borderRadius: 11 })}>
                  <Text className="text-[14px] font-medium" style={{ color: getPalette().accent }}>
                    Смотрим, что на фото, и оцениваем вес…
                  </Text>
                </View>
              ) : null}

              {error ? (
                <View
                  className="mt-3 rounded-[11px] px-4 py-3"
                  style={{
                    backgroundColor: "rgba(201,123,90,0.12)",
                    borderWidth: 1,
                    borderColor: "rgba(201,123,90,0.35)",
                  }}
                >
                  <Text className="text-[13.5px] leading-[18px]" style={{ color: "#E8B49A" }}>
                    {error}
                  </Text>
                </View>
              ) : null}

              {analyzed ? (
                <View className="mt-4">
                  {items.length ? (
                    <>
                      <View className="mb-2 flex-row items-center">
                        <Wand2 size={14} color={getPalette().accent} strokeWidth={2} />
                        <Text className="ml-1.5 text-[12px] font-semibold tracking-[1px] text-sage">
                          НАШЛИ НА ФОТО · ПРОВЕРЬ ВЕС
                        </Text>
                      </View>
                      {items.map((item, index) => {
                        const scale = item.editGrams / Math.max(1, Number(item.grams) || 1);
                        const kcal = Math.round((Number(item.kcal) || 0) * scale);
                        const protein = Math.round((Number(item.protein) || 0) * scale * 10) / 10;
                        const fat = Math.round((Number(item.fat) || 0) * scale * 10) / 10;
                        const carbs = Math.round((Number(item.carbs) || 0) * scale * 10) / 10;
                        return (
                          <View
                            key={item.key}
                            className="mb-2.5 rounded-[14px] px-4 py-3.5"
                            style={glassStyle({ variant: "fill", borderRadius: 14 })}
                          >
                            <View className="flex-row items-start justify-between">
                              <Text className="min-w-0 flex-1 pr-3 text-[16px] font-semibold text-cream">
                                {item.name}
                              </Text>
                              <Text className="text-[16px] font-semibold tabular-nums" style={{ color: getPalette().accent }}>
                                {kcal} ккал
                              </Text>
                            </View>
                            <Text className="mt-1 text-[12.5px] text-sage">
                              Б {protein} · Ж {fat} · У {carbs} г
                              {Number(item.confidence) > 0 && Number(item.confidence) < 0.6 ? " · оценка" : ""}
                            </Text>
                            <View className="mt-3 flex-row items-center justify-between">
                              <Stepper value={item.editGrams} onChange={(value) => changeGrams(index, value)} />
                              <SoftPress
                                onPress={() => add(item, index)}
                                className="items-center justify-center rounded-[10px] px-4"
                                style={{ minHeight: 40, backgroundColor: getPalette().accent }}
                              >
                                <Text className="text-[14px] font-semibold" style={{ color: getPalette().onAccent }}>
                                  В дневник
                                </Text>
                              </SoftPress>
                            </View>
                            <Text className="mt-2 text-[12px] text-sage">
                              Модель оценила {Math.round(Number(item.grams) || 0)} г — поправь, если знаешь точнее.
                            </Text>
                          </View>
                        );
                      })}
                    </>
                  ) : (
                    <Text className="text-[14px] leading-5 text-sage">
                      {note || "Не увидели еду на фото. Попробуй снять ближе и при хорошем свете."}
                    </Text>
                  )}
                  {items.length && note ? (
                    <Text className="mt-1 text-[12.5px] leading-4 text-sage">{note}</Text>
                  ) : null}
                </View>
              ) : null}

              <View className="mt-3 flex-row" style={{ gap: 10 }}>
                <SoftPress
                  onPress={() => choose("library")}
                  disabled={busy}
                  className="flex-1 flex-row items-center justify-center rounded-[11px]"
                  style={{ minHeight: 46, ...glassStyle({ variant: "fill", borderRadius: 11 }) }}
                  sheen={false}
                >
                  <Upload size={16} color={getPalette().ink} strokeWidth={2} />
                  <Text className="ml-2 text-[14px] font-semibold text-cream">Другое фото</Text>
                </SoftPress>
                {NATIVE ? (
                  <SoftPress
                    onPress={() => choose("camera")}
                    disabled={busy}
                    className="flex-1 flex-row items-center justify-center rounded-[11px]"
                    style={{ minHeight: 46, ...glassStyle({ variant: "fill", borderRadius: 11 }) }}
                    sheen={false}
                  >
                    <Camera size={16} color={getPalette().ink} strokeWidth={2} />
                    <Text className="ml-2 text-[14px] font-semibold text-cream">Снять снова</Text>
                  </SoftPress>
                ) : null}
              </View>
            </View>
          )}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
