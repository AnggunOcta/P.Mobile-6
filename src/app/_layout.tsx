import * as Notifications from "expo-notifications";
import { Stack, useRouter, useSegments } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AuthProvider, useAuth } from "../context/AuthContext";
import { CartProvider } from "../context/CartContext";
import { FavoriteProvider } from "../context/FavoriteContext";
import { NotificationProvider } from "../context/NotificationContext";
import { ProfileMediaProvider } from "../context/ProfileMediaContext";
import { RentalProvider } from "../context/RentalContext";
import { routeFromNotificationResponse } from "../lib/notifications";

function SplashScreen() {
  return (
    <View style={layoutStyles.splashContainer}>
      <View style={layoutStyles.splashCard}>
        <Image
          source={require("../../assets/images/sewakuy-splash-logo.png")}
          style={layoutStyles.splashLogo}
        />
      </View>
      <ActivityIndicator
        size="small"
        color="#ffffff"
        style={{ marginTop: 24 }}
      />
      <Text style={layoutStyles.splashText}>Sewa Mudah, Cepat & Aman</Text>
    </View>
  );
}
//Route Protection Guards
function RouteGuard({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const [isSplashVisible, setIsSplashVisible] = useState(true);

  useEffect(() => {
    // Tampilkan splash screen selama 1.5 detik saat peluncuran
    const timer = setTimeout(() => {
      setIsSplashVisible(false);
    }, 1500);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (isLoading || isSplashVisible) return;

    const inAuthGroup = segments[0] === "(auth)";
//melarang yg blm login tdk bisa masuk kehalaman  dan melarang yg sudah login
    if (!user && !inAuthGroup) {
      router.replace("/(auth)/login");
    } else if (user && inAuthGroup) {
      router.replace("/(tabs)");
    }
  }, [user, isLoading, isSplashVisible, segments]);

  const isReadyForNotificationRouting =
    !isLoading && !isSplashVisible && Boolean(user);
  const isReadyRef = useRef(isReadyForNotificationRouting);
  const routerRef = useRef(router);

  useEffect(() => {
    isReadyRef.current = isReadyForNotificationRouting;
    routerRef.current = router;
  }, [isReadyForNotificationRouting, router]);

  const handledResponseKeysRef = useRef<Set<string>>(new Set());
  const pendingResponseRef = useRef<Notifications.NotificationResponse | null>(
    null
  );
  const hasCheckedColdStartRef = useRef(false);

  // Modul 6 (Bagian 4.1 & 4.2): Listener Foreground dan Background/Tap + cleanup .remove()
  useEffect(() => {
    if (Platform.OS === "web") return;

    const handleNotificationResponse = (
      response: Notifications.NotificationResponse
    ) => {
      const responseKey = `${response.notification.request.identifier}:${response.actionIdentifier}`;
      if (handledResponseKeysRef.current.has(responseKey)) return;

      if (!isReadyRef.current) {
        pendingResponseRef.current = response;
        return;
      }

      handledResponseKeysRef.current.add(responseKey);
      routeFromNotificationResponse(response, routerRef.current);
    };

    const receivedSubscription =
      Notifications.addNotificationReceivedListener((notification) => {
        console.log(
          "Notifikasi diterima di foreground:",
          notification.request.content
        );
      });

    const responseSubscription =
      Notifications.addNotificationResponseReceivedListener((response) => {
        handleNotificationResponse(response);
      });

    return () => {
      receivedSubscription.remove();
      responseSubscription.remove();
    };
  }, []);

  // Modul 6 (Bagian 4.1 & 4.2): Penanganan Cold-Start saat aplikasi dibuka dari notifikasi
  useEffect(() => {
    if (Platform.OS === "web" || !isReadyForNotificationRouting) return;

    if (pendingResponseRef.current) {
      const pending = pendingResponseRef.current;
      pendingResponseRef.current = null;
      const pendingKey = `${pending.notification.request.identifier}:${pending.actionIdentifier}`;
      if (!handledResponseKeysRef.current.has(pendingKey)) {
        handledResponseKeysRef.current.add(pendingKey);
        routeFromNotificationResponse(pending, routerRef.current);
      }
    }

    if (hasCheckedColdStartRef.current) return;
    hasCheckedColdStartRef.current = true;

    let isMounted = true;
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!isMounted || !response) return;

        const responseKey = `${response.notification.request.identifier}:${response.actionIdentifier}`;
        if (handledResponseKeysRef.current.has(responseKey)) return;

        handledResponseKeysRef.current.add(responseKey);
        routeFromNotificationResponse(response, routerRef.current);
      })
      .catch((error) => {
        console.warn("Gagal memeriksa notifikasi cold-start:", error);
      });

    return () => {
      isMounted = false;
    };
  }, [isReadyForNotificationRouting]);

  if (isLoading || isSplashVisible) {
    return <SplashScreen />;
  }

  return <>{children}</>;
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RentalProvider>
        <FavoriteProvider>
          <CartProvider>
            <ProfileMediaProvider>
              <NotificationProvider>
                <RouteGuard>
                  <Stack screenOptions={{ headerShown: false }}>
                    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                    <Stack.Screen name="(auth)" options={{ headerShown: false }} />
                    <Stack.Screen
                      name="item/[id]"
                      options={{ headerShown: false }}
                    />
                    <Stack.Screen
                      name="kamera-profil"
                      options={{ headerShown: false }}
                    />
                    {/* Modul 6: Layar Pendaftaran & Pengujian Token Push */}
                    <Stack.Screen
                      name="push"
                      options={{ headerShown: false }}
                    />
                  </Stack>
                </RouteGuard>
              </NotificationProvider>
            </ProfileMediaProvider>
          </CartProvider>
        </FavoriteProvider>
      </RentalProvider>
    </AuthProvider>
  );
}

const layoutStyles = StyleSheet.create({
  splashContainer: {
    flex: 1,
    backgroundColor: "#1e3a8a", // Warna biru elegan sesuai permintaan
    alignItems: "center",
    justifyContent: "center",
  },
  splashCard: {
    backgroundColor: "#ffffff",
    borderRadius: 24,
    paddingHorizontal: 28,
    paddingVertical: 18,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  splashLogo: {
    width: 200,
    height: 80,
    resizeMode: "contain",
  },
  splashText: {
    color: "#bfdbfe",
    fontSize: 14,
    fontWeight: "600",
    marginTop: 14,
    letterSpacing: 0.5,
  },
});
