import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { acceptedBreath } from "./validationStats";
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
  const levels = views[0]?.levels;
  const sections = views[0]?.sections;
  const breathing = views.flatMap((view, i) => {
    const cue = acceptedBreath(view, "waist");
    if (!cue) return [];
    const method = cue.method === "fallThenStable" ? "Depth fell and settled" : "Timed steady window";
    return [viewNames[i] + " · " + method + " · " + cue.samples + " frames in " + cue.windowSeconds.toFixed(1) + " s"];
  });
  const retries = views.flatMap((view, index) =>
    (view.retries ?? []).map((reason, attempt) => viewNames[index] + " · Retry " + (attempt + 1) + " · " + reason)
  );
  const details = views.flatMap((view, index) => sites.flatMap(site => {
    const info = view.readings?.[site];
    if (!info) return [];
    const spread = info.spread == null ? "—" : cm(info.spread);
    const filtered = info.discarded && info.rawSpread != null
      ? " (" + info.discarded + " excluded, original spread " + cm(info.rawSpread) + ")" : "";
    return [viewNames[index] + " · " + (site === "waist" ? "Waist" : "Hips") +
      " · " + info.samples + " samples · " + spread + filtered];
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
        const { preciseCm, frontBack, leftRight } = analyseSite(views, site);
        return (
          <View key={site} style={{ gap: 5 }}>
            <Text style={[styles.bold, text]}>
              {site === "waist" ? "Waist" : "Hips"} · {preciseCm == null ? "Retake needed" : "≈ " + preciseCm.toFixed(1) + " cm around"}
            </Text>
            <Text style={text}>Front / back · {comparison(frontBack)}</Text>
            <Text style={text}>Left / right · {comparison(leftRight)}</Text>
          </View>
        );
      })}
      {breathing.length > 0 && <>
        <Text accessibilityRole="header" style={[styles.heading, text]}>Breathing cues</Text>
        <Text style={muted}>A timed window verifies stillness only. Side depth can also show a fall after the cue.</Text>
        <Text style={text}>{breathing.join("\n")}</Text>
      </>}
      {levels && (
        <>
          <Text accessibilityRole="header" style={[styles.heading, text]}>Measurement lines</Text>
          <Text style={muted}>{sections
            ? "Positions from the top of the outline, selected jointly across all four views. The live lines show starting positions."
            : "Position from the top of the outline, set from your front view and reused for each turn."}</Text>
          <Text style={text}>Waist · {(levels.waist * 100).toFixed(1)}%   Hips · {(levels.hip * 100).toFixed(1)}%</Text>
          {sections && sites.map(site => {
            const choice = sections[site];
            const reasons = {
              profile: "Interior contour selected",
              flat: "Kept start · flat contour",
              boundary: "Kept start · no interior peak",
              limitedCoverage: "Kept start · limited coverage",
            };
            return <Text key={site} style={text}>
              {site === "waist" ? "Waist" : "Hips"} · {reasons[choice.reason]} · {choice.supported}/25 levels usable
            </Text>;
          })}
          <Text style={text}>{retries.length ? retries.join("\n") : "No automatic retries needed"}</Text>
        </>
      )}
      {details.length > 0 && (
        <>
          <Text accessibilityRole="header" style={[styles.heading, text]}>Stability during each hold</Text>
          <Text style={muted}>Each width needs 4 or more samples within 2.5 cm. A hold with at least 6 samples can exclude one isolated outlier.</Text>
          <Text selectable style={[text, { lineHeight: 22 }]}>{details.join("\n")}</Text>
        </>
      )}
      <Text style={muted}>These lines approximate the waist and hips. Accuracy against a tape measure is still unverified.</Text>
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
