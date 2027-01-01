import React from "react";
import { Stack } from "expo-router";
import Coach from "@/features/coach/Coach";

export default function CoachRoute() {
  return (
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <Coach />
    </>
  );
}
