import React from "react";
import { AccessibilityInfo } from "react-native";
import { act, render } from "@testing-library/react-native";
import { DataLoader } from "@/ui/feedback/DataLoader";

jest.mock("@/lib/useAppTheme", () => ({ useAppTheme: () => ({
  colors: { primary: "#2563eb", textMuted: "#555" }, typography: { fontFamily: { medium: "System" } },
}) }));

test.each(["page", "section"] as const)("delays the %s loader and announces it once", async variant => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, "addEventListener").mockReturnValue({ remove: jest.fn() } as unknown as ReturnType<typeof AccessibilityInfo.addEventListener>);
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
  const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
  try {
    const screen = render(<DataLoader variant={variant} label="Loading records…" />);
    act(() => jest.advanceTimersByTime(199));
    expect(screen.queryByText("Loading records…")).toBeNull();
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(screen.getByRole("progressbar", { name: "Loading records…" })).toBeTruthy();
    expect(announce).toHaveBeenCalledTimes(1);
    screen.unmount();
  } finally {
    jest.restoreAllMocks();
    jest.useRealTimers();
  }
});
