import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { Platform } from "react-native";
import { useAuth } from "../../context/AuthContext";

export default function TabLayout() {
  const { isAdmin } = useAuth();
  const activeColor = isAdmin ? "#1e3a8a" : "#2e7d32";
  const inactiveColor = "#8e8e93";

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: activeColor,
        tabBarInactiveTintColor: inactiveColor,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "700",
          marginTop: -2,
          marginBottom: 4,
        },
        tabBarStyle: {
          position: "absolute",
          bottom: Platform.OS === "ios" ? 22 : 14,
          left: isAdmin ? 48 : 16,
          right: isAdmin ? 48 : 16,
          elevation: 10,
          backgroundColor: isAdmin ? "#0f172a" : "#ffffff",
          borderRadius: 35,
          height: 66,
          paddingTop: 8,
          paddingBottom: 6,
          borderTopWidth: 0,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.14,
          shadowRadius: 12,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          href: isAdmin ? null : undefined,
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "home" : "home-outline"}
              size={23}
              color={focused ? activeColor : inactiveColor}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="sewa-saya"
        options={{
          title: "Pesanan",
          href: isAdmin ? null : undefined,
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "newspaper" : "newspaper-outline"}
              size={23}
              color={focused ? activeColor : inactiveColor}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="keranjang"
        options={{
          title: "Keranjang",
          href: isAdmin ? null : undefined,
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "cart" : "cart-outline"}
              size={23}
              color={focused ? activeColor : inactiveColor}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="disukai"
        options={{
          title: "Favorite",
          href: isAdmin ? null : undefined,
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "heart" : "heart-outline"}
              size={23}
              color={focused ? activeColor : inactiveColor}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="admin"
        options={{
          title: "Dashboard",
          href: isAdmin ? undefined : null,
          tabBarActiveTintColor: "#60a5fa",
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "shield-checkmark" : "shield-checkmark-outline"}
              size={23}
              color={focused ? "#60a5fa" : "#94a3b8"}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profil"
        options={{
          title: isAdmin ? "Akun Admin" : "Profile",
          tabBarActiveTintColor: isAdmin ? "#60a5fa" : activeColor,
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "person" : "person-outline"}
              size={23}
              color={
                isAdmin
                  ? focused
                    ? "#60a5fa"
                    : "#94a3b8"
                  : focused
                    ? activeColor
                    : inactiveColor
              }
            />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}
