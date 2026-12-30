import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
} from "react-native";

const EMERALD = "#00B14F";
const EMERALD_LIGHT = "#10B981";
const CHARCOAL = "#0F172A";
const MIN_SPLASH_MS = 2350;

interface AnimatedSplashScreenProps {
  isAppReady: boolean;
  onFinish: () => void;
}

export default function AnimatedSplashScreen({
  isAppReady,
  onFinish,
}: AnimatedSplashScreenProps) {
  const minTimeDoneRef = useRef(false);
  const appReadyRef = useRef(isAppReady);
  const hasStartedExitRef = useRef(false);
  const onFinishRef = useRef(onFinish);

  // Lazy state initializer agar kompatibel penuh dengan React Compiler (tanpa baca ref saat render)
  const [anim] = useState(() => ({
    overlayOpacity: new Animated.Value(1),
    overlayScale: new Animated.Value(1),
    haloScale: new Animated.Value(0.85),
    haloOpacity: new Animated.Value(0),
    heroOpacity: new Animated.Value(0),
    heroScale: new Animated.Value(0.76),
    heroFloatY: new Animated.Value(0),
    chip1Opacity: new Animated.Value(0),
    chip1Scale: new Animated.Value(0.5),
    chip2Opacity: new Animated.Value(0),
    chip2Scale: new Animated.Value(0.5),
    chip3Opacity: new Animated.Value(0),
    chip3Scale: new Animated.Value(0.5),
    titleOpacity: new Animated.Value(0),
    titleTranslateY: new Animated.Value(22),
    underlineScaleX: new Animated.Value(0),
    taglineOpacity: new Animated.Value(0),
    taglineTranslateY: new Animated.Value(14),
    footerOpacity: new Animated.Value(0),
    spinnerRotate: new Animated.Value(0),
    progressTranslateX: new Animated.Value(-140),
  }));

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  const tryExit = useCallback(() => {
    if (
      hasStartedExitRef.current ||
      !minTimeDoneRef.current ||
      !appReadyRef.current
    ) {
      return;
    }
    hasStartedExitRef.current = true;
    Animated.parallel([
      Animated.timing(anim.overlayOpacity, {
        toValue: 0,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(anim.overlayScale, {
        toValue: 1.045,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      onFinishRef.current();
    });
  }, [anim]);

  useEffect(() => {
    appReadyRef.current = isAppReady;
    if (isAppReady) {
      tryExit();
    }
  }, [isAppReady, tryExit]);

  useEffect(() => {
    // 1. Choreographed entrance sequence (video-like motion)
    const entrance = Animated.parallel([
      // Ambient emerald glow fade & expand
      Animated.timing(anim.haloOpacity, {
        toValue: 1,
        duration: 600,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(anim.haloScale, {
        toValue: 1,
        friction: 7,
        tension: 40,
        useNativeDriver: true,
      }),

      // Hero illustration pop-in
      Animated.timing(anim.heroOpacity, {
        toValue: 1,
        duration: 480,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(anim.heroScale, {
        toValue: 1,
        friction: 6,
        tension: 62,
        useNativeDriver: true,
      }),

      // Staggered floating category chips
      Animated.sequence([
        Animated.delay(240),
        Animated.parallel([
          Animated.timing(anim.chip1Opacity, {
            toValue: 1,
            duration: 320,
            useNativeDriver: true,
          }),
          Animated.spring(anim.chip1Scale, {
            toValue: 1,
            friction: 5,
            tension: 75,
            useNativeDriver: true,
          }),
        ]),
      ]),
      Animated.sequence([
        Animated.delay(360),
        Animated.parallel([
          Animated.timing(anim.chip2Opacity, {
            toValue: 1,
            duration: 320,
            useNativeDriver: true,
          }),
          Animated.spring(anim.chip2Scale, {
            toValue: 1,
            friction: 5,
            tension: 75,
            useNativeDriver: true,
          }),
        ]),
      ]),
      Animated.sequence([
        Animated.delay(480),
        Animated.parallel([
          Animated.timing(anim.chip3Opacity, {
            toValue: 1,
            duration: 320,
            useNativeDriver: true,
          }),
          Animated.spring(anim.chip3Scale, {
            toValue: 1,
            friction: 5,
            tension: 75,
            useNativeDriver: true,
          }),
        ]),
      ]),

      // Brand title slide-up reveal
      Animated.sequence([
        Animated.delay(260),
        Animated.parallel([
          Animated.timing(anim.titleOpacity, {
            toValue: 1,
            duration: 460,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(anim.titleTranslateY, {
            toValue: 0,
            duration: 460,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),

      // Emerald underline wipe
      Animated.sequence([
        Animated.delay(480),
        Animated.timing(anim.underlineScaleX, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),

      // Tagline reveal
      Animated.sequence([
        Animated.delay(520),
        Animated.parallel([
          Animated.timing(anim.taglineOpacity, {
            toValue: 1,
            duration: 420,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(anim.taglineTranslateY, {
            toValue: 0,
            duration: 420,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),

      // Bottom spinner & progress pill reveal
      Animated.sequence([
        Animated.delay(450),
        Animated.timing(anim.footerOpacity, {
          toValue: 1,
          duration: 380,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(anim.progressTranslateX, {
        toValue: 0,
        duration: MIN_SPLASH_MS - 200,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    // 2. Continuous gentle hero floating bob
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim.heroFloatY, {
          toValue: -7,
          duration: 1100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(anim.heroFloatY, {
          toValue: 0,
          duration: 1100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    // 3. Continuous smooth 360-degree emerald arc spinner
    const spinLoop = Animated.loop(
      Animated.timing(anim.spinnerRotate, {
        toValue: 1,
        duration: 950,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    entrance.start();
    floatLoop.start();
    spinLoop.start();

    const timer = setTimeout(() => {
      minTimeDoneRef.current = true;
      tryExit();
    }, MIN_SPLASH_MS);

    return () => {
      clearTimeout(timer);
      entrance.stop();
      floatLoop.stop();
      spinLoop.stop();
    };
  }, [anim, tryExit]);

  const spinInterpolation = anim.spinnerRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: anim.overlayOpacity,
          transform: [{ scale: anim.overlayScale }],
        },
      ]}
      pointerEvents="auto"
    >
      {/* Subtle ambient emerald blobs */}
      <Animated.View
        style={[
          styles.ambientBlobTop,
          { opacity: anim.haloOpacity, transform: [{ scale: anim.haloScale }] },
        ]}
      />
      <Animated.View
        style={[
          styles.ambientBlobBottom,
          { opacity: anim.haloOpacity, transform: [{ scale: anim.haloScale }] },
        ]}
      />

      {/* Centerpiece */}
      <View style={styles.centerBlock}>
        <View style={styles.illustrationStage}>
          {/* Soft mint halo directly behind the illustration */}
          <Animated.View
            style={[
              styles.centerHalo,
              { opacity: anim.haloOpacity, transform: [{ scale: anim.haloScale }] },
            ]}
          />

          {/* Floating mini category badges */}
          <Animated.View
            style={[
              styles.floatingChip,
              styles.chipTopLeft,
              {
                opacity: anim.chip1Opacity,
                transform: [
                  { scale: anim.chip1Scale },
                  { translateY: anim.heroFloatY },
                ],
              },
            ]}
          >
            <Ionicons name="camera" size={13} color={EMERALD} />
            <Text style={styles.chipText}>Kamera</Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.floatingChip,
              styles.chipTopRight,
              {
                opacity: anim.chip2Opacity,
                transform: [
                  { scale: anim.chip2Scale },
                  { translateY: anim.heroFloatY },
                ],
              },
            ]}
          >
            <Ionicons name="bonfire" size={13} color={EMERALD} />
            <Text style={styles.chipText}>Outdoor</Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.floatingChip,
              styles.chipBottomRight,
              {
                opacity: anim.chip3Opacity,
                transform: [
                  { scale: anim.chip3Scale },
                  { translateY: anim.heroFloatY },
                ],
              },
            ]}
          >
            <Ionicons name="shirt" size={13} color={EMERALD} />
            <Text style={styles.chipText}>Fashion</Text>
          </Animated.View>

          {/* Clean Flat Vector Illustration */}
          <Animated.View
            style={{
              opacity: anim.heroOpacity,
              transform: [
                { scale: anim.heroScale },
                { translateY: anim.heroFloatY },
              ],
            }}
          >
            <Image
              source={require("../../assets/images/sewakuy-splash-illustration.png")}
              style={styles.illustration}
              resizeMode="contain"
              accessibilityLabel="Ilustrasi serah terima barang sewa Sewakuy"
            />
          </Animated.View>
        </View>

        {/* Bold Brand Name */}
        <Animated.View
          style={[
            styles.titleWrap,
            {
              opacity: anim.titleOpacity,
              transform: [{ translateY: anim.titleTranslateY }],
            },
          ]}
        >
          <View style={styles.brandLockupRow}>
            <Image
              source={require("../../assets/images/splash-icon.png")}
              style={styles.brandEmblem}
              resizeMode="contain"
              accessibilityLabel="Ikon Sewakuy"
            />
            <Text style={styles.brandTitle}>
              Sewakuy<Text style={styles.brandDot}>.</Text>
            </Text>
          </View>
          <Animated.View
            style={[
              styles.emeraldBar,
              { transform: [{ scaleX: anim.underlineScaleX }] },
            ]}
          />
        </Animated.View>

        {/* Crisp Tagline */}
        <Animated.Text
          style={[
            styles.tagline,
            {
              opacity: anim.taglineOpacity,
              transform: [{ translateY: anim.taglineTranslateY }],
            },
          ]}
        >
          Sewa. Pakai. Kembali.
        </Animated.Text>
      </View>

      {/* Bottom Emerald Spinner + Progress Pill */}
      <Animated.View style={[styles.footer, { opacity: anim.footerOpacity }]}>
        <Animated.View
          style={[
            styles.spinnerRing,
            { transform: [{ rotate: spinInterpolation }] },
          ]}
        />
        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressFill,
              { transform: [{ translateX: anim.progressTranslateX }] },
            ]}
          />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
    elevation: 99,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 72,
    paddingBottom: 56,
    paddingHorizontal: 24,
  },
  ambientBlobTop: {
    position: "absolute",
    top: -90,
    right: -70,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: "#ECFDF5",
  },
  ambientBlobBottom: {
    position: "absolute",
    bottom: -100,
    left: -80,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: "#F0FDF4",
  },
  brandLockupRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  brandEmblem: {
    width: 38,
    height: 38,
  },
  centerBlock: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
  },
  illustrationStage: {
    width: 290,
    height: 270,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    marginBottom: 14,
  },
  centerHalo: {
    position: "absolute",
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "#F0FDF4",
  },
  illustration: {
    width: 248,
    height: 242,
  },
  floatingChip: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#D1FAE5",
    shadowColor: EMERALD,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 4,
    zIndex: 5,
  },
  chipTopLeft: {
    top: 8,
    left: 2,
  },
  chipTopRight: {
    top: 22,
    right: 0,
  },
  chipBottomRight: {
    bottom: 18,
    right: 6,
  },
  chipText: {
    fontSize: 11,
    fontWeight: "800",
    color: CHARCOAL,
  },
  titleWrap: {
    alignItems: "center",
    marginTop: 4,
  },
  brandTitle: {
    fontSize: 38,
    fontWeight: "900",
    color: CHARCOAL,
    letterSpacing: -0.8,
  },
  brandDot: {
    color: EMERALD,
  },
  emeraldBar: {
    width: 52,
    height: 4,
    borderRadius: 999,
    backgroundColor: EMERALD,
    marginTop: 6,
  },
  tagline: {
    marginTop: 12,
    fontSize: 15,
    fontWeight: "600",
    color: "#64748B",
    letterSpacing: 0.4,
  },
  footer: {
    alignItems: "center",
    gap: 14,
  },
  spinnerRing: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 3.5,
    borderColor: "#D1FAE5",
    borderTopColor: EMERALD,
    borderRightColor: EMERALD_LIGHT,
  },
  progressTrack: {
    width: 140,
    height: 4,
    borderRadius: 999,
    backgroundColor: "#ECFDF5",
    overflow: "hidden",
  },
  progressFill: {
    width: 140,
    height: "100%",
    borderRadius: 999,
    backgroundColor: EMERALD,
  },
});
