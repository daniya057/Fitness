import { useEffect, useRef } from "react";
import { BackHandler, Platform } from "react-native";

// Аппаратная «Назад» на Android закрывает оверлеи и плеер, а не приложение.
export function useBackClose(onClose, enabled = true) {
  const ref = useRef(onClose);
  ref.current = onClose;

  useEffect(() => {
    if (!enabled || Platform.OS !== "android") {
      return undefined;
    }
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (ref.current) {
        ref.current();
        return true;
      }
      return false;
    });
    return () => {
      sub.remove();
    };
  }, [enabled]);
}
