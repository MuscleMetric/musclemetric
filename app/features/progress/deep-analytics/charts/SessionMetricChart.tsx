import React, { useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { useAppTheme } from "@/lib/useAppTheme";

export type MetricPoint = { id: string; label: string; value: number; detail: string };
type Props = {
  points: MetricPoint[]; axis: string; formatTick?: (v: number) => string;
  centerAxis?: boolean; centerDetail?: boolean;
  mode?: "bars" | "pace"; height?: number; empty?: string;
};

export function SessionMetricChart({ points, axis, formatTick = n => n.toLocaleString("en-GB"),
  centerAxis = false, centerDetail = false, mode = "bars", height = 175, empty = "No valid entries for this metric yet." }: Props) {
  const { colors } = useAppTheme();
  const [viewport, setViewport] = useState(0);
  const [selected, setSelected] = useState<string>();
  const scroll = useRef<ScrollView>(null);
  if (!points.length) return <Text style={{ color: colors.textMuted }}>{empty}</Text>;
  const pace = mode === "pace";
  const values = points.map(p => p.value);
  const min = pace ? Math.min(...values) : 0;
  const max = Math.max(...values);
  const rough = Math.max((max - min) / 3, pace ? 5 : 0.01);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5, 10].find(n => n * magnitude >= rough) ?? 10) * magnitude;
  const low = pace ? Math.max(0, Math.floor(min / step) * step - (max === min ? step : 0)) : 0;
  const high = Math.max(low + step, Math.ceil(max / step) * step + (pace && max === min ? step : 0));
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step);
  const y = (value: number) => 12 + (pace ? value - low : high - value) / (high - low) * (height - 45);
  const width = Math.max(viewport, points.length * 56);
  const slot = width / points.length;
  const x = (i: number) => slot * (i + 0.5);
  const active = points.find(p => p.id === selected) ?? points[points.length - 1];
  const labelWidth = Math.max(38, ...ticks.map(t => 9 + formatTick(t).length * 7));
  return <View style={{ gap: 6 }}>
    <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: centerAxis ? "center" : "left" }}>{axis}</Text>
    <View style={{ flexDirection: "row" }}>
      <Svg width={labelWidth} height={height}>
        {ticks.map(t => <SvgText key={t} x={labelWidth - 5} y={y(t) + 4} textAnchor="end" fontSize={11} fill={colors.textMuted}>{formatTick(t)}</SvgText>)}
      </Svg>
      <View style={{ flex: 1 }} onLayout={e => setViewport(e.nativeEvent.layout.width)}>
        <ScrollView horizontal ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
          <Svg width={width} height={height}>
            {ticks.map(t => <Line key={t} x1={0} x2={width} y1={y(t)} y2={y(t)} stroke={colors.border} />)}
            {pace && <Path d={points.map((p, i) => (i ? "L" : "M") + x(i) + " " + y(p.value)).join(" ")} fill="none" stroke={colors.primary} strokeWidth={2} />}
            {points.map((p, i) => <React.Fragment key={p.id}>
              {pace ? <Circle cx={x(i)} cy={y(p.value)} r={p.id === active.id ? 5 : 3} fill={colors.primary} /> :
                <Rect x={x(i) - slot * .24} y={y(p.value)} width={slot * .48} height={Math.max(0, y(0) - y(p.value))} rx={3} fill={colors.primary} opacity={p.id === active.id ? 1 : .72} />}
              <SvgText x={x(i)} y={height - 11} textAnchor="middle" fill={colors.textMuted} fontSize={11}>{p.label}</SvgText>
              <Rect x={slot * i} y={0} width={slot} height={height} fill="transparent"
                accessible accessibilityLabel={p.detail} onPress={() => setSelected(p.id)} />
            </React.Fragment>)}
          </Svg>
        </ScrollView>
      </View>
    </View>
    <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontWeight: "600", textAlign: centerDetail ? "center" : "left" }}>{active.detail}</Text>
  </View>;
}
