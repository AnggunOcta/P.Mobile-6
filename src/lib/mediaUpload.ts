import { Platform } from "react-native";
import { supabase } from "./supabase";

const STORAGE_BUCKET = "sewakuy-media";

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
  localUri: string,
  filePath: string,
  contentType: string
): Promise<string | null> {
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || "";
  const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!supabaseUrl || !supabaseAnonKey) return null;

  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token ?? supabaseAnonKey;
  const fileName = filePath.split("/").pop() || `upload-${Date.now()}.mp4`;

  const formData = new FormData();
  formData.append("file", {
    uri: localUri,
    name: fileName,
    type: contentType,
  } as unknown as Blob);

  const response = await fetch(
    `${supabaseUrl}/storage/v1/object/${STORAGE_BUCKET}/${filePath}`,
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
    const errText = await response.text().catch(() => "");
    console.warn("Native FormData upload gagal:", response.status, errText);
    return null;
  }

  const { data } = supabase.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(filePath);
  return data?.publicUrl ?? null;
}

export async function uploadMediaToCloud(
  localUri: string,
  folder: "listings" | "ktp" | "chat" | "videos",
  options?: { base64?: string | null; mimeType?: string | null }
): Promise<string> {
  if (
    localUri.startsWith("http://") ||
    localUri.startsWith("https://") ||
    localUri.startsWith("data:")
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

  try {
    // Di Android/iOS, gunakan native FormData untuk video (atau gambar tanpa base64)
    if (Platform.OS !== "web" && (isVideo || !options?.base64)) {
      const publicUrl = await uploadNativeFileViaFormData(
        localUri,
        filePath,
        contentType
      );
      if (publicUrl) {
        return publicUrl;
      }
    }

    let payload: Uint8Array | ArrayBuffer;
    if (!isVideo && options?.base64) {
      payload = base64ToUint8Array(options.base64);
    } else {
      const response = await fetch(localUri);
      payload = await response.arrayBuffer();
    }

    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, payload, {
        contentType,
        upsert: true,
      });

    if (!error) {
      const { data } = supabase.storage
        .from(STORAGE_BUCKET)
        .getPublicUrl(filePath);
      if (data?.publicUrl) {
        return data.publicUrl;
      }
    } else {
      console.warn("Supabase Storage upload error:", error.message);
    }
  } catch (error) {
    console.warn("Upload ke Supabase Storage dilewati, pakai fallback:", error);
  }

  if (!isVideo && options?.base64) {
    return `data:${contentType};base64,${options.base64}`;
  }

  return localUri;
}
