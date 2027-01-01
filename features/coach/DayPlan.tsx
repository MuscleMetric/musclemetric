import React from "react";
import { Pressable, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Slot, hour, midnight, shift } from "./model";
import { T, Line } from "./ui";
import { useCoach } from "./store";
import { pendingBooking } from "./allowance";

export function DayPlan({
  slots,
  now,
  tomorrow,
}: {
  slots: Slot[];
  now: number;
  tomorrow?: Slot;
}) {
  const { w, open, liveSlotId } = useCoach();
  const pending = slots.filter(pendingBooking);
  const next =
    pending.find((s) => s.id === liveSlotId) ??
    pending.find((s) => s.when + s.minutes * 60000 > now);
  // An elapsed appointment still needs an explicit outcome.
  const review = !next ? pending[0] : undefined;
  const finished = slots.length > 0 && !pending.length;
  const resume = !!next && next.id === liveSlotId;
  const client = w.clients.find((c) => c.id === next?.client);
  const plan = client?.sessions.find(
    (s) => !s.completed && midnight(s.when) === midnight(now),
  );
  const heading = next
    ? [
        resume ? "IN PROGRESS" : next.when <= now ? "SCHEDULED NOW" : "UP NEXT",
        hour(next.when) + " – " + hour(next.when + next.minutes * 60000),
      ].join("  ·  ")
    : finished
      ? "DAY COMPLETE"
      : "TODAY’S SCHEDULE";
  const title =
    client?.name ??
    (review
      ? "Attendance to confirm"
      : finished
        ? "Well done for today"
        : "No sessions today");
  const first = tomorrow && w.clients.find((c) => c.id === tomorrow.client);
  const detail = next
    ? [plan?.plan.title ?? next.service, next.minutes + " min", next.location]
        .filter(Boolean)
        .join(" · ")
    : review
      ? pending.length +
        (pending.length === 1
          ? " booking needs an outcome"
          : " bookings need outcomes")
      : tomorrow && first
        ? "Tomorrow · " + hour(tomorrow.when) + " · " + first.name
        : "No bookings tomorrow yet";
  const action = resume
    ? "Resume session"
    : next
      ? "Prepare session"
      : review
        ? "Review booking"
        : tomorrow
          ? "Prepare tomorrow"
          : "Plan tomorrow";
  const destination = next ?? review ?? tomorrow;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[heading, title, detail, action]
        .filter(Boolean)
        .join(", ")}
      onPress={() =>
        open(
          resume
            ? { screen: "Live", id: next.id, client: next.client }
            : destination
              ? { screen: "Booking", id: destination.id }
              : { screen: "Calendar", query: String(shift(midnight(now), 1)) },
        )
      }
      style={({ pressed }) => ({
        backgroundColor: "#00432F",
        borderRadius: 22,
        overflow: "hidden",
        padding: 18,
        gap: 17,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          width: 260,
          height: 440,
          top: -122,
          right: -153,
          transform: [{ rotate: "24deg" }],
        }}
      >
        {Array.from({ length: 10 }, (_, i) => (
          <View
            key={i}
            style={{
              position: "absolute",
              top: i * 4,
              left: i * 7,
              width: 260,
              height: 440,
              borderRadius: 130,
              borderWidth: i % 3 ? 1 : 2,
              borderColor: "#267355",
            }}
          />
        ))}
      </View>
      <Line>
        <Ionicons
          name={finished ? "checkmark-circle-outline" : "time-outline"}
          size={17}
          color="#C3FF94"
        />
        <T color="#C3FF94" size={13} strong>
          {heading}
        </T>
      </Line>
      <View style={{ gap: 2 }}>
        <T strong size={28} color="#F9FFF7">
          {title}
        </T>
        <T size={15} color="#D0EADC">
          {detail}
        </T>
      </View>
      <View
        style={{
          backgroundColor: "#C2FB9D",
          minHeight: 46,
          borderRadius: 13,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Line>
          <T color="#0E3922" size={16} strong>
            {action}
          </T>
          <Ionicons color="#0E3922" name="chevron-forward" size={17} />
        </Line>
      </View>
    </Pressable>
  );
}
