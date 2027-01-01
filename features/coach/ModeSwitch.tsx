import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useAuth } from "@/lib/authContext";
import { supabase } from "@/lib/supabase";
import { useAppTheme } from "@/lib/useAppTheme";

export function ModeSwitch({
  label,
  color,
  background,
  onPress,
  disabled = false,
}: {
  label: "Coach mode" | "Personal mode";
  color: string;
  background: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        maxWidth: "100%",
        justifyContent: "center",
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderRadius: 18,
          backgroundColor: background,
        }}
      >
        <Ionicons name="swap-horizontal" size={17} color={color} />
        <Text style={{ color, fontSize: 15, fontWeight: "600", flexShrink: 1 }}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

export function CoachSwitch() {
  const { colors } = useAppTheme();
  const id = useAuth().session?.user.id;
  const router = useRouter();
  const [allowed, set] = useState<string>();
  useEffect(() => {
    let active = true;
    set(undefined);
    if (id)
      void supabase
        .from("coach_workspaces")
        .select("owner_id")
        .eq("owner_id", id)
        .maybeSingle()
        .then(
          ({ data, error }) => {
            if (active && !error) set(data?.owner_id);
          },
          () => {
            if (active) set(undefined);
          },
        );
    return () => {
      active = false;
    };
  }, [id]);
  return id && allowed === id ? (
    <ModeSwitch
      label="Coach mode"
      color={colors.text}
      background={colors.cardPressed}
      onPress={() => router.push("/coach")}
    />
  ) : null;
}
