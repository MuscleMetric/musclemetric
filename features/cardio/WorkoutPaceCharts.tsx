import React from "react";
import { ScrollView, Text, View } from "react-native";
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { useAppTheme } from "@/lib/useAppTheme";
import { cardioTime } from "@/app/features/progress/deep-analytics/utils/cardioFormat";
import type { PaceSample } from "./paceSeries";

const left = 40, top = 18, bottom = 160, rightMargin = 10;
const height = bottom + 28;

function paceScale(values: number[]) {
  let min = Infinity, max = 0;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  const roughStep = Math.max(5, (max - min) / 4);
  const step = [5, 10, 15, 30, 60, 120, 300, 600].find(s => s >= roughStep) ?? Math.ceil(roughStep / 60) * 60;
  const low = Math.max(0, Math.floor((min - 1) / step) * step);
  const high = Math.max(low + 2 * step, Math.ceil((max + 1) / step) * step);
  const ticks = Array.from({ length: 1 + (high - low) / step }, (_, i) => low + i * step);
  return { ticks, y: (pace: number) => top + (pace - low) / (high - low) * (bottom - top) };
}

function PaceAxis({ scale, width }: { scale: ReturnType<typeof paceScale>; width: number }) {
  const { colors } = useAppTheme();
  return <>{scale.ticks.map(tick => <React.Fragment key={tick}>
    <Line x1={left} x2={width - rightMargin} y1={scale.y(tick)} y2={scale.y(tick)} stroke={colors.border} />
    <SvgText x={left - 5} y={scale.y(tick) + 4} textAnchor="end" fontSize={11} fill={colors.textMuted}>
      {tick === 0 ? "0:00" : cardioTime(tick)}
    </SvgText>
  </React.Fragment>)}</>;
}

export function DistancePaceChart({ series, km, average }: { series: PaceSample[][]; km: number; average: number }) {
  const { colors } = useAppTheme();
  const width = 330, right = width - rightMargin;
  const paces = series.flatMap(segment => segment.map(sample => sample.secondsPerKm));
  const hasAverage = Number.isFinite(average) && average > 0;
  const scale = paceScale(hasAverage ? [...paces, average] : paces);
  const x = (meters: number) => left + (right - left) * meters / (km * 1000);
  return <View style={{ gap: 4 }}>
    <Text style={{ color: colors.textMuted }}>Pace (min/km)</Text>
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} accessibilityRole="image"
      accessibilityLabel="Pace over distance, faster at the top">
      <PaceAxis scale={scale} width={width} />
      {hasAverage && <Line x1={left} x2={right} y1={scale.y(average)} y2={scale.y(average)}
        stroke={colors.textMuted} strokeDasharray="5 4" />}
      {series.map((segment, i) => segment.length === 1
        ? <Circle key={i} cx={x(segment[0].meters)} cy={scale.y(segment[0].secondsPerKm)} r={3} fill={colors.primary} />
        : <Path key={i} d={segment.map((p, j) => (j ? "L" : "M") + x(p.meters) + " " + scale.y(p.secondsPerKm)).join(" ")}
            stroke={colors.primary} strokeWidth={2.5} strokeLinejoin="round" fill="none" />)}
      {[0, 0.25, 0.5, 0.75, 1].map(f => <SvgText key={f} x={left + (right - left) * f} y={bottom + 19}
        textAnchor={f === 1 ? "end" : "middle"} fontSize={11} fill={colors.textMuted}>
        {Number((km * f).toFixed(2))}
      </SvgText>)}
    </Svg>
    <Text style={{ color: colors.textMuted, textAlign: "center" }}>Distance (km)</Text>
    {hasAverage && <Text style={{ color: colors.textMuted, textAlign: "center" }}>Dashed line · average {cardioTime(average)}/km</Text>}
  </View>;
}

export type SplitRow = { distance: number; seconds: number; partial: boolean };

export function SplitPaceChart({ rows, fastest }: { rows: SplitRow[]; fastest: number | null }) {
  const { colors } = useAppTheme();
  const [viewport, setViewport] = React.useState(0);
  const bars = rows.map((row, i) => ({
    label: row.partial ? Math.round(row.distance) + " m" : String(i + 1),
    pace: row.seconds * 1000 / row.distance, partial: row.partial, index: i,
  })).filter(bar => Number.isFinite(bar.pace) && bar.pace > 0);
  if (!bars.length) return null;
  const scale = paceScale(bars.map(bar => bar.pace));
  const width = Math.max(viewport, left + rightMargin + bars.length * 41);
  const slot = (width - left - rightMargin) / bars.length;
  return <View onLayout={event => setViewport(event.nativeEvent.layout.width)} style={{ gap: 4 }}>
    <Text style={{ color: colors.textMuted }}>Split pace (min/km)</Text>
    {viewport > 0 && <ScrollView horizontal scrollEnabled={width > viewport} showsHorizontalScrollIndicator={width > viewport}>
      <Svg width={width} height={height} accessibilityRole="image" accessibilityLabel="Average pace per split, faster at the top">
        <PaceAxis scale={scale} width={width} />
        {bars.map((bar, i) => {
          const center = left + slot * (i + 0.5), barWidth = Math.min(38, slot * 0.65);
          const y = scale.y(bar.pace);
          return <React.Fragment key={bar.index}>
            <Rect x={center - barWidth / 2} y={y} width={barWidth} height={bottom - y} rx={3}
              fill={bar.index === fastest ? colors.success : colors.primary} opacity={bar.partial ? 0.6 : 1} />
            <SvgText x={center} y={y - 4} textAnchor="middle" fontSize={11} fill={colors.text}>{cardioTime(bar.pace)}</SvgText>
            <SvgText x={center} y={bottom + 18} textAnchor="middle" fontSize={11} fill={colors.textMuted}>{bar.label}</SvgText>
          </React.Fragment>;
        })}
      </Svg>
    </ScrollView>}
    <Text style={{ color: colors.textMuted, textAlign: "center" }}>Kilometre split</Text>
  </View>;
}
