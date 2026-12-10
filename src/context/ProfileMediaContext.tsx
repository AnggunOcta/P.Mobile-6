import type * as DocumentPicker from "expo-document-picker";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import { useAuth } from "./AuthContext";

interface ProfileMediaContextType {
  profilePhotoUri: string | null;
  setProfilePhotoUri: (uri: string | null) => void;
  verificationDoc: DocumentPicker.DocumentPickerAsset | null;
  setVerificationDoc: (doc: DocumentPicker.DocumentPickerAsset | null) => void;
}

const ProfileMediaContext = createContext<ProfileMediaContextType | null>(null);

export function ProfileMediaProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [photoByUser, setPhotoByUser] = useState<Record<string, string | null>>({});
  const [docByUser, setDocByUser] = useState<
    Record<string, DocumentPicker.DocumentPickerAsset | null>
  >({});

  const userKey = user?.id ?? "guest";
  const webPhotoStorageKey = `@sewakuy_profile_photo_${userKey}`;

  // Pulihkan foto profil di web jika tersedia
  useEffect(() => {
    if (Platform.OS !== "web" || typeof localStorage === "undefined") return;
    try {
      const savedUri = localStorage.getItem(webPhotoStorageKey);
      if (savedUri) {
        setPhotoByUser((prev) => ({ ...prev, [userKey]: savedUri }));
      }
    } catch {
      // Abaikan jika storage web tidak tersedia
    }
  }, [userKey, webPhotoStorageKey]);

  const setProfilePhotoUri = useCallback(
    (uri: string | null) => {
      setPhotoByUser((prev) => ({ ...prev, [userKey]: uri }));
      if (Platform.OS === "web" && typeof localStorage !== "undefined") {
        try {
          if (uri) {
            localStorage.setItem(webPhotoStorageKey, uri);
          } else {
            localStorage.removeItem(webPhotoStorageKey);
          }
        } catch {
          // Abaikan jika ukuran URI melebihi kuota storage web
        }
      }
    },
    [userKey, webPhotoStorageKey]
  );

  const setVerificationDoc = useCallback(
    (doc: DocumentPicker.DocumentPickerAsset | null) => {
      setDocByUser((prev) => ({ ...prev, [userKey]: doc }));
    },
    [userKey]
  );

  const profilePhotoUri = photoByUser[userKey] ?? null;
  const verificationDoc = docByUser[userKey] ?? null;

  const value = useMemo(
    () => ({
      profilePhotoUri,
      setProfilePhotoUri,
      verificationDoc,
      setVerificationDoc,
    }),
    [profilePhotoUri, setProfilePhotoUri, verificationDoc, setVerificationDoc]
  );

  return (
    <ProfileMediaContext.Provider value={value}>
      {children}
    </ProfileMediaContext.Provider>
  );
}

export function useProfileMedia(): ProfileMediaContextType {
  const context = useContext(ProfileMediaContext);
  if (!context) {
    throw new Error("useProfileMedia harus digunakan di dalam ProfileMediaProvider.");
  }
  return context;
}
