import React, { useMemo } from "react";
import { View, Text } from "react-native";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";

import { useAppTheme } from "@/lib/useAppTheme";
import type { DeepAnalyticsPayload } from "../types";
import { niceCeil, niceFloor, ticks } from "../utils/deepAnalyticsMath";

type Props = {
  data: DeepAnalyticsPayload["charts"]["weight_vs_reps"];
  timezone?: string;
  estimated1rm?: number | null;
  height?: number;
};

const WIDTH = 320;
const PADDING_X = 34;
const PADDING_TOP = 18;
const PADDING_BOTTOM = 34;

function epleyWeightForReps(e1rm: number, reps: number) {
  return e1rm / (1 + reps / 30);
}

export function WeightVsRepsScatterChart({
  data,
  timezone,
  estimated1rm,
  height = 190,
}: Props) {
  const { colors, typography } = useAppTheme();

  const [selected, setSelected] = React.useState<number | null>(null);
  const chart = useMemo(() => {
    const points = data.filter(
      (p) => Number.isFinite(p.reps) && Number.isFinite(p.weight_kg),
    );

    const hasEstimate =
      Number.isFinite(Number(estimated1rm)) && Number(estimated1rm) > 0;

    if (points.length === 0) return null;

    const maxLoggedReps =
      points.length > 0 ? Math.max(...points.map((p) => p.reps)) : 1;

    const curveRepsMin = 1;
    const curveRepsMax = Math.max(1, Math.round(maxLoggedReps));

    const repsMin =
      points.length > 0
        ? Math.max(0, Math.min(...points.map((p) => p.reps), curveRepsMin) - 1)
        : curveRepsMin;

    const repsMax =
      points.length > 0
        ? Math.max(...points.map((p) => p.reps), curveRepsMax) + 1
        : curveRepsMax;

    const e1rmCurve = hasEstimate
      ? Array.from({ length: curveRepsMax - curveRepsMin + 1 }, (_, i) => {
          const reps = curveRepsMin + i;

          return {
            reps,
            weight: epleyWeightForReps(Number(estimated1rm), reps),
          };
        })
      : [];

    const allWeights = [
      ...points.map((p) => p.weight_kg),
      ...e1rmCurve.map((p) => p.weight),
    ].filter(Number.isFinite);

    if (allWeights.length === 0) return null;

    const weightMin = niceFloor(Math.min(...allWeights));
    const weightMax = niceCeil(Math.max(...allWeights));
    const safeWeightMax = weightMin === weightMax ? weightMax + 10 : weightMax;

    const innerWidth = WIDTH - PADDING_X * 2;
    const innerHeight = height - PADDING_TOP - PADDING_BOTTOM;

    const x = (reps: number) =>
      PADDING_X + ((reps - repsMin) / (repsMax - repsMin)) * innerWidth;

    const y = (weight: number) =>
      PADDING_TOP +
      ((safeWeightMax - weight) / (safeWeightMax - weightMin)) * innerHeight;

    return {
      points,
      e1rmCurve,
      repsMin,
      repsMax,
      weightMin,
      weightMax: safeWeightMax,
      x,
      y,
      yTicks: ticks(weightMin, safeWeightMax, 4),
    };
  }, [data, estimated1rm, height]);

  if (!chart) {
    return (
      <View style={{ height, alignItems: "center", justifyContent: "center" }}>
        <Text
          style={{
            color: colors.textMuted,
            fontFamily: typography.fontFamily.regular,
          }}
        >
          Not enough set data yet
        </Text>
      </View>
    );
  }

  function setLabel(point: Props["data"][number]) {
    const date = new Date(point.completed_at);
    const label = point.weight_kg + " kg × " + point.reps;
    return Number.isFinite(date.getTime()) ? label + " · " + date.toLocaleDateString("en-GB", {
      day: "numeric", month: "short", year: "numeric", timeZone: timezone || "UTC",
    }) : label;
  }

  const curvePath =
    chart.e1rmCurve.length > 1
      ? chart.e1rmCurve
          .map((point, index) => {
            const cmd = index === 0 ? "M" : "L";
            return `${cmd} ${chart.x(point.reps)} ${chart.y(point.weight)}`;
          })
          .join(" ")
      : "";

  return (
    <View><Text style={{ color: colors.textMuted, textAlign: "center" }}>Weight (kg)</Text>
    <Svg width="100%" height={height} viewBox={`0 0 ${WIDTH} ${height}`}>
      {chart.yTicks.map((tick) => {
        const y = chart.y(tick);

        return (
          <React.Fragment key={tick}>
            <Line
              x1={PADDING_X}
              x2={WIDTH - PADDING_X}
              y1={y}
              y2={y}
              stroke={colors.border}
              strokeWidth={1}
            />
            <SvgText
              x={PADDING_X - 8}
              y={y + 4}
              fontSize={10}
              fill={colors.textMuted}
              textAnchor="end"
            >
              {Math.round(tick)}
            </SvgText>
          </React.Fragment>
        );
      })}

      {curvePath ? (
        <Path
          d={curvePath}
          stroke={colors.textMuted}
          strokeWidth={2}
          strokeDasharray="5 5"
          fill="none"
          opacity={0.75}
        />
      ) : null}

      {chart.points.map((point, index) => (
        <React.Fragment key={point.completed_at + index}>
          <Circle cx={chart.x(point.reps)} cy={chart.y(point.weight_kg)} r={selected === index ? 6 : 4} fill={colors.primary} />
          <Circle cx={chart.x(point.reps)} cy={chart.y(point.weight_kg)} r={11} fill="transparent"
            accessible accessibilityLabel={setLabel(point)}
            onPress={() => setSelected(index)} />
        </React.Fragment>
      ))}
      {Array.from({ length: 6 }, (_, i) => Math.round(chart.repsMin + i * (chart.repsMax - chart.repsMin) / 5))
        .filter((v, i, all) => all.indexOf(v) === i).map(rep =>
          <SvgText key={rep} x={chart.x(rep)} y={height - 10} fill={colors.textMuted} fontSize={11} textAnchor="middle">{rep}</SvgText>)}
    </Svg>
    <Text style={{ color: colors.textMuted, textAlign: "center" }}>Reps</Text>
    <Text style={{ color: colors.text, textAlign: "center" }}>{selected != null && chart.points[selected]
      ? setLabel(chart.points[selected])
      : "Tap a set to see its weight, reps and date."}</Text></View>
  );
}
