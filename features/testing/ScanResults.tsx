import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTheme } from "@/lib/useAppTheme";
import { analyseSite, limitPercent, viewNames, type BodyView, type Site } from "./estimates";

const sites = ["waist", "hip"] as const;
const cm = (metres: number) => (metres * 100).toFixed(1) + " cm";

function reading(view: BodyView | undefined, site: Site) {
  const value = view?.[site];
  const detail = view?.readings?.[site];
  if (value != null && Number.isFinite(value) && value > 0) return cm(value);
  if (!detail) return "Missing";
  const reason = detail.reason === "unstable" ? "Unstable" : "Too few samples";
  return detail.median != null ? cm(detail.median) + "*\n" + reason : "Missing";
}

function comparison(pair: ReturnType<typeof analyseSite>["frontBack"]) {
  const { difference, status, missing } = pair;
  const issue = missing.join(" and ") + " unavailable";
  if (!difference) return issue;
  const rounded = difference.percent.toFixed(1);
  const percent = Number(rounded) === limitPercent && difference.percent > limitPercent + 1e-10
    ? ">" + limitPercent : rounded;
  const numbers = cm(difference.metres) + " · " + percent + "%";
  if (status === "missing") return numbers + " (raw only)\n" + issue;
  return numbers + (status === "pass" ? " · Pass" : " · Over limit");
}

export function ScanResults({ views }: { views: BodyView[] }) {
  const { colors } = useAppTheme();
  const text = { color: colors.text };
  const muted = { color: colors.textMuted };
  const details = views.flatMap((view, index) => sites.flatMap(site => {
    const info = view.readings?.[site];
    if (!info) return [];
    const spread = info.spread == null ? "—" : cm(info.spread);
    return [viewNames[index] + " · " + (site === "waist" ? "Waist" : "Hips") +
      " · " + info.samples + " samples · " + spread];
  }));
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <Text accessibilityRole="header" style={[styles.heading, text]}>Widths by view</Text>
      <View style={styles.row}>
        {["View", "Waist", "Hips"].map(label => (
          <Text key={label} style={[styles.cell, styles.bold, muted]}>{label}</Text>
        ))}
      </View>
      {viewNames.map((name, index) => (
        <View key={name} style={[styles.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingTop: 7 }]}>
          <Text style={[styles.cell, text]}>{name}</Text>
          {sites.map(site => (
            <Text key={site} style={[styles.cell, text]}>{reading(views[index], site)}</Text>
          ))}
        </View>
      ))}
      <Text style={muted}>* Excluded readings are shown for debugging only. Missing means no usable width was returned.</Text>
      <Text accessibilityRole="header" style={[styles.heading, text]}>Opposite views</Text>
      <Text style={muted}>Each gap must be at most {limitPercent}% of the pair’s average. Both pairs must pass for an estimate.</Text>
      {sites.map(site => {
        const { girthCm, frontBack, leftRight } = analyseSite(views, site);
        return (
          <View key={site} style={{ gap: 5 }}>
            <Text style={[styles.bold, text]}>
              {site === "waist" ? "Waist" : "Hips"} · {girthCm == null ? "Retake needed" : "≈ " + girthCm + " cm around"}
            </Text>
            <Text style={text}>Front / back · {comparison(frontBack)}</Text>
            <Text style={text}>Left / right · {comparison(leftRight)}</Text>
          </View>
        );
      })}
      {details.length > 0 && (
        <>
          <Text accessibilityRole="header" style={[styles.heading, text]}>Stability during each hold</Text>
          <Text style={muted}>Each width needs at least 4 samples with a spread of 2.5 cm or less from smallest to largest.</Text>
          <Text selectable style={[text, { lineHeight: 22 }]}>{details.join("\n")}</Text>
        </>
      )}
      <Text style={muted}>Experimental estimates at fixed heights. Accuracy against a tape measure is still unverified.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, borderRadius: 12, gap: 10 },
  row: { flexDirection: "row", gap: 6 },
  cell: { flex: 1, fontVariant: ["tabular-nums"] },
  heading: { fontSize: 17, fontWeight: "700" },
  bold: { fontWeight: "700" },
});
