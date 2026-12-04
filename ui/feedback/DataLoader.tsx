import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useAppTheme } from "@/lib/useAppTheme";

type Props = { variant: "page" | "section"; label: string };

export function DataLoader({ variant, label }: Props) {
  const { colors, typography } = useAppTheme();
  const [visible, setVisible] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  const turn = useRef(new Animated.Value(0)).current;
  const page = variant === "page";
  const size = page ? 32 : 22;
  const radius = (size - 3) / 2;
  const circumference = 2 * Math.PI * radius;

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 200);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    let observedChange = false;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", value => {
      observedChange = true;
      setReduceMotion(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active && !observedChange) setReduceMotion(value);
    }).catch(() => {});
    if (Platform.OS === "ios") {
      void AccessibilityInfo.isScreenReaderEnabled().then(enabled => {
        if (active && enabled) AccessibilityInfo.announceForAccessibility(label);
      }).catch(() => {});
    }
    return () => { active = false; subscription.remove(); };
  }, [visible, label]);

  useEffect(() => {
    if (!visible || reduceMotion) return;
    const animation = Animated.loop(Animated.timing(turn, {
      toValue: 1, duration: 950, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    animation.start();
    return () => { animation.stop(); turn.setValue(0); };
  }, [visible, reduceMotion, turn]);

  return <View style={[page ? { flex: 1 } : { minHeight: 132 }, {
    alignItems: "center", justifyContent: "center", gap: page ? 12 : 8,
  }]} accessible={visible} accessibilityRole="progressbar" accessibilityLabel={visible ? label : undefined}
    accessibilityLiveRegion="polite">
    {visible && <>
      <Animated.View style={{ transform: [{ rotate: turn.interpolate({
        inputRange: [0, 1], outputRange: ["0deg", "360deg"],
      }) }] }}>
        <Svg width={size} height={size}>
          <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={colors.primary} strokeOpacity={0.18} strokeWidth={3} />
          <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={colors.primary}
            strokeWidth={3} strokeLinecap="round" strokeDasharray={[circumference / 4, circumference * 3 / 4]}
            rotation={-90} originX={size / 2} originY={size / 2} />
        </Svg>
      </Animated.View>
      <Text style={{ color: colors.textMuted, fontFamily: typography.fontFamily.medium,
        fontSize: page ? 15 : 13, textAlign: "center" }}>{label}</Text>
    </>}
  </View>;
}
