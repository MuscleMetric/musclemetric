import React, { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useAuth } from "@/lib/authContext";
import { useAppTheme } from "@/lib/useAppTheme";
import { ProgressSection } from "../components/ProgressSection";
import { cardioTime } from "../deep-analytics/utils/cardioFormat";
import { loadAnalyticsRuns, type AnalyticsRun } from "@/features/cardio/analyticsData";
import { measuredBest } from "@/features/cardio/analyticsMetrics";
import { benchmarks } from "@/features/cardio/runMetrics";
import { DataLoader } from "@/ui/feedback/DataLoader";
import { listRuns } from "@/features/cardio/runStore";

const names: Record<number, string> = {
  1000: "1 km", 5000: "5 km", 10000: "10 km",
  21097.5: "Half marathon", 42195: "Marathon",
};

export default function RunningHighlightsSection() {
  const { session } = useAuth();
  const { colors } = useAppTheme();
  const owner = session?.user?.id;
  const [saved, setSaved] = useState<{ owner: string; runs: AnalyticsRun[] } | null>(null);
  const cached = saved?.owner === owner ? saved : null;
  const runs = cached?.runs;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useFocusEffect(useCallback(() => {
    if (!owner) { setSaved(null); setLoading(false); return; }
    let active = true;
    setLoading(true);
    setError(false);
    void listRuns(owner).then(device => loadAnalyticsRuns(owner, device)).then(all => {
      if (!active) return;
      setSaved({ owner, runs: all });
      setError(false);
    }).catch(() => { if (active) setError(true); }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [owner]));

  const highlights = useMemo(() => benchmarks.map(distance => {
    const candidates = (runs ?? []).flatMap(run => {
      const result = measuredBest(run, distance);
      return result === null ? [] : [{ run, seconds: result }];
    });
    const best = candidates.sort((a, b) => a.seconds - b.seconds)[0];
    return { distance, best };
  }), [runs]);

  const openRunningProgress = () =>
    router.push({ pathname: "/features/cardio/outdoor-run", params: { view: "progress" } });

  return <ProgressSection>
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
      <View>
        <Text style={{ color: colors.text, fontWeight: "900", fontSize: 18 }}>Running highlights</Text>
        <Text style={{ color: colors.textMuted, marginTop: 2, fontSize: 13 }}>Your best measured times</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={openRunningProgress}>
        <Text style={{ color: colors.primary, fontWeight: "700" }}>View all ›</Text>
      </Pressable>
    </View>
    {loading && !cached && <DataLoader variant="section" label="Loading running records…" />}
    {error ? <Text style={{ color: colors.textMuted }}>Could not load running records. Tap View all to open your runs.</Text> : null}
    {cached && <ScrollView horizontal showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 12, paddingBottom: 4 }}>
      {highlights.map(({ distance, best }) =>
        <Pressable key={distance} accessibilityRole="button"
          accessibilityLabel={names[distance] + (best ? " personal best " + cardioTime(best.seconds) : " no result yet")}
          onPress={openRunningProgress}
          style={{ width: 190, backgroundColor: colors.surface, borderRadius: 22, padding: 16,
            borderWidth: 1, borderColor: colors.border, gap: 8 }}>
          <Text style={{ fontWeight: "900", color: colors.text, fontSize: 16 }}>{names[distance]}</Text>
          <Text style={{ color: colors.text, fontWeight: "900", fontSize: 32 }}>
            {best ? cardioTime(best.seconds) : "—"}
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            {best ? new Date(best.run.start).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
              : "No completed result"}
          </Text>
          {best && <Text style={{ color: colors.textMuted, fontSize: 11 }}>
            {best.run.sourceLabel === "logged" ? "Logged result" : "GPS result"}
          </Text>}
        </Pressable>)}
    </ScrollView>}
  </ProgressSection>;
}
