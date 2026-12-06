import React from "react";
import { Text, View } from "react-native";

import { useAppTheme } from "@/lib/useAppTheme";
import type { DeepAnalyticsPayload } from "../types";

import { strengthHeadline } from "../utils/sessionHeadlines";

type Props = {
  payload: DeepAnalyticsPayload;
};

export function DeepAnalyticsHeader({ payload }: Props) {
  const { colors, typography, layout } = useAppTheme();

  return (
    <View style={{ gap: layout.space.xs }}>
      <Text
        style={{
          color: colors.text,
          fontFamily: typography.fontFamily.bold,
          fontSize: 28,
          letterSpacing: -0.4,
        }}
      >
        {payload.meta.exercise_name}
      </Text>

      <Text
        style={{
          color: colors.textMuted,
          fontFamily: typography.fontFamily.regular,
          fontSize: 18,
        }}
      >
        {strengthHeadline(payload) ?? "Log a weighted set to start your history."}
      </Text>
    </View>
  );
}
