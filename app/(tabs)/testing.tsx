import React, { useRef, useState } from "react";
import { Linking, NativeModules, Platform, Pressable, ScrollView, Text } from "react-native";
import { Redirect } from "expo-router";
import { testingEnabled } from "@/features/testing/availability";
import { ScanResults } from "@/features/testing/ScanResults";
import type { BodyView } from "@/features/testing/estimates";
import { useAppTheme } from "@/lib/useAppTheme";

type Scanner = { scan(): Promise<BodyView[] | null> };
const scanner: Scanner | undefined = Platform.OS === "ios" ? NativeModules.DemoBodyScan : undefined;

export default function Testing() {
  const { colors } = useAppTheme();
  const scroll = useRef<ScrollView>(null);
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
    setPermissionDenied(false);
    try {
      const result = await scanner.scan();
      if (result) {
        setViews(result);
        scroll.current?.scrollTo({ y: 0, animated: false });
      }
    } catch (e) {
      setPermissionDenied((e as { code?: string })?.code === "camera_denied");
      setError(e instanceof Error ? e.message : "The scanner could not start.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, gap: 14 }}>
      <Text style={{ color: colors.textMuted }}>Internal demos</Text>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 27, fontWeight: "700" }}>LiDAR body scan</Text>
      {views && <ScanResults views={views} />}
      {scanner ? (
        <Pressable accessibilityRole="button" disabled={busy} onPress={start}
          style={{ backgroundColor: colors.primary, padding: 15, borderRadius: 12, alignItems: "center" }}>
          <Text style={{ color: colors.onPrimary, fontWeight: "700" }}>{busy ? "Scanning…" : views ? "Scan again" : "Start scanning"}</Text>
        </Pressable>
      ) : <Text style={{ color: colors.text }}>Requires the MuscleMetric iOS demo build on a rear-LiDAR iPhone.</Text>}
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.text }}>{error}</Text>}
      {permissionDenied && <Pressable accessibilityRole="button" onPress={() => void Linking.openSettings()}><Text style={{ color: colors.primary }}>Open camera settings</Text></Pressable>}
      <Text style={{ color: colors.text }}>
        Stand the phone upright at waist height, rear camera facing you, with space for your whole body.
        Turn up the volume. Step back and turn a quarter turn to your right each time the voice asks.
      </Text>
      <Text style={{ color: colors.text }}>
        Front and back · Leave a gap between your waist and both arms, including your elbows.
      </Text>
      <Text style={{ color: colors.text }}>
        Side views · Put each hand on the opposite shoulder. Lift your elbows to chest height so
        the camera can see your waist. Keep looking straight ahead.
      </Text>
      <Text style={{ color: colors.text }}>
        The cyan line shows your waist width and the yellow line shows your hip width.
        If you hear “rechecking”, stay in the same pose until asked to turn.
      </Text>
      <Text style={{ color: colors.textMuted }}>Wear a fitted top and keep the background clear. Frames stay on this phone. Results last until the next completed scan or you leave Testing.</Text>
    </ScrollView>
  );
}
