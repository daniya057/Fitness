import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { api } from "../auth/api";

const MAX_DATA_CHARS = 4600000;

export async function pickFoodPhoto(source = "library") {
  let result;
  if (Platform.OS === "web") {
    if (source === "camera") {
      throw new Error("На вебе камеру для фото лучше открыть в приложении телефона");
    }
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.4,
      base64: true,
    });
  } else if (source === "camera") {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new Error("Нужен доступ к камере");
    }
    result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 0.4,
      base64: true,
    });
  } else {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      throw new Error("Нужен доступ к фото");
    }
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.4,
      base64: true,
    });
  }
  if (result?.canceled) {
    return null;
  }
  const asset = result?.assets && result.assets[0];
  if (!asset?.base64) {
    throw new Error("Фото не прочиталось. Попробуй другое.");
  }
  const mime = asset.mimeType && asset.mimeType.startsWith("image/") ? asset.mimeType : "image/jpeg";
  const data = `data:${mime};base64,${asset.base64}`;
  if (data.length > MAX_DATA_CHARS) {
    throw new Error("Фото слишком большое. Выбери фото поменьше или сделай скриншот.");
  }
  return { data, uri: asset.uri || data };
}

export async function recognizeFoodPhoto(data, token, description = "") {
  return api("/foods/photo", {
    method: "POST",
    token,
    body: { image: data, description: String(description || "").trim().slice(0, 300) },
    timeoutMs: 50000,
  });
}

export function photoFoodToCatalog(item, baseGrams, index = 0) {
  const grams = Math.max(1, Number(baseGrams) || 1);
  const factor = 100 / grams;
  const round1 = (value) => Math.round((Number(value) || 0) * factor * 10) / 10;
  return {
    id: `photo-${Date.now().toString(36)}-${index}`,
    name: item.name,
    category: "photo",
    kcal: Math.round((Number(item.kcal) || 0) * factor),
    protein: round1(item.protein),
    fat: round1(item.fat),
    carbs: round1(item.carbs),
    source: "photo",
  };
}
