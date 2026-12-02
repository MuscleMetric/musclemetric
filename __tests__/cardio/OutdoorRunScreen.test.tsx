import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { router, useLocalSearchParams } from "expo-router";
import OutdoorRun from "@/app/features/cardio/outdoor-run";
import { listRuns } from "@/features/cardio/runStore";
import { finishRecorder } from "@/features/cardio/recorder";
import { backupRoute } from "@/features/cardio/syncRun";
import type { Run } from "@/features/cardio/runMetrics";

jest.mock("expo-router", () => ({ router: { push: jest.fn() }, useLocalSearchParams: jest.fn() }));
jest.mock("@/lib/authContext", () => ({ useAuth: () => ({ session: { user: { id: "a" } } }) }));
jest.mock("@/lib/useAppTheme", () => ({ useAppTheme: () => ({ colors: { text: "black", success: "green" } }) }));
jest.mock("@/ui", () => {
  const { View, Text, Pressable } = require("react-native");
  return { Screen: View, ScreenHeader: () => null, AuthRequiredState: () => null,
    Button: ({ title, disabled, onPress }: { title: string; disabled?: boolean; onPress: () => void }) =>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}><Text>{title}</Text></Pressable> };
});
jest.mock("@/features/cardio/recorder", () => ({ finishRecorder: jest.fn(), RunActionError: class extends Error {} }));
jest.mock("@/features/cardio/runStore", () => ({ listRuns: jest.fn(), subscribeRuns: () => () => {} }));
jest.mock("@/features/cardio/syncRun", () => ({ backupRoute: jest.fn() }));
jest.mock("@/features/cardio/analyticsData", () => ({ loadAnalyticsRuns: async (_owner: string, runs: Run[]) => runs }));
jest.mock("@/features/cardio/restoreRun", () => ({ restoreHistoryRun: jest.fn() }));
jest.mock("@/features/cardio/RouteMap", () => () => null);

test("requires a category, leaves effort optional, and reports a recoverable offline finish", async () => {
  jest.mocked(useLocalSearchParams).mockReturnValue({});
  const run: Run = { version: 1, autoBackup: true, id: "run", owner: "a", start: 0, end: null, activeSince: null, accumulatedMs: 10000,
    leg: 1, type: null, effort: null, historyId: null, routeSynced: false, rejected: 0,
    points: [{ latitude: 0, longitude: 0, accuracy: 5, time: 10000, activeMs: 10000, leg: 1, meters: 40 }] };
  jest.mocked(listRuns).mockResolvedValue([run]);
  jest.mocked(backupRoute).mockRejectedValue(Error("offline"));
  const view = render(<OutdoorRun />);
  const finish = await view.findByText("Finish and save run");
  fireEvent.press(finish);
  expect(finishRecorder).not.toHaveBeenCalled();
  fireEvent.press(view.getByText("Easy"));
  fireEvent.press(finish);
  await waitFor(() => expect(finishRecorder).toHaveBeenCalledWith("a", "run", "easy", null));
  await view.findByText("Run saved on this iPhone. Reconnect to sync.");
});

test("a GPS run already on the phone opens its workout from Running progress", async () => {
  jest.mocked(useLocalSearchParams).mockReturnValue({ view: "progress" });
  const start = Date.now() - 3600000;
  const run: Run = { version: 1, owner: "a", id: "gps", start, end: start + 1500000,
    activeSince: null, accumulatedMs: 1500000, leg: 0, rejected: 0, type: "easy", effort: null,
    summaryMeters: 2240, points: [], historyId: "saved-workout", routeSynced: true };
  jest.mocked(listRuns).mockResolvedValue([run]);
  const screen = render(<OutdoorRun />);
  fireEvent.press(await screen.findByText("View workout details ›"));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/features/progress/screens/historyDetail",
    params: { workoutHistoryId: "saved-workout", recordingId: "gps" } });
});


test("running progress shows every recent run, filters by used type, and switches metrics", async () => {
  jest.mocked(useLocalSearchParams).mockReturnValue({ view: "progress" });
  const now = Date.now();
  const completed = (
    id: string, daysAgo: number, type: "easy" | "tempo",
    km: number, elapsedSeconds: number
  ): Run => {
    const start = now - daysAgo * 86400000;
    return { version: 1, owner: "a", id, start, end: start + elapsedSeconds * 1000,
      activeSince: null, accumulatedMs: elapsedSeconds * 1000, leg: 0,
      rejected: 0, type, effort: null, summaryMeters: km * 1000,
      points: [], historyId: id + "-history", routeSynced: true };
  };
  jest.mocked(listRuns).mockResolvedValue([
    completed("tempo", 2, "tempo", 6, 1800),
    completed("easy", 5, "easy", 4, 1440),
    completed("expired", 100, "easy", 8, 2600),
  ]);

  const screen = render(<OutdoorRun />);
  await screen.findByText("Progress by run type");

  // Only categories with recent recorded sessions appear as options.
  expect(screen.getByText("Tempo")).toBeTruthy();
  expect(screen.getByText("Easy")).toBeTruthy();
  expect(screen.queryByText("Intervals")).toBeNull();
  expect(screen.getByText("6.00 km · 30:00 · 5:00 /km")).toBeTruthy();
  expect(screen.getByText("4.00 km · 24:00 · 6:00 /km")).toBeTruthy();
  expect(screen.queryByText("8.00 km · 43:20 · 5:25 /km")).toBeNull();

  fireEvent.press(screen.getByText("Tempo"));
  expect(screen.getByText("6.00 km · 30:00 · 5:00 /km")).toBeTruthy();
  expect(screen.queryByText("4.00 km · 24:00 · 6:00 /km")).toBeNull();

  fireEvent.press(screen.getAllByText("Time").slice(-1)[0]);
  expect(screen.getByText("Active time (minutes)")).toBeTruthy();
  expect(screen.getByText("30:00")).toBeTruthy();

  fireEvent.press(screen.getAllByText("Distance").slice(-1)[0]);
  expect(screen.getByText("Distance (km)")).toBeTruthy();
  expect(screen.getByText("6.00 km")).toBeTruthy();
});
