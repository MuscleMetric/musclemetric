import React from "react";
import {
  PanResponder,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { date, midnight, shift, type Slot } from "./model";
import { T, usePalette } from "./ui";

export const weekStart = (day: number) =>
  shift(day, -((new Date(day).getDay() + 6) % 7));

export function monthStep(day: number, direction: number) {
  // Changing month on 29–31 January should land in February, never March.
  const d = new Date(day);
  const target = d.getMonth() + direction;
  const end = new Date(d.getFullYear(), target + 1, 0).getDate();
  return d.setMonth(target, Math.min(d.getDate(), end));
}

function weekLabel(start: number) {
  const end = new Date(shift(start, 6));
  const first = new Date(start);
  const crossYear = first.getFullYear() !== end.getFullYear();
  return [
    first.toLocaleDateString("en-GB", {
      day: "numeric",
      month: first.getMonth() !== end.getMonth() ? "short" : undefined,
      year: crossYear ? "numeric" : undefined,
    }),
    end.toLocaleDateString("en-GB", {
      day: "numeric",
      month: crossYear ? "short" : "long",
      year: "numeric",
    }),
  ].join(" – ");
}

type Props = {
  day: number;
  slots: Slot[];
  month: boolean;
  select: (day: number) => void;
  moveTo: (day: number) => void;
};

export function CalendarDates({ day, slots, month, select, moveTo }: Props) {
  const p = usePalette();
  const { fontScale, width } = useWindowDimensions();
  const selected = new Date(day);
  const first = new Date(selected.getFullYear(), selected.getMonth(), 1);
  const start = weekStart(month ? +first : day);
  const end = month ? monthStep(+first, 1) : shift(start, 7);
  const days: number[] = [];
  for (let t = start; t < end || days.length % 7; t = shift(t, 1)) days.push(t);
  const gridEnd = shift(days[days.length - 1], 1);
  // Clip long blocks to the visible period before walking local calendar days.
  const entries = React.useMemo(() => {
    const counts = new Map<number, number>();
    for (const slot of slots) {
      const until = Math.min(gridEnd, slot.when + slot.minutes * 60000);
      if (slot.cancelled || slot.when >= gridEnd || until <= start) continue;
      for (
        let t = Math.max(start, midnight(slot.when));
        t < until;
        t = shift(t, 1)
      ) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return counts;
  }, [slots, gridEnd, start]);
  const cellWidth = Math.max(44, Math.ceil(fontScale * 35));
  const scrollable = cellWidth * 7 > Math.min(width, 700) - 36;
  const move = (direction: number) =>
    moveTo(month ? monthStep(day, direction) : shift(day, direction * 7));
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) =>
      !scrollable &&
      Math.abs(gesture.dx) > 14 &&
      Math.abs(gesture.dx) > 2 * Math.abs(gesture.dy),
    onPanResponderRelease: (_, gesture) => {
      if (Math.abs(gesture.dx) > 42) move(gesture.dx < 0 ? 1 : -1);
    },
  });
  const arrow = (dir: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${dir > 0 ? "Next" : "Previous"} ${month ? "month" : "week"}`}
      style={({ pressed }) => ({
        minHeight: 44,
        minWidth: 44,
        justifyContent: "center",
        alignItems: "center",
        opacity: pressed ? 0.55 : 1,
      })}
      onPress={() => move(dir)}
    >
      <Ionicons
        name={dir === 1 ? "chevron-forward" : "chevron-back"}
        size={21}
        color={p.green}
      />
    </Pressable>
  );
  const grid = (
    <View style={{ flexGrow: 1 }} {...swipe.panHandlers}>
      {Array.from({ length: days.length / 7 }, (_, week) => (
        <View key={week} style={{ flexDirection: "row" }}>
          {days.slice(7 * week, 7 * week + 7).map((t) => {
            const active = t === day,
              d = new Date(t),
              today = t === midnight();
            const total = entries.get(t) ?? 0;
            return (
              <View key={t} style={{ flex: 1, minWidth: cellWidth }}>
                {month && !week && (
                  <View style={{ alignItems: "center", paddingVertical: 4 }}>
                    <T size={13} muted>
                      {d
                        .toLocaleDateString("en-GB", { weekday: "short" })
                        .slice(0, 2)}
                    </T>
                  </View>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={date(t)}
                  accessibilityValue={{
                    text: total
                      ? total === 1
                        ? "1 entry"
                        : total + " entries"
                      : "No entries",
                  }}
                  accessibilityState={{ selected: active }}
                  onPress={() => select(t)}
                  style={({ pressed }) => ({
                    minHeight: 44,
                    gap: 3,
                    justifyContent: "center",
                    alignItems: "center",
                    paddingVertical: month ? 6 : 8,
                    borderRadius: 13,
                    backgroundColor: active
                      ? p.green
                      : today || pressed
                        ? p.soft
                        : "transparent",
                  })}
                >
                  {!month && (
                    <T size={13} color={active ? p.button : p.sub}>
                      {d
                        .toLocaleDateString("en-GB", { weekday: "short" })
                        .slice(0, 2)}
                    </T>
                  )}
                  <T
                    size={month ? 16 : 18}
                    strong
                    color={
                      active
                        ? p.button
                        : month && d.getMonth() !== selected.getMonth()
                          ? p.sub
                          : today
                            ? p.green
                            : p.ink
                    }
                  >
                    {d.getDate()}
                  </T>
                  <View
                    style={{
                      height: 5,
                      width: 5,
                      borderRadius: 3,
                      backgroundColor: total
                        ? active
                          ? p.button
                          : p.green
                        : "transparent",
                    }}
                  />
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
  return (
    <View style={{ gap: 4 }}>
      <View
        style={{ flexDirection: "row", alignItems: "center", marginRight: -8 }}
      >
        <View style={{ flex: 1 }}>
          <T size={16} muted>
            {month
              ? selected.toLocaleDateString("en-GB", {
                  month: "long",
                  year: "numeric",
                })
              : weekLabel(start)}
          </T>
        </View>
        {arrow(-1)}
        {arrow(1)}
      </View>
      {scrollable ? (
        <ScrollView
          horizontal
          key={start + "-" + cellWidth}
          style={{ flexGrow: 0 }}
          contentOffset={{
            x: Math.max(0, (days.indexOf(day) % 7) - 3) * cellWidth,
            y: 0,
          }}
        >
          {grid}
        </ScrollView>
      ) : (
        grid
      )}
    </View>
  );
}
