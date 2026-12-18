import React from "react";
import { NativeModules } from "react-native";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import { readBatches, seriesKey } from "@/features/testing/experiments";

jest.mock("expo-router", () => ({ Redirect: () => null }));
jest.mock("@/lib/authContext", () => ({
  useAuth: () => ({ userId: "tester", profile: { id: "tester", username: "MuscleMetric" } }),
}));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));
jest.mock("expo-device", () => ({ modelName: "test device" }));

it("runs the tenth combined scan, uploads once and preserves both the old batch and baseline", async () => {
  const scanWithMode = jest.fn(async (algorithm: string) => Array(4).fill({ algorithm, waist: 0.31, hip: 0.33 }));
  const original = NativeModules.DemoBodyScan;
  NativeModules.DemoBodyScan = { scanWithMode };
  try {
    const { default: Testing } = jest.requireActual("@/app/(tabs)/testing");
    const combined = seriesKey("tester", "combined-v1");
    const baseline = seriesKey("tester", "baseline-v1");
    const data = new Map([
      [baseline + ":cloud", "yes"],
      [baseline, JSON.stringify([{ time: 45, views: Array(4).fill({ waist: 0.3, hip: 0.34 }) }])],
      [combined, JSON.stringify(Array.from({ length: 9 }, (_, i) => ({
        time: 100 + i, views: Array(4).fill({ algorithm: "combined-v1", waist: 0.32, hip: 0.34 }),
      })))],
    ]);
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async k => data.get(k));
    (AsyncStorage.setItem as jest.Mock).mockImplementation(async (k, value) => data.set(k, value));
    (supabase.rpc as jest.Mock).mockResolvedValue({ error: null });
    const screen = render(<Testing />);
    await screen.findByText("9 scans synced to Supabase");
    fireEvent.press(screen.getByText("Start scan 10"));
    await screen.findByText("10 scans synced to Supabase");
    expect(scanWithMode).toHaveBeenCalledWith("combined-v1");
    expect(scanWithMode).toHaveBeenCalledTimes(1);
    expect((supabase.rpc as jest.Mock).mock.calls.filter(([, payload]) => payload.trials.length === 10)).toHaveLength(1);
    fireEvent.press(screen.getByText("Start next batch"));
    await screen.findByText("Combined · Batch 2");
    expect(readBatches(data.get(combined)!, "combined-v1").map(batch => batch.length)).toEqual([10, 0]);
    fireEvent.press(screen.getByText("Baseline"));
    await waitFor(() => expect(screen.getByText("1 scan synced to Supabase")).toBeTruthy());
    expect(screen.getByText("Start scan 2")).toBeTruthy();
  } finally {
    NativeModules.DemoBodyScan = original;
  }
});
