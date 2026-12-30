import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { UserRole } from "../../context/AuthContext";
import { supabase } from "../../lib/supabase";

const EMERALD = "#00B14F";
const EMERALD_LIGHT = "#10B981";
const EMERALD_SOFT = "#ECFDF5";
const CHARCOAL = "#0F172A";
const SLATE = "#64748B";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [selectedRole, setSelectedRole] = useState<UserRole>("user");
  const [isRegistering, setIsRegistering] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<
    "name" | "email" | "password" | null
  >(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Lazy state untuk animasi masuk halus (kompatibel penuh dengan React Compiler)
  const [anim] = useState(() => ({
    headerOpacity: new Animated.Value(0),
    headerTranslateY: new Animated.Value(-18),
    formOpacity: new Animated.Value(0),
    formTranslateY: new Animated.Value(24),
    heroFloatY: new Animated.Value(0),
  }));

  useEffect(() => {
    const entrance = Animated.parallel([
      Animated.timing(anim.headerOpacity, {
        toValue: 1,
        duration: 450,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(anim.headerTranslateY, {
        toValue: 0,
        duration: 450,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(140),
        Animated.parallel([
          Animated.timing(anim.formOpacity, {
            toValue: 1,
            duration: 480,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(anim.formTranslateY, {
            toValue: 0,
            duration: 480,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]);

    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim.heroFloatY, {
          toValue: -5,
          duration: 1400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(anim.heroFloatY, {
          toValue: 0,
          duration: 1400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    entrance.start();
    floatLoop.start();

    return () => {
      entrance.stop();
      floatLoop.stop();
    };
  }, [anim]);

  const showNotice = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const handleForgotPassword = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      showNotice(
        "Masukkan Email Terlebih Dahulu",
        "Ketik alamat email akun Anda di kolom Email lalu tekan Lupa password? untuk menerima tautan reset."
      );
      return;
    }

    setIsResettingPassword(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail);
      if (error) {
        showNotice("Gagal Mengirim Reset", error.message);
      } else {
        showNotice(
          "Tautan Reset Terkirim",
          `Silakan cek kotak masuk email ${cleanEmail} untuk mengatur ulang kata sandi Anda.`
        );
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Terjadi kesalahan koneksi.";
      showNotice("Gagal Mengirim Reset", msg);
    } finally {
      setIsResettingPassword(false);
    }
  };

  const handleAuth = async () => {
    setErrorMessage(null);
    const cleanEmail = email.trim();

    if (!cleanEmail || !password) {
      setErrorMessage("Silakan isi email dan kata sandi.");
      return;
    }

    if (password.length < 6) {
      setErrorMessage("Kata sandi minimal 6 karakter.");
      return;
    }

    setIsLoading(true);

    try {
      if (isRegistering) {
        const { error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: name.trim() || cleanEmail.split("@")[0],
              role: selectedRole,
              is_blocked: false,
              warning_count: 0,
            },
          },
        });

        if (error) {
          setErrorMessage(error.message);
        } else {
          const displayName = name.trim() || cleanEmail.split("@")[0];
          void supabase
            .from("app_users")
            .upsert(
              {
                email: cleanEmail.toLowerCase(),
                name: displayName,
                role: selectedRole,
                is_blocked: false,
                warning_count: 0,
                last_login_at: new Date().toISOString(),
              },
              { onConflict: "email" }
            )
            .then(() => undefined, () => undefined);

          Alert.alert(
            "Pendaftaran Berhasil",
            "Akun Anda telah dibuat! Silakan masuk dengan akun Anda.",
            [{ text: "OK", onPress: () => setIsRegistering(false) }]
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (error) {
          setErrorMessage("Email atau kata sandi tidak valid: " + error.message);
        }
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Terjadi kesalahan koneksi.";
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={authStyles.safe} edges={["bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={authStyles.container}
      >
        <ScrollView
          contentContainerStyle={authStyles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Curved Emerald Green Gradient Header with Subtle City & Rental Shelves Visual */}
          <Animated.View
            style={[
              authStyles.headerBanner,
              {
                opacity: anim.headerOpacity,
                transform: [{ translateY: anim.headerTranslateY }],
              },
            ]}
          >
            {/* Layered soft emerald gradient bands */}
            <View style={authStyles.gradLayerTop} />
            <View style={authStyles.gradLayerMid} />
            <View style={authStyles.gradLayerSoft} />

            {/* Subtle isometric-inspired city skyline silhouettes */}
            <View style={authStyles.cityRow} pointerEvents="none">
              <View style={[authStyles.building, { height: 52, width: 32 }]} />
              <View style={[authStyles.building, { height: 74, width: 42 }]} />
              <View style={[authStyles.building, { height: 42, width: 28 }]} />
              <View style={[authStyles.building, { height: 84, width: 46 }]} />
              <View style={[authStyles.building, { height: 60, width: 36 }]} />
              <View style={[authStyles.building, { height: 48, width: 30 }]} />
              <View style={[authStyles.building, { height: 70, width: 40 }]} />
            </View>

            {/* Brand Pill & Floating Rental Shelf / Illustration */}
            <View style={authStyles.headerTopBrand}>
              <View style={authStyles.brandPill}>
                <View style={authStyles.brandDot} />
                <Text style={authStyles.brandPillText}>Sewakuy</Text>
              </View>
            </View>

            <Animated.View
              style={[
                authStyles.heroCardRow,
                { transform: [{ translateY: anim.heroFloatY }] },
              ]}
            >
              {/* Left subtle rental shelf pills */}
              <View style={authStyles.shelfCol}>
                <View style={authStyles.shelfTile}>
                  <Ionicons name="camera-outline" size={16} color={EMERALD} />
                </View>
                <View style={authStyles.shelfTile}>
                  <Ionicons name="shirt-outline" size={16} color={EMERALD} />
                </View>
              </View>

              {/* Center clean illustration card */}
              <View style={authStyles.illustrationBubble}>
                <Image
                  source={require("../../../assets/images/sewakuy-splash-illustration.png")}
                  style={authStyles.headerIllustration}
                  resizeMode="contain"
                />
              </View>

              {/* Right subtle rental shelf pills */}
              <View style={authStyles.shelfCol}>
                <View style={authStyles.shelfTile}>
                  <Ionicons name="bonfire-outline" size={16} color={EMERALD} />
                </View>
                <View style={authStyles.shelfTile}>
                  <Ionicons
                    name="game-controller-outline"
                    size={16}
                    color={EMERALD}
                  />
                </View>
              </View>
            </Animated.View>

            {/* Smooth curved white arch fading header into content */}
            <View style={authStyles.headerCurveArch} />
          </Animated.View>

          {/* Main Form Content */}
          <Animated.View
            style={[
              authStyles.contentArea,
              {
                opacity: anim.formOpacity,
                transform: [{ translateY: anim.formTranslateY }],
              },
            ]}
          >
            <View style={authStyles.headingBlock}>
              <Text style={authStyles.heading}>
                {isRegistering ? "Buat akun baru" : "Welcome back"}
              </Text>
              <Text style={authStyles.subtitle}>
                {isRegistering
                  ? "Daftar untuk mulai sewa atau sewakan barang di Sewakuy."
                  : "Masuk untuk mulai sewa atau sewakan barang."}
              </Text>
            </View>

            {errorMessage ? (
              <View style={authStyles.errorBox}>
                <Ionicons name="alert-circle" size={18} color="#b91c1c" />
                <Text style={authStyles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            <View style={authStyles.form}>
              {isRegistering ? (
                <>
                  <View style={authStyles.inputGroup}>
                    <Text style={authStyles.label}>Nama Lengkap</Text>
                    <View
                      style={[
                        authStyles.inputRow,
                        focusedField === "name" && authStyles.inputRowFocused,
                      ]}
                    >
                      <Ionicons
                        name="person-outline"
                        size={19}
                        color={focusedField === "name" ? EMERALD : SLATE}
                      />
                      <TextInput
                        style={authStyles.input}
                        placeholder="Masukkan nama lengkap Anda"
                        placeholderTextColor="#94a3b8"
                        value={name}
                        onChangeText={setName}
                        onFocus={() => setFocusedField("name")}
                        onBlur={() => setFocusedField(null)}
                        autoCapitalize="words"
                        editable={!isLoading}
                      />
                    </View>
                  </View>

                  <View style={authStyles.inputGroup}>
                    <Text style={authStyles.label}>Peran Akun</Text>
                    <View style={authStyles.roleRow}>
                      <TouchableOpacity
                        style={[
                          authStyles.roleBtn,
                          selectedRole === "user" && authStyles.roleBtnActive,
                        ]}
                        onPress={() => setSelectedRole("user")}
                        disabled={isLoading}
                      >
                        <Ionicons
                          name="person-outline"
                          size={16}
                          color={selectedRole === "user" ? EMERALD : SLATE}
                        />
                        <Text
                          style={[
                            authStyles.roleBtnText,
                            selectedRole === "user" &&
                              authStyles.roleBtnTextActive,
                          ]}
                        >
                          Pengguna
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          authStyles.roleBtn,
                          selectedRole === "admin" && authStyles.roleBtnActive,
                        ]}
                        onPress={() => setSelectedRole("admin")}
                        disabled={isLoading}
                      >
                        <Ionicons
                          name="shield-checkmark-outline"
                          size={16}
                          color={selectedRole === "admin" ? EMERALD : SLATE}
                        />
                        <Text
                          style={[
                            authStyles.roleBtnText,
                            selectedRole === "admin" &&
                              authStyles.roleBtnTextActive,
                          ]}
                        >
                          Admin Platform
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </>
              ) : null}

              <View style={authStyles.inputGroup}>
                <Text style={authStyles.label}>Email</Text>
                <View
                  style={[
                    authStyles.inputRow,
                    focusedField === "email" && authStyles.inputRowFocused,
                  ]}
                >
                  <Ionicons
                    name="mail-outline"
                    size={19}
                    color={focusedField === "email" ? EMERALD : SLATE}
                  />
                  <TextInput
                    style={authStyles.input}
                    placeholder="nama@email.com"
                    placeholderTextColor="#94a3b8"
                    value={email}
                    onChangeText={setEmail}
                    onFocus={() => setFocusedField("email")}
                    onBlur={() => setFocusedField(null)}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isLoading}
                  />
                </View>
              </View>

              <View style={authStyles.inputGroup}>
                <Text style={authStyles.label}>Password</Text>
                <View
                  style={[
                    authStyles.inputRow,
                    focusedField === "password" && authStyles.inputRowFocused,
                  ]}
                >
                  <Ionicons
                    name="lock-closed-outline"
                    size={19}
                    color={focusedField === "password" ? EMERALD : SLATE}
                  />
                  <TextInput
                    style={authStyles.input}
                    placeholder="Minimal 6 karakter"
                    placeholderTextColor="#94a3b8"
                    value={password}
                    onChangeText={setPassword}
                    onFocus={() => setFocusedField("password")}
                    onBlur={() => setFocusedField(null)}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    editable={!isLoading}
                  />
                  <Pressable
                    onPress={() => setShowPassword((prev) => !prev)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showPassword ? "Sembunyikan password" : "Lihat password"
                    }
                  >
                    <Ionicons
                      name={showPassword ? "eye-off-outline" : "eye-outline"}
                      size={20}
                      color={SLATE}
                    />
                  </Pressable>
                </View>
              </View>

              {!isRegistering ? (
                <TouchableOpacity
                  style={authStyles.forgotBtn}
                  onPress={() => void handleForgotPassword()}
                  disabled={isResettingPassword || isLoading}
                >
                  <Text style={authStyles.forgotText}>
                    {isResettingPassword
                      ? "Mengirim tautan..."
                      : "Lupa password?"}
                  </Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                style={[
                  authStyles.submitBtn,
                  isLoading && authStyles.btnDisabled,
                ]}
                onPress={() => void handleAuth()}
                disabled={isLoading}
                activeOpacity={0.9}
              >
                {isLoading ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={authStyles.submitBtnText}>
                    {isRegistering ? "Daftar Sekarang" : "Sign in"}
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            {/* Bottom Switch Prompt */}
            <TouchableOpacity
              style={authStyles.switchBtn}
              onPress={() => {
                setIsRegistering((prev) => !prev);
                setErrorMessage(null);
              }}
              disabled={isLoading}
            >
              <Text style={authStyles.switchMutedText}>
                {isRegistering ? "Sudah punya akun? " : "Belum punya akun? "}
                <Text style={authStyles.switchHighlightText}>
                  {isRegistering ? "Masuk" : "Daftar"}
                </Text>
              </Text>
            </TouchableOpacity>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const authStyles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  scrollContent: {
    flexGrow: 1,
    backgroundColor: "#FFFFFF",
    paddingBottom: 28,
  },
  headerBanner: {
    height: 248,
    backgroundColor: EMERALD_SOFT,
    position: "relative",
    overflow: "hidden",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 30,
  },
  gradLayerTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 118,
    backgroundColor: EMERALD,
    opacity: 0.22,
  },
  gradLayerMid: {
    position: "absolute",
    top: 64,
    left: -30,
    right: -30,
    height: 110,
    borderRadius: 80,
    backgroundColor: EMERALD_LIGHT,
    opacity: 0.16,
  },
  gradLayerSoft: {
    position: "absolute",
    top: 130,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#FFFFFF",
    opacity: 0.52,
  },
  cityRow: {
    position: "absolute",
    bottom: 24,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-around",
    paddingHorizontal: 14,
  },
  building: {
    backgroundColor: "#A7F3D0",
    opacity: 0.42,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
  },
  headerTopBrand: {
    position: "absolute",
    top: Platform.OS === "ios" ? 54 : 38,
    left: 22,
    zIndex: 4,
  },
  brandPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#D1FAE5",
  },
  brandDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: EMERALD,
  },
  brandPillText: {
    fontSize: 13,
    fontWeight: "900",
    color: CHARCOAL,
    letterSpacing: -0.2,
  },
  heroCardRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    zIndex: 3,
    marginTop: 42,
  },
  shelfCol: {
    gap: 10,
  },
  shelfTile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.94)",
    borderWidth: 1,
    borderColor: "#D1FAE5",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: EMERALD,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 2,
  },
  illustrationBubble: {
    width: 122,
    height: 122,
    borderRadius: 32,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#D1FAE5",
    shadowColor: EMERALD,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 5,
  },
  headerIllustration: {
    width: 104,
    height: 104,
  },
  headerCurveArch: {
    position: "absolute",
    bottom: -26,
    left: -24,
    right: -24,
    height: 50,
    borderTopLeftRadius: 44,
    borderTopRightRadius: 44,
    backgroundColor: "#FFFFFF",
  },
  contentArea: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 8,
    maxWidth: 480,
    width: "100%",
    alignSelf: "center",
  },
  headingBlock: {
    marginBottom: 22,
  },
  heading: {
    fontSize: 28,
    fontWeight: "900",
    color: CHARCOAL,
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 14,
    color: SLATE,
    marginTop: 6,
    lineHeight: 20,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: "#B91C1C",
    fontWeight: "600",
  },
  form: {
    gap: 14,
  },
  inputGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    color: CHARCOAL,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 52,
    gap: 10,
  },
  inputRowFocused: {
    borderColor: EMERALD,
    backgroundColor: "#FFFFFF",
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: CHARCOAL,
  },
  forgotBtn: {
    alignSelf: "flex-end",
    paddingVertical: 2,
    marginTop: -4,
  },
  forgotText: {
    fontSize: 13,
    fontWeight: "700",
    color: EMERALD,
  },
  submitBtn: {
    backgroundColor: EMERALD,
    height: 54,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
    shadowColor: EMERALD,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 5,
  },
  btnDisabled: {
    opacity: 0.65,
  },
  submitBtnText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  switchBtn: {
    alignItems: "center",
    paddingVertical: 18,
    marginTop: 10,
  },
  switchMutedText: {
    fontSize: 14,
    color: SLATE,
    fontWeight: "500",
  },
  switchHighlightText: {
    fontSize: 14,
    fontWeight: "800",
    color: EMERALD,
  },
  roleRow: {
    flexDirection: "row",
    gap: 10,
  },
  roleBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 46,
    borderRadius: 14,
    backgroundColor: "#F8FAFC",
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
  },
  roleBtnActive: {
    backgroundColor: EMERALD_SOFT,
    borderColor: EMERALD,
  },
  roleBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: SLATE,
  },
  roleBtnTextActive: {
    color: EMERALD,
    fontWeight: "800",
  },
});
