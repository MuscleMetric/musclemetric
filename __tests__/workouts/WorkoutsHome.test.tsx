/* eslint-disable @typescript-eslint/no-require-imports -- Native UI stubs for the no-plan navigation regression. */
import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { router } from "expo-router";

import { StateRenderer } from "@/app/features/workouts/screens/WorkoutsHome";
import type { WorkoutsTabPayload } from "@/app/features/workouts/types/workoutsTab";

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
}));

jest.mock("@/lib/authContext", () => ({
  useAuth: () => ({ session: null }),
}));

jest.mock("@/lib/logger", () => ({
  log: { error: jest.fn(), warn: jest.fn(), info: jest.fn() },
}));

jest.mock("@/ui", () => ({
  Screen: ({ children }: { children?: React.ReactNode }) => children ?? null,
  LoadingScreen: () => null,
  ErrorState: () => null,
  AuthRequiredState: () => null,
}));

jest.mock("@/app/features/workouts/data/useWorkoutsTab", () => ({
  useWorkoutsTab: () => ({ loading: false, error: null, data: null, refetch: jest.fn() }),
}));

jest.mock("@/app/features/workouts/components/CreateWorkoutModal", () => ({
  CreateWorkoutModal: () => null,
}));

jest.mock("@/lib/useAppTheme", () => ({
  useAppTheme: () => ({
    colors: { bg: "#fff" },
    layout: { space: { md: 16, lg: 24 } },
  }),
}));

jest.mock("@/app/features/workouts/sections/OptionalSessionsSection", () => {
  const { Pressable, Text } = require("react-native");
  return {
    OptionalSessionsSection: ({
      onQuickStart,
    }: {
      onQuickStart?: () => void;
    }) => (
      <Pressable accessibilityRole="button" onPress={onQuickStart}>
        <Text>Quick Start Workout</Text>
      </Pressable>
    ),
  };
});

jest.mock("@/app/features/workouts/sections/NoPlanCtaSection", () => ({
  NoPlanCtaSection: () => null,
}));

jest.mock("@/app/features/workouts/sections/MyWorkoutsSection", () => ({
  MyWorkoutsSection: () => null,
}));

jest.mock("@/app/features/workouts/sections/NewUserSetupSection", () => ({
  NewUserSetupSection: () => null,
}));

jest.mock("@/app/features/workouts/sections/SuggestedSection", () => ({
  SuggestedSection: () => null,
}));

jest.mock("@/app/features/workouts/sections/ActivePlanHeroSection", () => ({
  ActivePlanHeroSection: () => null,
}));

jest.mock("@/app/features/workouts/sections/PlanScheduleSection", () => ({
  PlanScheduleSection: () => null,
}));

beforeEach(() => {
  jest.clearAllMocks();
});

it("shows Quick Start and opens an empty live workout when no plan is active", () => {
  const payload: WorkoutsTabPayload = {
    state: "no_plan",
    workoutsTotal: 0,
    myWorkouts: {
      title: "My workouts",
      seeAll: false,
      items: [],
    },
  };

  const screen = render(
    <StateRenderer
      payload={payload}
      userId="feedback-test-user"
      onOpenCreate={jest.fn()}
    />,
  );

  fireEvent.press(screen.getByText("Quick Start Workout"));

  expect(router.push).toHaveBeenCalledWith({
    pathname: "/features/workouts/live",
  });
});
