import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useBackClose } from "../../lib/back";
import { GhostButton, PrimaryButton } from "../../ui/kit";
import { glassStyle } from "../../ui/Glass";
import { cleanBarcode, lookupBarcode } from "./barcode";

const BARCODE_TYPES = ["ean13", "ean8", "upc_a", "upc_e", "code128"];
const native = Platform.OS !== "web";

export function BarcodeScan({ onClose, onFood }) {
  const hostRef = useRef(null);
  const [, requestPermission] = useCameraPermissions();
  const [digits, setDigits] = useState("");
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState("Наведи камеру на штрихкод или введи цифры.");
  const [error, setError] = useState("");
  const [camState, setCamState] = useState("starting");

  const onFoodRef = useRef(onFood);
  onFoodRef.current = onFood;
  const lockedRef = useRef(false);
  const lastHitRef = useRef({ code: "", at: 0 });

  useBackClose(onClose);

  const lookup = async (raw) => {
    if (lockedRef.current) {
      return;
    }
    const code = cleanBarcode(raw);
    if (!code) {
      return;
    }
    const now = Date.now();
    if (lastHitRef.current.code === code && now - lastHitRef.current.at < 2200) {
      return;
    }
    lastHitRef.current = { code, at: now };
    lockedRef.current = true;
    setDigits(code);
    setBusy(true);
    setError("");
    try {
      const food = await lookupBarcode(code);
      lockedRef.current = false;
      setBusy(false);
      onFoodRef.current(food);
    } catch (err) {
      lockedRef.current = false;
      setBusy(false);
      setError(err.message || "Не нашли в базе, поищи названием");
    }
  };
  const lookupRef = useRef(lookup);
  lookupRef.current = lookup;

  const askPermission = () => {
    setCamState("starting");
    return requestPermission()
      .then((result) => {
        if (result?.granted) {
          setCamState("ready");
          setHint("Наведи на штрихкод — код подхватится сам.");
          return;
        }
        setCamState("denied");
        setHint("Нет доступа к камере. Разреши её или введи цифры с пачки.");
      })
      .catch(() => {
        setCamState("error");
        setHint("Камера недоступна. Введи цифры с пачки.");
      });
  };

  useEffect(() => {
    if (!native) {
      return undefined;
    }
    let alive = true;
    requestPermission()
      .then((result) => {
        if (!alive) {
          return;
        }
        if (result?.granted) {
          setCamState("ready");
          setHint("Наведи на штрихкод — код подхватится сам.");
        } else {
          setCamState("denied");
          setHint("Нет доступа к камере. Разреши её или введи цифры с пачки.");
        }
      })
      .catch(() => {
        if (alive) {
          setCamState("error");
          setHint("Камера недоступна. Введи цифры с пачки.");
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (native) {
      return undefined;
    }
    const node = hostRef.current;
    if (!node || typeof document === "undefined") {
      setCamState("error");
      setHint("Камера недоступна. Введи цифры с пачки.");
      return undefined;
    }

    setCamState("starting");
    const video = document.createElement("video");
    video.setAttribute("playsinline", "true");
    video.setAttribute("webkit-playsinline", "true");
    video.setAttribute("autoplay", "true");
    video.setAttribute("muted", "true");
    video.style.width = "100%";
    video.style.height = "220px";
    video.style.objectFit = "cover";
    video.style.borderRadius = "22px";
    node.appendChild(video);

    let controls = null;
    let cancelled = false;

    const stop = () => {
      try {
        controls?.stop();
      } catch {
        // поток уже закрыт
      }
      controls = null;
      video.remove();
    };

    (async () => {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const { BarcodeFormat, DecodeHintType } = await import("@zxing/library");
        if (cancelled) {
          return;
        }
        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
          BarcodeFormat.CODE_128,
        ]);
        const reader = new BrowserMultiFormatReader(hints);
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } }, audio: false },
          video,
          (result) => {
            if (result) {
              lookupRef.current(result.getText());
            }
          }
        );
        if (cancelled) {
          stop();
          return;
        }
        setCamState("ready");
        setHint("Наведи на штрихкод — код подхватится сам.");
      } catch {
        if (!cancelled) {
          setCamState("error");
          setHint("Нет доступа к камере. Разреши её или введи цифры. Нужен https (ссылка share).");
        }
      }
    })();

    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  const search = async () => {
    await lookup(digits);
  };

  const showCamera = native ? camState === "ready" : camState === "ready" || camState === "starting";

  return (
    <KeyboardAvoidingView
      className="absolute inset-0 z-20 justify-end bg-ink/50"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View
        className="rounded-t-[28px]"
        style={[glassStyle({ borderRadius: 16, backgroundColor: "rgba(30,38,29,0.94)" }), { maxHeight: "94%" }]}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, paddingTop: 20 }}
        >
          <Text className="text-[20px] font-semibold text-cream">Сканер</Text>
          <Text className="mt-2 text-[14px] leading-5 text-sage">{hint}</Text>
          {showCamera ? (
            <View
              ref={hostRef}
              className="mt-4 h-[220px] overflow-hidden rounded-[14px]"
              style={{ backgroundColor: "rgba(237,231,214,0.06)" }}
            >
              {native ? (
                <CameraView
                  style={{ flex: 1 }}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
                  onBarcodeScanned={({ data }) => lookupRef.current(data)}
                />
              ) : null}
            </View>
          ) : null}
          {native && (camState === "denied" || camState === "error") ? (
            <View className="mt-4">
              <GhostButton glass label="Разрешить камеру" onPress={askPermission} />
            </View>
          ) : null}
          <TextInput
            value={digits}
            onChangeText={(value) => setDigits(cleanBarcode(value))}
            keyboardType="number-pad"
            placeholder="Цифры с пачки"
            placeholderTextColor="#A9B29C"
            className="mt-4 rounded-[14px] px-4 text-[16px] text-cream"
            style={[glassStyle({ variant: "fill", borderRadius: 11 }), { minHeight: 48 }]}
          />
          {error ? <Text className="mt-3 text-[14px] text-accent">{error}</Text> : null}
          <View className="mt-5">
            <PrimaryButton label="Найти" onPress={search} busy={busy} disabled={digits.length < 8} />
          </View>
          <View className="mt-3">
            <GhostButton glass label="Закрыть" onPress={onClose} />
          </View>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
