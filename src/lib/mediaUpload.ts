import { Platform } from "react-native";
import { supabase } from "./supabase";

const STORAGE_BUCKET = "sewakuy-media";
const PRIVATE_KTP_BUCKET = "sewakuy-ktp";
export const PRIVATE_KTP_PREFIX = "private-ktp://";

export type StrictMediaUploadResult =
  | { ok: true; uri: string; isPrivate: boolean }
  | { ok: false; error: string };

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/^data:[^;]+;base64,/, "").replace(/\s/g, "");
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i += 1) {
    lookup[chars.charCodeAt(i)] = i;
  }

  let padding = 0;
  if (clean.endsWith("==")) padding = 2;
  else if (clean.endsWith("=")) padding = 1;

  const byteLength = Math.floor((clean.length * 3) / 4) - padding;
  const bytes = new Uint8Array(byteLength);

  let byteIndex = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = lookup[clean.charCodeAt(i)];
    const b = lookup[clean.charCodeAt(i + 1)];
    const c = lookup[clean.charCodeAt(i + 2)];
    const d = lookup[clean.charCodeAt(i + 3)];

    const triplet = (a << 18) | (b << 12) | (c << 6) | d;
    if (byteIndex < byteLength) bytes[byteIndex++] = (triplet >> 16) & 0xff;
    if (byteIndex < byteLength) bytes[byteIndex++] = (triplet >> 8) & 0xff;
    if (byteIndex < byteLength) bytes[byteIndex++] = triplet & 0xff;
  }

  return bytes;
}

async function uploadNativeFileViaFormData(
  bucket: string,
  localUri: string,
  filePath: string,
  contentType: string
): Promise<boolean> {
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || "";
  const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!supabaseUrl || !supabaseAnonKey) return false;

  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) return false;

  const fileName = filePath.split("/").pop() || `upload-${Date.now()}.bin`;

  const formData = new FormData();
  formData.append("file", {
    uri: localUri,
    name: fileName,
    type: contentType,
  } as unknown as Blob);

  const response = await fetch(
    `${supabaseUrl}/storage/v1/object/${bucket}/${filePath}`,
    {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
        "x-upsert": "true",
      },
      body: formData,
    }
  );

  if (!response.ok) {
    console.warn("Native FormData upload gagal dengan status:", response.status);
    return false;
  }

  return true;
}

async function uploadObjectToBucket(
  bucket: string,
  filePath: string,
  localUri: string,
  contentType: string,
  isVideo: boolean,
  base64?: string | null
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    if (Platform.OS !== "web" && (isVideo || !base64)) {
      const uploadedNative = await uploadNativeFileViaFormData(
        bucket,
        localUri,
        filePath,
        contentType
      );
      if (uploadedNative) {
        return { ok: true };
      }
    }

    let payload: Uint8Array | ArrayBuffer;
    if (!isVideo && base64) {
      payload = base64ToUint8Array(base64);
    } else {
      const response = await fetch(localUri);
      payload = await response.arrayBuffer();
    }

    const { error } = await supabase.storage
      .from(bucket)
      .upload(filePath, payload, {
        contentType,
        upsert: true,
      });

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal mengunggah berkas ke penyimpanan server.",
    };
  }
}

/**
 * Unggahan ketat ke cloud untuk bukti KTP (bucket privat) dan video kondisi pengembalian.
 * Jika unggahan ke server gagal, TIDAK menganggap URI lokal (`file://`) sebagai bukti berhasil.
 */
export async function uploadMediaToCloudStrict(
  localUri: string,
  folder: "ktp" | "videos",
  options?: {
    base64?: string | null;
    mimeType?: string | null;
    ownerUserId?: string | null;
  }
): Promise<StrictMediaUploadResult> {
  const cleanUri = localUri.trim();
  if (!cleanUri) {
    return { ok: false, error: "Berkas tidak ditemukan." };
  }

  if (cleanUri.startsWith(PRIVATE_KTP_PREFIX)) {
    return { ok: true, uri: cleanUri, isPrivate: true };
  }

  if (cleanUri.startsWith("https://") || cleanUri.startsWith("http://")) {
    return {
      ok: true,
      uri: cleanUri,
      isPrivate: folder === "ktp",
    };
  }

  const isVideo =
    folder === "videos" || Boolean(options?.mimeType?.startsWith("video/"));
  const contentType =
    options?.mimeType ?? (isVideo ? "video/mp4" : "image/jpeg");
  const ext = isVideo
    ? contentType.includes("quicktime")
      ? "mov"
      : "mp4"
    : "jpg";

  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  if (folder === "ktp") {
    const { data: sessionData } = await supabase.auth.getSession();
    const uid = options?.ownerUserId || sessionData.session?.user?.id;
    if (!uid) {
      return {
        ok: false,
        error: "Sesi login diperlukan sebelum mengunggah foto KTP.",
      };
    }

    const privatePath = `${uid}/ktp-${uniqueSuffix}.${ext}`;
    const privateResult = await uploadObjectToBucket(
      PRIVATE_KTP_BUCKET,
      privatePath,
      cleanUri,
      contentType,
      false,
      options?.base64
    );

    if (privateResult.ok) {
      return {
        ok: true,
        uri: `${PRIVATE_KTP_PREFIX}${PRIVATE_KTP_BUCKET}/${privatePath}`,
        isPrivate: true,
      };
    }

    return {
      ok: false,
      error: `Unggahan foto KTP ke penyimpanan privat gagal (${privateResult.error}). Pastikan bucket privat "${PRIVATE_KTP_BUCKET}" aktif.`,
    };
  }

  // Video kondisi barang (After/Before) wajib berhasil terunggah ke Storage cloud
  const videoPath = `videos/${uniqueSuffix}.${ext}`;
  const videoResult = await uploadObjectToBucket(
    STORAGE_BUCKET,
    videoPath,
    cleanUri,
    contentType,
    true,
    options?.base64
  );

  if (!videoResult.ok) {
    return {
      ok: false,
      error: `Unggahan video kondisi gagal (${videoResult.error}). Video lokal di HP tidak dapat digunakan sebagai bukti resmi.`,
    };
  }

  const { data } = supabase.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(videoPath);

  if (!data?.publicUrl) {
    return {
      ok: false,
      error: "URL video cloud tidak tersedia setelah unggahan.",
    };
  }

  return { ok: true, uri: data.publicUrl, isPrivate: false };
}

/**
 * Mengubah path privat KTP (`private-ktp://bucket/path`) menjadi signed URL berumur singkat (5 menit)
 * untuk pihak berwenang (Admin / pemilik pengajuan sesuai RLS Storage).
 */
export async function resolveSignedPrivateMediaUrl(
  storedPathOrUri: string,
  expiresInSeconds = 300
): Promise<string | null> {
  const clean = storedPathOrUri.trim();
  if (!clean) return null;

  if (clean.startsWith(PRIVATE_KTP_PREFIX)) {
    const rest = clean.slice(PRIVATE_KTP_PREFIX.length);
    const slashIdx = rest.indexOf("/");
    if (slashIdx <= 0) return null;
    const bucket = rest.slice(0, slashIdx);
    const path = rest.slice(slashIdx + 1);
    try {
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrl(path, expiresInSeconds);
      if (!error && data?.signedUrl) {
        return data.signedUrl;
      }
    } catch (err) {
      console.warn("Gagal membuat signed URL KTP:", err);
    }
    return null;
  }

  if (clean.startsWith("https://") || clean.startsWith("http://")) {
    return clean;
  }

  return null;
}

export async function uploadMediaToCloud(
  localUri: string,
  folder: "listings" | "ktp" | "chat" | "videos",
  options?: { base64?: string | null; mimeType?: string | null }
): Promise<string> {
  if (
    localUri.startsWith("http://") ||
    localUri.startsWith("https://") ||
    localUri.startsWith("data:") ||
    localUri.startsWith(PRIVATE_KTP_PREFIX)
  ) {
    return localUri;
  }

  const isVideo =
    folder === "videos" || Boolean(options?.mimeType?.startsWith("video/"));
  const contentType =
    options?.mimeType ?? (isVideo ? "video/mp4" : "image/jpeg");
  const ext = isVideo
    ? contentType.includes("quicktime")
      ? "mov"
      : "mp4"
    : "jpg";
  const filePath = `${folder}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.${ext}`;

  const result = await uploadObjectToBucket(
    STORAGE_BUCKET,
    filePath,
    localUri,
    contentType,
    isVideo,
    options?.base64
  );

  if (result.ok) {
    const { data } = supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(filePath);
    if (data?.publicUrl) {
      return data.publicUrl;
    }
  } else {
    console.warn("Upload ke Supabase Storage dilewati:", result.error);
  }

  if (!isVideo && options?.base64) {
    return `data:${contentType};base64,${options.base64}`;
  }

  return localUri;
}
