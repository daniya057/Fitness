import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

// На вебе — localStorage, на телефоне — SecureStore с синхронным кэшем в памяти.
const memory = new Map();
const dirty = new Set();
const pending = new Map();
const isWeb = Platform.OS === "web";

function webStore() {
  if (!isWeb) {
    return null;
  }
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export function readKey(key) {
  const store = webStore();
  if (store) {
    try {
      return store.getItem(key) || "";
    } catch {
      // приватный режим Safari может запрещать чтение
    }
  }
  return memory.get(key) || "";
}

export function writeKey(key, value) {
  const text = value == null ? "" : String(value);
  const store = webStore();
  if (isWeb) {
    if (store) {
      try {
        if (text) {
          store.setItem(key, text);
        } else {
          store.removeItem(key);
        }
      } catch {
        // без localStorage значение живёт только в памяти
      }
    }
    if (text) {
      memory.set(key, text);
    } else {
      memory.delete(key);
    }
    return;
  }
  dirty.add(key);
  if (text) {
    memory.set(key, text);
  } else {
    memory.delete(key);
  }
  const work = text ? SecureStore.setItemAsync(key, text) : SecureStore.deleteItemAsync(key);
  work.catch(() => {});
}

export function removeKey(key) {
  writeKey(key, "");
}

export function hydrateKeys(keys) {
  const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  if (isWeb) {
    return Promise.resolve();
  }
  const jobs = list.map((key) => {
    if (pending.has(key)) {
      return pending.get(key);
    }
    const job = SecureStore.getItemAsync(key)
      .then((saved) => {
        if (saved && !dirty.has(key) && !memory.has(key)) {
          memory.set(key, saved);
        }
      })
      .catch(() => {})
      .finally(() => {
        pending.delete(key);
      });
    pending.set(key, job);
    return job;
  });
  return Promise.all(jobs);
}
