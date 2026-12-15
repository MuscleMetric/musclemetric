import React, { useRef, useState } from "react";
import { Linking, NativeModules, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { testingEnabled } from "@/features/testing/availability";
import { estimateGirth, type BodyView } from "@/features/testing/estimates";
import { useAppTheme } from "@/lib/useAppTheme";

type Scanner = { scan(): Promise<BodyView[] | null> };
const scanner: Scanner | undefined = Platform.OS === "ios" ? NativeModules.DemoBodyScan : undefined;

export default function Testing() {
  const { colors } = useAppTheme();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [views, setViews] = useState<BodyView[] | null>(null);
  const [error, setError] = useState("");
  const [permissionDenied, setPermissionDenied] = useState(false);

  if (!testingEnabled) return <Redirect href="/" />;

  async function start() {
    if (!scanner || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setViews(null);
    setPermissionDenied(false);
    try {
      setViews(await scanner.scan());
    } catch (e) {
      setPermissionDenied((e as { code?: string })?.code === "camera_denied");
      setError(e instanceof Error ? e.message : "The scanner could not start.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
      <Text style={{ color: colors.textMuted }}>Internal demos</Text>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 27, fontWeight: "700" }}>LiDAR body scan</Text>
      <Text style={{ color: colors.text }}>
        Stand the phone upright at waist height, rear camera facing you, with space for your whole body.
        Turn up the volume. Step back and turn a quarter turn to your right each time the voice asks.
      </Text>
      <Text style={{ color: colors.text }}>
        Front and back · Let your arms hang a hand’s width away from your hips.
      </Text>
      <Text style={{ color: colors.text }}>
        Side views · Put each hand on the opposite shoulder. Lift your elbows to chest height so
        the camera can see your waist. Keep looking straight ahead.
      </Text>
      <Text style={{ color: colors.textMuted }}>Four views estimate waist and hip at fixed heights. Camera frames stay on this phone. Results last for this visit to Testing.</Text>
      {scanner ? (
        <Pressable accessibilityRole="button" disabled={busy} onPress={start}
          style={{ backgroundColor: colors.primary, padding: 15, borderRadius: 12, alignItems: "center" }}>
          <Text style={{ color: colors.onPrimary, fontWeight: "700" }}>{busy ? "Scanning…" : views ? "Scan again" : "Start scanning"}</Text>
        </Pressable>
      ) : <Text style={{ color: colors.text }}>Requires the MuscleMetric iOS demo build on a rear-LiDAR iPhone.</Text>}
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.text }}>{error}</Text>}
      {permissionDenied && <Pressable accessibilityRole="button" onPress={() => void Linking.openSettings()}><Text style={{ color: colors.primary }}>Open camera settings</Text></Pressable>}
      {views && (
        <View style={{ backgroundColor: colors.surface, padding: 16, borderRadius: 12, gap: 10 }}>
          <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: "700" }}>Experimental estimates</Text>
          {(["waist", "hip"] as const).map(site => {
            const cm = estimateGirth(views, site);
            return <Text key={site} style={{ color: colors.text }}>{site === "waist" ? "Waist" : "Hips"} · {cm === null ? "Retake needed" : "≈ " + cm + " cm"}</Text>;
          })}
          <Text style={{ color: colors.textMuted }}>These outline-based estimates have yet to be compared with a tape. A retake means a view was missing or the opposite widths disagreed.</Text>
        </View>
      )}
    </ScrollView>
  );
}
