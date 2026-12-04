import React from "react";
import type { DeepAnalyticsPayload } from "../types";
import { shortLabel } from "../utils/deepAnalyticsFormat";
import { SessionMetricChart } from "./SessionMetricChart";

export function VolumeBarsChart({ data, height }: { data: DeepAnalyticsPayload["charts"]["volume_trend"]; height?: number }) {
  return <SessionMetricChart centerAxis height={height} axis="Session volume (kg)" points={data.filter(p => Number.isFinite(p.volume)).map((p, i) => ({
    id: p.date + i, label: shortLabel(p.date), value: p.volume,
    detail: shortLabel(p.date) + " · " + p.volume.toLocaleString("en-GB") + " kg",
  }))} />;
}
