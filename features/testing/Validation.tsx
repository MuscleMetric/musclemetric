import React, { useState } from "react";
import { Alert, Button, Text, TextInput, View } from "react-native";
import { useAppTheme } from "@/lib/useAppTheme";
import { analyseSite, type Site } from "./estimates";
import type { ScanSeries } from "./useScanSeries";
import { batchSize } from "./experiments";
import { CloudSeries } from "./CloudSeries";
import { supabase } from "@/lib/supabase";
import { acceptedBreath, pairedSummary, stats, summarize, type Trial } from "./validationStats";

const fmt = (x?: number | null) => x == null ? "—" : x.toFixed(2);
const sites = ["waist", "hip"] as const;

function SiteSummary({ trials, site, cloud }: { trials: Trial[]; site: Site; cloud: boolean }) {
  const { colors } = useAppTheme();
  const [input, setInput] = useState("");
  const tape = Number(input.replace(",", "."));
  const valid = Number.isFinite(tape) && tape > 0;
  const { girth, width, depth, level, mae } = summarize(trials, site, valid ? tape : undefined);
  const paired = pairedSummary(trials, site, valid ? tape : undefined);
  const label = site === "waist" ? "Waist" : "Hips";
  const text = { color: colors.text };
  return (
    <View style={{ gap: 6 }}>
      <Text style={[text, { fontWeight: "700" }]}>{label} · {girth?.n ?? 0}/{trials.length} valid</Text>
      {girth && <>
        <Text style={text}>Mean {fmt(girth.mean)} cm · SD {fmt(girth.sd)} cm</Text>
        <Text style={text}>Min {fmt(girth.min)} · Max {fmt(girth.max)} cm</Text>
        <Text style={text}>MDC95 {fmt(girth.mdc95)} cm</Text>
        <Text style={text}>Width SD {fmt(width?.sd)} · Depth SD {fmt(depth?.sd)} cm</Text>
        {paired && paired.length > 0 && (
          <View style={{ gap: 4, paddingVertical: 6 }}>
            <Text style={{ color: colors.textMuted }}>Matched scans · {paired[0].n} of {trials.length} · cm</Text>
            {paired.map(row => <Text key={row.label} style={text}>
              {row.label} · Mean {fmt(row.mean)} · SD {fmt(row.sd)}{row.mae == null ? "" : " · Tape error " + fmt(row.mae)}
            </Text>)}
          </View>
        )}
        <TextInput accessibilityLabel={label + " tape circumference in centimetres"}
          placeholder={label + " tape (cm)"} placeholderTextColor={colors.textMuted}
          keyboardType="decimal-pad" value={input} onChangeText={setInput}
          style={[text, { padding: 10, borderColor: colors.border, borderWidth: 1, borderRadius: 8 }]} />
        {cloud && valid && <Button title="Save tape reference to cloud" onPress={async () => {
          const { error, data } = await supabase.from("lidar_test_sessions")
            .update({ [site + "_tape_cm"]: tape }).eq("id", trials[0].time).select("id");
          Alert.alert(error || !data?.length ? "Sync the series first and retry" : "Tape reference saved");
        }} />}
        {!!input && <Text style={text}>{valid ? "Mean absolute tape error " + fmt(mae) + " cm" : "Enter a positive circumference."}</Text>}
      </>}
      <Text style={text}>Line height SD {fmt(level?.sd)} percentage points</Text>
    </View>
  );
}

export function Validation({ series, tester, onClear }: {
  series: ScanSeries; tester: boolean; onClear: () => void;
}) {
  const { colors } = useAppTheme();
  const { trials, cloud, busy, loaded, toggle } = series;
  const [expanded, setExpanded] = useState(false);
  if (!loaded) return null;
  const durations = trials.flatMap(t => t.views[3].elapsedSeconds ?? []);
  const retried = trials.filter(t => t.views.some(v => v.retries?.length)).length;
  const sideCues = trials.flatMap(({ views }) => [views[1], views[3]]
    .flatMap(view => acceptedBreath(view, "waist") ?? []));
  const observed = sideCues.filter(cue => cue.method === "fallThenStable").length;
  const muted = { color: colors.textMuted };
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, gap: 12 }}>
      {tester && <>
        <Text style={muted}>{cloud ? "Auto-save and sync on · All modes" : "Local only. Enable sync to upload the selected batch and future completed scans, including measurements, device model and diagnostics. No images."}</Text>
        {cloud && !!trials.length && <CloudSeries trials={trials} stop={() => toggle(false)} />}
        <Button disabled={busy} title={cloud ? "Stop automatic sync" : "Import local scans and enable sync"} onPress={() => toggle(!cloud)} />
      </>}
      {!!trials.length && <>
        <Text style={{ color: colors.text }}>Automatic retries in {retried}/{trials.length} scans ({Math.round(100 * retried / trials.length)}%) · Mean duration {fmt(stats(durations)?.mean)} s</Text>
        {sideCues.length > 0 && <Text style={muted}>
          Depth fell and settled in {observed}/{sideCues.length} accepted side views. Other side views used a timed, steady window.
        </Text>}
        {sites.map(site => <SiteSummary key={site} site={site} trials={trials} cloud={cloud} />)}
        <Text style={muted}>Sample SD measures repeatability. MDC95 estimates the minimum detectable change between two scans (2.77 × SD), assuming independent, normally distributed errors. Both need repeated scans and are uncertain in small series. Line heights use all available front outlines.</Text>
        <Button title={expanded ? "Hide scan history" : "Show scan history"} onPress={() => setExpanded(!expanded)} />
        {expanded && <>
          <Text style={muted}>Saved scans · Waist / hips (cm)</Text>
          {trials.map(({ views, time }) => (
            <Text key={time} style={{ color: colors.text }}>
              {new Date(time).toLocaleString()} · {sites.map(site => fmt(analyseSite(views, site).preciseCm)).join(" / ")}
            </Text>
          ))}
        </>}
      </>}
      {series.current && trials.length > 0 && trials.length < batchSize &&
        <Button disabled={busy} title="Finish this batch early" onPress={() => Alert.alert("Start a fresh batch?",
          "This batch stays available for review.", [
            { text: "Cancel", style: "cancel" },
            { text: "Start next batch", onPress: () => { onClear(); void series.nextBatch(); } },
          ])} />}
      {!!trials.length && <Button disabled={busy} title="Clear local series" onPress={() =>
        Alert.alert("Delete all saved scans in this series?", "Unsynced scans will be lost. Cloud copies remain. This cannot be undone.", [
          { text: "Cancel", style: "cancel" },
          { text: "Delete", style: "destructive", onPress: () => { onClear(); void series.removeLocal(); } },
        ])} />}
    </View>
  );
}
