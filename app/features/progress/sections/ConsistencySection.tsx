import React from "react";
import { Text, View } from "react-native";
import { useAppTheme } from "@/lib/useAppTheme";
import { ProgressSection } from "../components/ProgressSection";
import type { ProgressOverview } from "../data/progress.types";
import { formatPct } from "../data/progress.mapper";

type Month = ProgressOverview["consistency"]["months"][number];

function MonthlyChart({ title, months, metric, color }: {
  title: string; months: Month[]; metric: "workouts_completed" | "volume_kg" | "distance_km"; color: string;
}) {
  const { colors } = useAppTheme();
  const peak = Math.max(1, ...months.map(month => month[metric]));
  const base = 10 ** Math.floor(Math.log10(peak / 2));
  const step = ([1, 2, 5, 10].find(n => n * base >= peak / 2) ?? 10) * base;
  const ceiling = 2 * (metric === "workouts_completed" ? Math.ceil(step) : step);
  const label = { color: colors.textMuted, fontSize: 11 };
  return <View style={{ gap: 8 }}>
    <Text style={{ color: colors.text, fontWeight: "600" }}>{title}</Text>
    <View style={{ flexDirection: "row", gap: 6 }}>
      <View style={{ height: 92, justifyContent: "space-between", alignItems: "flex-end" }}>
        {[ceiling, ceiling / 2, 0].map(value => <Text key={value} style={label}>{value.toLocaleString("en-GB")}</Text>)}
      </View>
      <View style={{ flex: 1, paddingTop: 7 }}>
        <View pointerEvents="none" style={{ position: "absolute", top: 7, left: 0, right: 0, height: 78, justifyContent: "space-between" }}>
          {[0, 1, 2].map(tick => <View key={tick} style={{ height: 1, backgroundColor: colors.border }} />)}
        </View>
        <View style={{ flexDirection: "row" }}>
          {months.map(month => <View key={month.key} accessible accessibilityLabel={month.label + ", " + title + ", " + month[metric].toLocaleString("en-GB", { maximumFractionDigits: 2 })}
            style={{ flex: 1, alignItems: "center" }}>
            <View style={{ height: 78, width: "65%", justifyContent: "flex-end" }}>
              <View style={{ height: 78 * month[metric] / ceiling, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: color }} />
            </View>
            <Text style={[label, { marginTop: 4 }]}>{month.label}</Text>
          </View>)}
        </View>
      </View>
    </View>
  </View>;
}

export default function ConsistencySection({ consistency }: { consistency: ProgressOverview["consistency"] }) {
  const { colors } = useAppTheme();
  const delta = consistency.delta_vs_last_month_pct;
  return <ProgressSection>
    <Text style={{ color: colors.text, fontWeight: "900", fontSize: 16 }}>Consistency</Text>
    {delta != null && <Text style={{ color: colors.textMuted }}>Workouts {formatPct(delta)} vs last month</Text>}
    <View style={{ gap: 16, marginTop: 12 }}>
      <MonthlyChart title="Workouts completed" months={consistency.months} metric="workouts_completed" color={colors.primary} />
      <MonthlyChart title="Lifting volume (kg)" months={consistency.months} metric="volume_kg" color={colors.primary} />
      <MonthlyChart title="Distance logged (km)" months={consistency.months} metric="distance_km" color={colors.success} />
    </View>
  </ProgressSection>;
}
