import React from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Slot, hour, midnight } from "./model";
import { T, Fill, Line, usePalette } from "./ui";
import { useCoach } from "./store";

export function DayPlan({ slots, now }: { slots: Slot[]; now: number }) {
  const { w, open } = useCoach(),
    p = usePalette(),
    large = useWindowDimensions().fontScale > 1.3;
  const t = new Date(now),
    minutes = t.getHours() * 60 + t.getMinutes();
  const at = (s: Slot) =>
    new Date(s.when).getHours() * 60 + new Date(s.when).getMinutes();
  const first = Math.min(360, ...slots.map(at)),
    end = Math.max(1320, ...slots.map((s) => at(s) + s.minutes));
  const start = Math.floor(first / 120) * 120,
    span = Math.ceil(end / 120) * 120 - start;
  const percent = (n: number): `${number}%` => `${(100 * (n - start)) / span}%`;
  const next = slots.find((s) => s.when + s.minutes * 60000 > now);
  const client = w.clients.find((c) => c.id === next?.client);
  const headline = next
    ? next.when <= now
      ? "In session"
      : "Next session"
    : slots.length
      ? "Finished for today"
      : "No sessions today";
  const label = next && client ? client.name : headline;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        headline,
        client?.name,
        next && hour(next.when),
        next?.service,
        "Open " + (next ? "booking" : "calendar"),
      ]
        .filter(Boolean)
        .join(", ")}
      onPress={() =>
        open(next ? { screen: "Booking", id: next.id } : { screen: "Calendar" })
      }
      style={({ pressed }) => ({
        backgroundColor: p.pitch,
        padding: 18,
        borderRadius: 18,
        gap: 12,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Line>
        <Fill>
          <T color="#C1EBD6" size={14} strong>
            {next ? headline : "Today’s schedule"}
          </T>
        </Fill>
        <Ionicons name="arrow-forward" color="white" size={20} />
      </Line>
      <View style={{ gap: 5 }}>
        <View
          style={{
            flexDirection: large ? "column" : "row",
            alignItems: large ? "flex-start" : "baseline",
            gap: 8,
          }}
        >
          {next && (
            <T color="#9AF5BC" strong size={24}>
              {hour(next.when)}
            </T>
          )}
          <View style={{ flexShrink: 1 }}>
            <T size={23} color="white" strong>
              {label}
            </T>
          </View>
        </View>
        <T color="#D9F5E7" size={14}>
          {next
            ? [next.service, next.minutes + " min", next.location]
                .filter(Boolean)
                .join(" · ")
            : "Open calendar to plan a session"}
        </T>
      </View>
      {!large && slots.length > 0 && (
        <View
          accessible={false}
          accessibilityElementsHidden
          style={{ gap: 8, paddingTop: 5 }}
        >
          <View style={{ height: 22, justifyContent: "center" }}>
            <View style={{ height: 2, backgroundColor: "#FFFFFF4A" }} />
            {Array.from({ length: Math.floor(span / 60) + 1 }, (_, i) => (
              <View
                key={i}
                style={{
                  position: "absolute",
                  left: percent(start + i * 60),
                  height: i % 2 ? 6 : 10,
                  width: 1,
                  backgroundColor: "#FFFFFF65",
                }}
              />
            ))}
            {slots.map((s) => (
              <View
                key={s.id}
                style={{
                  position: "absolute",
                  left: percent(at(s)),
                  width: `${(100 * s.minutes) / span}%`,
                  height: 16,
                  borderRadius: 4,
                  backgroundColor:
                    s === next ? "#9AF5BC" : s.when < now ? "#81AA97" : "white",
                }}
              />
            ))}
            {minutes >= start && minutes < start + span && (
              <View
                style={{
                  position: "absolute",
                  left: percent(minutes),
                  width: 2,
                  height: 24,
                  backgroundColor: "#FDD5A8",
                }}
              />
            )}
          </View>
          <View
            style={{ flexDirection: "row", justifyContent: "space-between" }}
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <T size={12} key={i} color="#C1EBD6">
                {hour(
                  new Date(midnight(now)).setMinutes(start + (span * i) / 4),
                )}
              </T>
            ))}
          </View>
        </View>
      )}
    </Pressable>
  );
}
