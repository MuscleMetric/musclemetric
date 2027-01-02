import React from "react";
import { render } from "@testing-library/react-native";
import { PlanGoalsCard } from "@/app/features/home/ui/cards/PlanGoalsCard";

jest.mock("expo-router", () => ({ router: {} }));
jest.mock("@/ui", () => {
  const { View } = require("react-native");
  return { Card: View, ProgressBar: ({ valuePct }: { valuePct: number }) =>
    <View accessibilityValue={{ now: valuePct }} testID="bar" /> };
});

test("Home shows progress from the qualifying set, including no result and above target", () => {
  const card = (progress_pct: number) => ({ items: [{ id: "a", title: "Bench", progress_pct }] });
  const view = render(<PlanGoalsCard card={card(0)} />);
  expect(view.getByText("0%")).toBeTruthy();
  for (const [score, displayed] of [[50, 50], [99, 99], [110, 100]]) {
    view.rerender(<PlanGoalsCard card={card(score)} />);
    expect(view.getByText(displayed + "%")).toBeTruthy();
    expect(view.getByTestId("bar").props.accessibilityValue.now).toBe(displayed);
  }
});
