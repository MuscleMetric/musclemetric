import React, { useRef, useState } from "react";
import { Button, Linking, NativeModules, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { testingEnabled } from "@/features/testing/availability";
import { Validation } from "@/features/testing/Validation";
import { capture, batchSize, modeIds, scanModes, type Scanner, type ScanMode } from "@/features/testing/experiments";
import { useScanSeries } from "@/features/testing/useScanSeries";
import type { Trial } from "@/features/testing/validationStats";
import { analyseSite } from "@/features/testing/estimates";
import { ScanResults } from "@/features/testing/ScanResults";
import { useAuth } from "@/lib/authContext";
import { useAppTheme } from "@/lib/useAppTheme";

const scanner: Scanner | undefined = Platform.OS === "ios" ? NativeModules.DemoBodyScan : undefined;

export default function Testing() {
  const { userId, profile } = useAuth();
  const [mode, setMode] = useState<ScanMode>(scanner?.scanWithMode ? "combined-v1" : "baseline-v1");
  if (!testingEnabled || !userId) return <Redirect href="/" />;
  // Display only. The database policies authorise the fixed tester UUID.
  const tester = profile?.id === userId && profile.username?.toLowerCase() === "musclemetric";
  return <TestingSession key={userId + mode} userId={userId} tester={tester} mode={mode} select={setMode} />;
}

type Props = { userId: string; tester: boolean; mode: ScanMode; select: (mode: ScanMode) => void };

function TestingSession({ userId, tester, mode, select }: Props) {
  const { colors } = useAppTheme();
  const scroll = useRef<ScrollView>(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState<Trial | null>(null);
  const [error, setError] = useState("");
  const [permissionDenied, setPermissionDenied] = useState(false);
  const series = useScanSeries(userId, mode, tester);
  const { trials, current, cloud } = series;
  const saved = scan && trials.some(t => t.time === scan.time);
  const locked = busy || series.busy;
  const latest = scan ?? trials[trials.length - 1];
  const full = trials.length >= batchSize;
  const config = scanModes[mode];
  const muted = { color: colors.textMuted };
  const text = { color: colors.text };

  async function start() {
    if (!scanner || pending.current || !series.loaded || locked) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setPermissionDenied(false);
    try {
      const trial = await capture(scanner, mode);
      if (trial) {
        setScan(trial);
        if (cloud) await series.add(trial);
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

  function changeBatch(index: number) {
    setScan(null);
    setError("");
    series.select(index);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  return (
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18, gap: 14 }}>
      <Text accessibilityRole="header" style={{ ...text, fontSize: 26, fontWeight: "700" }}>LiDAR body scan</Text>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {modeIds.map(id => (
          <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: mode === id }}
            disabled={locked || (id !== "baseline-v1" && !scanner?.scanWithMode)}
            onPress={() => select(id)}
            style={{ flexGrow: 1, flexBasis: "45%", padding: 12, borderRadius: 12, alignItems: "center",
              backgroundColor: id === mode ? colors.primary : colors.surface }}>
            <Text style={{ fontWeight: "600", color: id === mode ? colors.onPrimary : colors.text }}>{scanModes[id].label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={muted}>
        {config.breathing ? "Follow each cue without forcing or holding your breath. Relax between turns." : "Breathe naturally and stay still."}
        {config.sections ? " The scanner compares 25 levels per site across all four views." : " Measurement lines follow the initial joint estimates."}
      </Text>
      <View style={{ gap: 10, padding: 14, borderRadius: 14, backgroundColor: colors.surface }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ ...text, fontWeight: "700" }}>{config.label} · Batch {series.index + 1}</Text>
          <Text style={muted}>{trials.length} / {batchSize} scans</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {Array.from({ length: batchSize }, (_, i) =>
            <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i < trials.length ? colors.primary : colors.trackBg }} />)}
        </View>
        {latest && <Text style={text}>
          {(["waist", "hip"] as const).map(site => {
            const value = analyseSite(latest.views, site).preciseCm;
            return (site === "waist" ? "Waist " : "Hips ") + (value == null ? "retake" : value.toFixed(1) + " cm");
          }).join("  ·  ")}
        </Text>}
        {full && current && <Text style={muted}>Batch complete. Check the synced count and save your tape references before starting a new batch.</Text>}
        {series.count > 1 && <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Button title="Previous batch" disabled={locked || !series.index} onPress={() => changeBatch(series.index - 1)} />
          <Button title="Next batch" disabled={locked || current} onPress={() => changeBatch(series.index + 1)} />
        </View>}
        {!current ? <Button title="Return to latest batch" onPress={() => changeBatch(series.count - 1)} />
          : full ? <Button title="Start next batch" disabled={locked} onPress={() => { setScan(null); void series.nextBatch(); }} />
          : scanner ? (
            <Pressable accessibilityRole="button" disabled={locked || !series.loaded || !!(cloud && scan && !saved)}
              onPress={start} style={{ backgroundColor: colors.primary, padding: 15, borderRadius: 12, alignItems: "center" }}>
              <Text style={{ color: colors.onPrimary, fontWeight: "700" }}>
                {busy ? "Scanning…" : "Start scan " + (trials.length + 1)}
              </Text>
            </Pressable>
          ) : <Text style={text}>Requires the iOS demo build on a rear-LiDAR iPhone.</Text>}
        {scan && !saved && <Button title="Add latest scan to series" disabled={locked} onPress={() => series.add(scan)} />}
        {!!error && <Text accessibilityRole="alert" style={text}>{error}</Text>}
        {permissionDenied && <Button title="Open camera settings" onPress={() => void Linking.openSettings()} />}
        {!!series.error && <Text accessibilityRole="alert" style={text}>{series.error}</Text>}
        {!series.loaded && !series.busy && <Button title="Retry loading" onPress={series.retry} />}
      </View>
      <Validation key={series.index} series={series} tester={tester} onClear={() => setScan(null)} />
      {scan && <ScanResults views={scan.views} />}
      <Text style={text}>Stand the phone upright at waist height with your whole body in view. Turn up the volume. Turn a quarter turn to your right each time the voice asks.</Text>
      <Text style={text}>Front and back · Keep a gap between your body and both arms, including elbows and hands.</Text>
      <Text style={text}>Side views · Rest each hand on the opposite shoulder. Lift your elbows to chest height. Keep looking straight ahead.</Text>
      <Text style={text}>Cyan shows the starting waist line and yellow shows the hips. Stay in the same pose if you hear “rechecking”.</Text>
      <Text style={muted}>Wear fitted clothes and keep the background clear. Camera frames stay on this phone.</Text>
    </ScrollView>
  );
}
