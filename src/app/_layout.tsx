import * as Notifications from "expo-notifications";
import { Stack, useRouter, useSegments } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import AnimatedSplashScreen from "../components/AnimatedSplashScreen";
import { AuthProvider, useAuth } from "../context/AuthContext";
import { CartProvider } from "../context/CartContext";
import {
  NotificationProvider,
  useNotifications,
} from "../context/NotificationContext";
import { PlatformProvider } from "../context/PlatformContext";
import { ProfileMediaProvider } from "../context/ProfileMediaContext";
import { RentalProvider } from "../context/RentalContext";
import {
  routeFromNotificationResponse,
  syncExistingPushTokenIfGranted,
} from "../lib/notifications";

//Route Protection Guards
function RouteGuard({ children }: { children: React.ReactNode }) {
  const { user, isAdmin, isLoading, isRoleLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const [isSplashVisible, setIsSplashVisible] = useState(true);

  const handleSplashFinish = useCallback(() => {
    setIsSplashVisible(false);
  }, []);

  useEffect(() => {
    if (isLoading || isRoleLoading) return;

    const segmentList: string[] = [...segments];
    const firstSegment = segmentList[0];
    const secondSegment = segmentList[1];
    const inAuthGroup = firstSegment === "(auth)";
    const isPublicCatalog =
      (firstSegment === "(tabs)" &&
        (!secondSegment ||
          secondSegment === "index" ||
          secondSegment === "explore")) ||
      firstSegment === "item" ||
      firstSegment === "owner";
    const isAdminRoute =
      firstSegment === "admin-panel" ||
      (firstSegment === "(tabs)" && secondSegment === "admin");
    const isShopperOnlyTab =
      firstSegment === "(tabs)" &&
      (!secondSegment ||
        secondSegment === "index" ||
        secondSegment === "sewa-saya" ||
        secondSegment === "keranjang" ||
        secondSegment === "explore");

    if (!user && !inAuthGroup && !isPublicCatalog) {
      router.replace("/(auth)/login");
    } else if (user && inAuthGroup) {
      router.replace(isAdmin ? "/(tabs)/admin" : "/(tabs)");
    } else if (user && isAdmin && isShopperOnlyTab) {
      router.replace("/(tabs)/admin");
    } else if (user && isAdminRoute && !isAdmin) {
      router.replace("/(tabs)");
    }
  }, [user, isAdmin, isLoading, isRoleLoading, segments, router]);

  const { refreshNotifications } = useNotifications();
  const isReadyForNotificationRouting =
    !isLoading && !isRoleLoading && !isSplashVisible && Boolean(user);
  const isReadyRef = useRef(isReadyForNotificationRouting);
  const isAdminRef = useRef(isAdmin);
  const routerRef = useRef(router);
  const refreshNotificationsRef = useRef(refreshNotifications);

  useEffect(() => {
    isReadyRef.current = isReadyForNotificationRouting;
    isAdminRef.current = isAdmin;
    routerRef.current = router;
    refreshNotificationsRef.current = refreshNotifications;
  }, [isReadyForNotificationRouting, isAdmin, router, refreshNotifications]);

  // Sinkronkan ExponentPushToken secara diam-diam jika user sudah mengizinkan notifikasi
  useEffect(() => {
    if (Platform.OS === "web" || !user?.email) return;
    void syncExistingPushTokenIfGranted(user.email, user.id);
  }, [user?.id, user?.email]);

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
      routeFromNotificationResponse(response, routerRef.current, {
        isAdmin: isAdminRef.current,
      });
    };

    let receivedSubscription: Notifications.EventSubscription | null = null;
    let responseSubscription: Notifications.EventSubscription | null = null;

    try {
      receivedSubscription = Notifications.addNotificationReceivedListener(
        (notification) => {
          console.log(
            "Notifikasi diterima di foreground:",
            notification.request.content
          );
          void refreshNotificationsRef.current();
        }
      );

      responseSubscription =
        Notifications.addNotificationResponseReceivedListener((response) => {
          handleNotificationResponse(response);
        });
    } catch (error) {
      console.warn("Listener notifikasi tidak tersedia:", error);
    }

    return () => {
      receivedSubscription?.remove();
      responseSubscription?.remove();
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
        routeFromNotificationResponse(pending, routerRef.current, {
          isAdmin: isAdminRef.current,
        });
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
        routeFromNotificationResponse(response, routerRef.current, {
          isAdmin: isAdminRef.current,
        });
      })
      .catch((error) => {
        console.warn("Gagal memeriksa notifikasi cold-start:", error);
      });

    return () => {
      isMounted = false;
    };
  }, [isReadyForNotificationRouting]);

  return (
    <View style={{ flex: 1 }}>
      {!isLoading && !isRoleLoading ? children : null}
      {isSplashVisible ? (
        <AnimatedSplashScreen
          isAppReady={!isLoading && !isRoleLoading}
          onFinish={handleSplashFinish}
        />
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RentalProvider>
        <CartProvider>
          <ProfileMediaProvider>
              <NotificationProvider>
                <PlatformProvider>
                  <RouteGuard>
                    <Stack screenOptions={{ headerShown: false }}>
                      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
                      <Stack.Screen
                        name="item/[id]"
                        options={{ headerShown: false }}
                      />
                      <Stack.Screen
                        name="owner/[ownerKey]"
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
                      <Stack.Screen
                        name="notifikasi-keranjang"
                        options={{ headerShown: false }}
                      />
                      <Stack.Screen
                        name="peringatan"
                        options={{ headerShown: false }}
                      />
                      <Stack.Screen
                        name="admin-panel"
                        options={{ headerShown: false }}
                      />
                      <Stack.Screen
                        name="chats"
                        options={{ headerShown: false }}
                      />
                      <Stack.Screen
                        name="chat/[itemId]"
                        options={{ headerShown: false }}
                      />
                      <Stack.Screen
                        name="receipt/[orderId]"
                        options={{ headerShown: false }}
                      />
                    </Stack>
                  </RouteGuard>
                </PlatformProvider>
              </NotificationProvider>
          </ProfileMediaProvider>
        </CartProvider>
      </RentalProvider>
    </AuthProvider>
  );
}
