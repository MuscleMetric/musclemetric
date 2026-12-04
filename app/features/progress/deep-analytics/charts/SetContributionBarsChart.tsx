import React from "react";
import type { DeepAnalyticsPayload } from "../types";
import { SessionMetricChart } from "./SessionMetricChart";

export function SetContributionBarsChart({ data, height }: { data: DeepAnalyticsPayload["charts"]["set_contribution"]; height?: number }) {
  return <SessionMetricChart centerDetail height={height} axis="Volume per set (kg)" points={data.filter(p => Number.isFinite(p.volume)).map(p => ({
    id: p.set_id, label: "Set " + p.set_number, value: p.volume,
    detail: "Set " + p.set_number + " · " + p.weight_kg + " kg × " + p.reps + " = " + p.volume.toLocaleString("en-GB") + " kg",
  }))} />;
}
