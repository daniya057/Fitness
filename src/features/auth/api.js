import { Platform } from "react-native";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import links from "../../../keys/links.json";

const TOKEN_KEY = "fitness.auth.token";
const PROD_API_URL = "https://fitnes1.onrender.com";
const TIMEOUT_MS = 30000;

function isLoopback(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

// Туннель Expo Go / ngrok не отдаёт наш API на своём порту — идём на прод.
function isTunnelHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  if (!host) {
    return false;
  }
  return (
    host === "exp.host" ||
    host.endsWith(".exp.host") ||
    host.endsWith(".exp.direct") ||
    host.endsWith(".ngrok.io") ||
    host.endsWith(".ngrok-free.app") ||
    host.endsWith(".ngrok.app") ||
    host.endsWith(".trycloudflare.com") ||
    host.endsWith(".loca.lt") ||
    host.includes("tunnel")
  );
}

function normalizeUrl(raw) {
  return String(raw || "").trim().replace(/\/+$/, "");
}

function configuredApi() {
  return normalizeUrl(process.env.EXPO_PUBLIC_API_URL);
}

function hostFromExpo() {
  const candidates = [
    Constants.expoConfig?.hostUri,
    Constants.easConfig?.projectId && Constants.expoConfig?.extra?.expoClient?.hostUri,
    Constants.manifest2?.extra?.expoClient?.hostUri,
    Constants.manifest?.debuggerHost,
    Constants.linkingUri,
  ];
  for (const raw of candidates) {
    const value = String(raw || "");
    const match = value.match(/(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?/);
    if (match && !isLoopback(match[1])) {
      return match[1];
    }
    try {
      const url = new URL(value.includes("://") ? value : `http://${value}`);
      if (url.hostname && !isLoopback(url.hostname) && !isTunnelHost(url.hostname)) {
        return url.hostname;
      }
    } catch {
      // следующий кандидат
    }
  }
  return "";
}

function lanApiFromLinks() {
  const port = links.apiPort || 8787;
  const host = hostFromExpo();
  if (host) {
    return `http://${host}:${port}`;
  }
  const configured = normalizeUrl(links.api);
  if (!configured) {
    return PROD_API_URL;
  }
  try {
    const hostname = new URL(configured).hostname;
    if (isLoopback(hostname) || isTunnelHost(hostname)) {
      return PROD_API_URL;
    }
  } catch {
    return PROD_API_URL;
  }
  return configured;
}

function resolveApiUrl() {
  const loc = globalThis.location;
  const configured = configuredApi();

  if (Platform.OS !== "web") {
    if (configured) {
      try {
        if (!isLoopback(new URL(configured).hostname)) {
          return configured;
        }
      } catch {
        // неверный EXPO_PUBLIC_API_URL — пробуем LAN / прод
      }
    }
    return lanApiFromLinks();
  }

  if (configured) {
    try {
      const host = new URL(configured).hostname;
      if (!isLoopback(host) || !loc?.hostname || isLoopback(loc.hostname)) {
        return configured;
      }
    } catch {
      // Неверный EXPO_PUBLIC_API_URL — идём дальше.
    }
  }

  if (!loc?.hostname) {
    return PROD_API_URL;
  }

  if (isLoopback(loc.hostname)) {
    const webPort = String(links.webPort || 8081);
    const pagePort = loc.port || (loc.protocol === "https:" ? "443" : "80");
    if (pagePort === webPort) {
      return `http://${loc.hostname}:${links.apiPort || 8787}`;
    }
    return `${loc.protocol}//${loc.hostname}:${links.apiPort || 8787}`;
  }

  return PROD_API_URL;
}

export const API_URL = resolveApiUrl();

export async function readToken() {
  if (Platform.OS === "web") {
    try {
      return globalThis.localStorage?.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  }
  try {
    return (await SecureStore.getItemAsync(TOKEN_KEY)) || "";
  } catch {
    return "";
  }
}

export async function writeToken(token) {
  if (Platform.OS === "web") {
    try {
      if (token) {
        globalThis.localStorage?.setItem(TOKEN_KEY, token);
      } else {
        globalThis.localStorage?.removeItem(TOKEN_KEY);
      }
    } catch {
      // На вебе без localStorage сессия живёт только в памяти.
    }
    return;
  }
  try {
    if (token) {
      await SecureStore.setItemAsync(TOKEN_KEY, token);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    }
  } catch {
    // Нативный стор недоступен — сессия только в памяти.
  }
}

export async function api(path, { method = "GET", token, body, timeoutMs = TIMEOUT_MS } = {}) {
  const baseUrl = API_URL || PROD_API_URL;
  const cleanPath = String(path || "").startsWith("/") ? String(path || "") : `/${String(path || "")}`;
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (/ngrok/i.test(baseUrl)) {
    headers["ngrok-skip-browser-warning"] = "1";
  }

  // Холодный старт Render бывает долгим — не ждём вечно, но даём шанс проснуться.
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), Math.max(1000, Number(timeoutMs) || TIMEOUT_MS)) : null;
  let response;
  try {
    response = await fetch(`${baseUrl}${cleanPath}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller?.signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("Сервер долго не отвечает. Попробуй ещё раз.");
    }
    throw new Error("Нет связи с сервером. Проверь интернет.");
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Не получилось связаться с сервером");
    error.status = response.status;
    if (data.code) {
      error.code = data.code;
    }
    throw error;
  }
  return data;
}
