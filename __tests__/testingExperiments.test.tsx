import React from "react";
import { act, fireEvent, render, renderHook, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import { capture, matchesMode, readBatches, seriesKey, type ScanMode } from "@/features/testing/experiments";
import { useScanSeries } from "@/features/testing/useScanSeries";
import { CloudSeries } from "@/features/testing/CloudSeries";
import { ScanResults } from "@/features/testing/ScanResults";
import type { BodyView, Section } from "@/features/testing/estimates";
import { pairedSummary, uploadTrial } from "@/features/testing/validationStats";

jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));
jest.mock("expo-device", () => ({ modelName: "test model" }));

const key = seriesKey("owner", "baseline-v1");
const combinedKey = seriesKey("owner", "combined-v1");
const memory = new Map<string, string>();

function section(width: number): Section {
  return { reason: "profile", offset: -2, step: 0.0025, supported: 25, anchorLevel: 0.4, anchorMetres: width };
}

function views(algorithm: ScanMode = "combined-v1"): BodyView[] {
  return Array.from({ length: 4 }, () => ({
    algorithm, waist: 0.29, hip: 0.34,
    levels: { waist: 0.395, hip: 0.5 },
    sections: { waist: section(0.3), hip: section(0.33) },
    acceptedAttempts: { waist: 0, hip: 1 },
    attempts: [0.31, 0.32].map(width => ({
      breath: { method: "fallThenStable", samples: 8, exhaleSeconds: 2.3, dropMm: 8,
        windowSeconds: 0.95, beforeCue: { waist: width, hip: width } },
    })),
  }));
}

beforeEach(() => {
  memory.clear();
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async name => memory.get(name) ?? null);
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (name, value) => { memory.set(name, value); });
});

it("imports the exact legacy key only as baseline and rejects duplicates or mixed modes", () => {
  const trial = { time: 42, views: Array(4).fill({ waist: 0.29, hip: null }) };
  expect(key).toBe("testing:lidar:baseline:v1:owner");
  expect(readBatches(JSON.stringify([trial]), "baseline-v1")).toEqual([[trial]]);
  expect(() => readBatches(JSON.stringify([trial]), "combined-v1")).toThrow();
  expect(() => readBatches(JSON.stringify([trial, trial]), "baseline-v1")).toThrow();
  expect(matchesMode([...views().slice(1), views("sections-v1")[0]], "combined-v1")).toBe(false);
  expect(matchesMode(views().slice(1), "combined-v1")).toBe(false);
});

it("requires native mode acknowledgement and handles cancellation and older binaries", async () => {
  const scan = jest.fn().mockResolvedValue(views("baseline-v1"));
  await expect(capture({ scan }, "combined-v1")).rejects.toThrow("Rebuild");
  expect(scan).not.toHaveBeenCalled();
  expect(await capture({ scan }, "baseline-v1")).toBeTruthy();
  const scanWithMode = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(views("baseline-v1"));
  expect(await capture({ scan, scanWithMode }, "combined-v1")).toBeNull();
  await expect(capture({ scan, scanWithMode }, "combined-v1")).rejects.toThrow("unexpected mode");
  expect(scanWithMode).toHaveBeenCalledWith("combined-v1");
});

it("keeps ten baseline scans, switches batches without deleting data and respects the account opt-in", async () => {
  const original = JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ time: i + 1, views: views("baseline-v1") })));
  memory.set(key, original);
  memory.set(key + ":cloud", "yes");
  const { result, unmount } = renderHook(() => useScanSeries("owner", "combined-v1", true));
  await waitFor(() => expect(result.current.loaded).toBe(true));
  expect(result.current.cloud).toBe(true);
  expect(result.current.trials).toHaveLength(0);
  const first = { time: 101, views: views() };
  await act(async () => { await result.current.add(first); });
  await act(async () => { await result.current.add(first); });
  await act(async () => { await result.current.add({ time: 102, views: views("sections-v1") }); });
  expect(result.current.trials).toEqual([first]);
  await act(async () => { await result.current.nextBatch(); });
  expect(result.current.trials).toEqual([]);
  const second = { time: 103, views: views() };
  await act(async () => { await result.current.add(second); });
  expect(readBatches(memory.get(combinedKey)!, "combined-v1")).toEqual([[first], [second]]);
  act(() => result.current.select(0));
  await act(async () => { await result.current.add({ time: 104, views: views() }); });
  expect(result.current.trials).toEqual([first]);
  await act(async () => { await result.current.removeLocal(); });
  expect(result.current.trials).toEqual([second]);
  expect(memory.get(key)).toBe(original);
  unmount();
  const other = renderHook(() => useScanSeries("other", "combined-v1", false));
  await waitFor(() => expect(other.result.current.loaded).toBe(true));
  expect(other.result.current.trials).toEqual([]);
  expect(other.result.current.cloud).toBe(false);
});

it("does not overwrite unreadable storage or lose saved scans on a failed write", async () => {
  memory.set(combinedKey, "corrupt");
  const { result } = renderHook(() => useScanSeries("owner", "combined-v1", true));
  await waitFor(() => expect(result.current.busy).toBe(false));
  expect(result.current.loaded).toBe(false);
  await act(async () => { await result.current.add({ time: 2, views: views() }); });
  expect(memory.get(combinedKey)).toBe("corrupt");
  const original = { time: 10, views: views() };
  memory.set(combinedKey, JSON.stringify([original]));
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.loaded).toBe(true));
  (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(Error("disk full"));
  await act(async () => { await result.current.add({ time: 20, views: views() }); });
  expect(result.current.error).toMatch(/Retry/);
  expect(result.current.trials).toEqual([original]);
});

it("uses each site's accepted hold and keeps matched controls on identical scans", () => {
  const trial = { time: 42, views: views() };
  const rejected = { time: 43, views: views() };
  rejected.views[3].attempts![0].breath!.beforeCue.waist = 0.41;
  const waist = pairedSummary([trial, rejected], "waist", 91)!;
  expect(waist.map(row => row.n)).toEqual([1, 1, 1]);
  [31, 30, 29].forEach((d, i) => expect(waist[i].mean).toBeCloseTo(Math.PI * d));
  expect(waist[2].mae).toBeCloseTo(Math.abs(Math.PI * 29 - 91));
  expect(pairedSummary([trial], "hip")![0].mean).toBeCloseTo(Math.PI * 32);
  expect(pairedSummary([{ ...trial, views: views("baseline-v1") }], "hip")).toBeNull();
  expect(uploadTrial(trial).waist).toBeCloseTo(Math.PI * 29);
});

it("displays timed versus observed windows and shared candidate coverage", () => {
  const data = views();
  data[0].attempts![0].breath!.method = "timedStable";
  const screen = render(<ScanResults views={data} />);
  expect(screen.getByText(/Front · Timed steady window/)).toBeTruthy();
  expect(screen.getByText(/Left side · Depth fell and settled/)).toBeTruthy();
  expect(screen.getByText(/Waist · Interior contour selected · 25\/25/)).toBeTruthy();
});

it("retries the same batch with all four views and algorithm metadata", async () => {
  (supabase.rpc as jest.Mock).mockResolvedValueOnce({ error: "offline" }).mockResolvedValueOnce({ error: null });
  const trial = { time: 1234, views: views() };
  const screen = render(<CloudSeries trials={[trial]} stop={jest.fn()} />);
  await screen.findByText(/Upload failed/);
  fireEvent.press(screen.getByText("Sync now"));
  await screen.findByText("1 scan synced to Supabase");
  expect(supabase.rpc).toHaveBeenCalledTimes(2);
  expect(supabase.rpc).toHaveBeenLastCalledWith("sync_lidar_series", {
    series: 1234, model: "test model", trials: [uploadTrial(trial)],
  });
});
