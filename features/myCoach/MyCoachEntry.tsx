import React from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAppTheme } from "@/lib/useAppTheme";
import { useMyCoach } from "./connection";

export function MyCoachEntry({ home = false }: { home?: boolean }) {
  const { data, known, loading, error } = useMyCoach();
  const { colors, layout, typography } = useAppTheme();
  const router = useRouter();
  // Keep the private beta out of unrelated accounts. Profile provides a
  // recovery path when the server cannot confirm the relationship.
  if (!data && (loading || home || !error || !known)) return null;
  const pending = data?.status === "pending";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push("/my-coach")}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: layout.space.md,
        backgroundColor: pressed ? colors.cardPressed : colors.surface,
        marginHorizontal: home ? layout.space.lg : 0,
        marginBottom: layout.space.md,
        padding: layout.space.md,
        borderRadius: layout.radius.lg,
        borderColor: colors.border,
        borderWidth: 1,
        minHeight: 48,
      })}
    >
      <Ionicons name="people-outline" color={colors.text} size={22} />
      <View style={{ flex: 1 }}>
        <Text
          style={{
            color: colors.text,
            fontWeight: "600",
            fontSize: typography.size.body,
          }}
        >
          My Coach
        </Text>
        <Text
          style={{ color: colors.textMuted, fontSize: typography.size.sub }}
        >
          {error
            ? "Check connection"
            : pending
              ? "Review invitation"
              : "Training and sharing"}
        </Text>
      </View>
      <Ionicons name="chevron-forward" color={colors.textMuted} size={18} />
    </Pressable>
  );
}
