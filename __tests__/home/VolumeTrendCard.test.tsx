import React from "react";
import { render } from "@testing-library/react-native";
import { VolumeTrendCard } from "@/app/features/home/ui/cards/VolumeTrendCard";
import { loadWeeklyDistance } from "@/features/cardio/analyticsData";

jest.mock("@/lib/authContext", () => ({
  useAuth: () => ({ session: { user: { id: "owner" } } }),
}));
jest.mock("@/lib/useAppTheme", () => ({
  useAppTheme: () => ({
    colors: { text: "#111", textMuted: "#777", primary: "#2563eb",
      success: "#22c55e", border: "#ddd" },
    typography: { size: { h2: 20, sub: 14, meta: 12 }, fontFamily: { bold: "System" } },
    layout: { space: { lg: 16, md: 8 }, radius: { xl: 20 } },
  }),
}));
jest.mock("@/ui", () => {
  const { View, Text } = require("react-native");
  return {
    Card: ({ children, style }: any) => <View style={style}>{children}</View>,
    Pill: ({ label }: any) => <Text>{label}</Text>,
  };
});
jest.mock("react-native-svg", () => {
  const { View } = require("react-native");
  return { __esModule: true, default: View, Circle: View, Line: View, Path: View };
});
jest.mock("@/features/cardio/analyticsData", () => ({
  loadWeeklyDistance: jest.fn(),
}));

const card = {
  value: 12450, delta_pct: 10,
  sparkline: [
    { label: "W1", value: 9000 }, { label: "W2", value: 10000 },
    { label: "W3", value: 11000 }, { label: "W4", value: 12450 },
  ],
};

test("Home displays independent weight and distance graphs without mixing units", async () => {
  const now = Date.now();
  jest.mocked(loadWeeklyDistance).mockResolvedValue([
    { date: now, km: 6 }, { date: now - 3600000, km: 1.5 },
    { date: now - 7 * 86400000, km: 5 },
  ]);
  const screen = render(<VolumeTrendCard card={card} summary={{ server_time: "latest" }} />);

  expect(screen.getByText("Weight moved")).toBeTruthy();
  expect(screen.getByText("12,450 kg")).toBeTruthy();
  expect(screen.getByText("Distance covered")).toBeTruthy();
  expect(await screen.findByText("7.50 km")).toBeTruthy();
  expect(screen.getByText("+50%")).toBeTruthy();
  expect(loadWeeklyDistance).toHaveBeenCalledWith("owner", expect.any(String));
});

test("Home surfaces a distance query failure instead of reporting a false zero", async () => {
  jest.mocked(loadWeeklyDistance).mockRejectedValue(new Error("Offline"));
  const screen = render(<VolumeTrendCard card={card} summary={{ server_time: "latest" }} />);
  expect(await screen.findByText("Could not load distance history.")).toBeTruthy();
  expect(screen.queryByText("0.00 km")).toBeNull();
  expect(screen.getByText("12,450 kg")).toBeTruthy();
});
