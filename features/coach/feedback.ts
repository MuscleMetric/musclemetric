import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";

// Never let feedback failures turn a successful save into a failed one.
export function feedback(kind: "saved" | "selection") {
  if (Platform.OS !== "ios" || process.env.NODE_ENV === "test") return;
  void import("expo-haptics")
    .then((Haptics) =>
      kind === "selection"
        ? Haptics.selectionAsync()
        : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
    )
    .catch(() => {});
}

export function useReducedMotion() {
  const [reduced, set] = useState(true);
  useEffect(() => {
    let mounted = true;
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", set);
    AccessibilityInfo.isReduceMotionEnabled()
      ?.then((value) => {
        if (mounted) set(value);
      })
      .catch(() => {});
    return () => {
      mounted = false;
      sub?.remove();
    };
  }, []);
  return reduced;
}
