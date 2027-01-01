import React from "react";
import { render } from "@testing-library/react-native";
import RootLayout from "@/app/_layout";

let mockPath = "/user";
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("expo-router", () => ({
  Stack: Object.assign(() => null, { Screen: () => null }),
  usePathname: () => mockPath,
  useRouter: () => ({}),
  useSegments: () => [],
  useRootNavigationState: () => ({ key: "main" }),
}));
jest.mock("react-native-url-polyfill/auto", () => ({}));
jest.mock("react-native-get-random-values", () => ({}));
jest.mock("@/lib/authContext", () => ({
  AuthProvider: jest.requireActual("react-native").View,
  useAuth: () => ({ session: { user: { id: "test" } }, loading: false }),
}));
jest.mock("@/features/cardio/runStore", () => ({
  subscribeRuns: () => () => {},
  pruneDeviceRoutes: async () => {},
}));
jest.mock("@/features/cardio/recorder", () => ({
  reconcileRecorder: async () => {},
}));
jest.mock("@/features/cardio/syncRun", () => ({
  retryRunUploads: async () => false,
}));
jest.mock("@react-navigation/native", () => ({
  ThemeProvider: jest.requireActual("react-native").View,
}));
jest.mock("react-native-gesture-handler", () => ({
  GestureHandlerRootView: jest.requireActual("react-native").View,
}));
jest.mock("@/app/theme", () => ({}));
jest.mock("@/app/_components/splashScreen", () => ({
  SplashScreen: () => null,
}));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("expo-notifications", () => ({ setNotificationHandler: () => {} }));
jest.mock("@/lib/notifications/registerForPushNotifications", () => ({
  registerForPushNotificationsAsync: async () => ({ granted: false }),
}));
jest.mock("@/lib/notifications/saveDeviceToken", () => ({}));
jest.mock("@sentry/react-native", () => ({
  addBreadcrumb: () => {},
  setUser: () => {},
}));
jest.mock("@/app/sentry", () => ({ initSentry: () => {} }));
jest.mock(
  "@/app/features/workouts/live/session/ActiveWorkoutSessionProvider",
  () => ({
    ActiveWorkoutSessionProvider: jest.requireActual("react-native").View,
  }),
);
jest.mock("@/app/features/workouts/live/session/ActiveWorkoutBar", () => ({
  ActiveWorkoutBar: () => {
    const { Text } = jest.requireActual("react-native");
    return <Text>Personal draft</Text>;
  },
}));
jest.mock("@/app/features/workouts/components/ResumeWorkoutGate", () => ({
  ResumeWorkoutGate: () => {
    const { Text } = jest.requireActual("react-native");
    return <Text>Resume draft</Text>;
  },
}));

test("Coach hides both Personal draft overlays until returning to Personal", () => {
  const r = render(<RootLayout />);
  expect(r.getAllByText(/draft/)).toHaveLength(2);
  mockPath = "/coach";
  r.rerender(<RootLayout />);
  expect(r.queryAllByText(/draft/)).toHaveLength(0);
  mockPath = "/user";
  r.rerender(<RootLayout />);
  expect(r.getAllByText(/draft/)).toHaveLength(2);
});
