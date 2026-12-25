import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const CHUNK_SIZE = 1800;

function sanitizeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export async function loadPersistentJson<T>(
  rawKey: string,
  fallback: T
): Promise<T> {
  const key = sanitizeKey(rawKey);
  try {
    if (Platform.OS === "web") {
      if (typeof localStorage === "undefined") return fallback;
      const raw = localStorage.getItem(key) ?? localStorage.getItem(rawKey);
      return raw ? (JSON.parse(raw) as T) : fallback;
    }

    const countRaw = await SecureStore.getItemAsync(`${key}__count`);
    if (countRaw) {
      const count = Number(countRaw);
      if (Number.isInteger(count) && count > 0) {
        const chunks: string[] = [];
        for (let i = 0; i < count; i += 1) {
          const part = await SecureStore.getItemAsync(`${key}__${i}`);
          if (part === null) return fallback;
          chunks.push(part);
        }
        return JSON.parse(chunks.join("")) as T;
      }
    }

    const single = await SecureStore.getItemAsync(key);
    return single ? (JSON.parse(single) as T) : fallback;
  } catch (error) {
    console.warn(`Gagal memuat storage (${key}):`, error);
    return fallback;
  }
}

export async function savePersistentJson<T>(
  rawKey: string,
  value: T
): Promise<void> {
  const key = sanitizeKey(rawKey);
  try {
    const serialized = JSON.stringify(value);
    if (Platform.OS === "web") {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(key, serialized);
      }
      return;
    }

    const prevCountRaw = await SecureStore.getItemAsync(`${key}__count`);
    const prevCount = prevCountRaw ? Number(prevCountRaw) : 0;

    if (serialized.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(key, serialized);
      await SecureStore.deleteItemAsync(`${key}__count`).catch(() => {});
      for (let i = 0; i < prevCount; i += 1) {
        await SecureStore.deleteItemAsync(`${key}__${i}`).catch(() => {});
      }
      return;
    }

    const totalChunks = Math.ceil(serialized.length / CHUNK_SIZE);
    for (let i = 0; i < totalChunks; i += 1) {
      const slice = serialized.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      await SecureStore.setItemAsync(`${key}__${i}`, slice);
    }
    await SecureStore.setItemAsync(`${key}__count`, String(totalChunks));
    await SecureStore.deleteItemAsync(key).catch(() => {});

    for (let i = totalChunks; i < prevCount; i += 1) {
      await SecureStore.deleteItemAsync(`${key}__${i}`).catch(() => {});
    }
  } catch (error) {
    console.warn(`Gagal menyimpan storage (${key}):`, error);
  }
}

export async function removePersistentItem(rawKey: string): Promise<void> {
  const key = sanitizeKey(rawKey);
  try {
    if (Platform.OS === "web") {
      if (typeof localStorage !== "undefined") {
        localStorage.removeItem(key);
        localStorage.removeItem(rawKey);
      }
      return;
    }

    const prevCountRaw = await SecureStore.getItemAsync(`${key}__count`);
    const prevCount = prevCountRaw ? Number(prevCountRaw) : 0;
    await SecureStore.deleteItemAsync(key).catch(() => {});
    await SecureStore.deleteItemAsync(`${key}__count`).catch(() => {});
    for (let i = 0; i < prevCount; i += 1) {
      await SecureStore.deleteItemAsync(`${key}__${i}`).catch(() => {});
    }
  } catch (error) {
    console.warn(`Gagal menghapus storage (${key}):`, error);
  }
}
