import React from "react";
import {
  ActionSheetIOS,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { feedback } from "./feedback";
import { type Client, type Slot, date, hour, midnight } from "./model";
import { useCoach } from "./store";
import { Fill, Initials, Line, Row, T, usePalette } from "./ui";

export function nextBookingLabel(slot: Slot, now: number) {
  return midnight(slot.when) === midnight(now)
    ? "Today at " + hour(slot.when)
    : date(slot.when, true);
}

export function pendingAssignments(client: Client) {
  return client.sessions
    .filter((s) => !s.completed)
    .sort((a, b) => a.when - b.when);
}

// Keep the current section visible when coming back from an assignment or intake.
export function ClientSections({
  items,
  value,
  select,
}: {
  items: string[];
  value: string;
  select: (next: string) => void;
}) {
  const p = usePalette();
  const rail = React.useRef<ScrollView>(null);
  const [cellWidth, setCellWidth] = React.useState<number>();
  const { fontScale } = useWindowDimensions();
  const menu = items.includes("Attention")
    ? "Filter clients"
    : "Client sections";
  function viewAll() {
    if (Platform.OS !== "ios") {
      select(items[(items.indexOf(value) + 1) % items.length]);
      return;
    }
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: menu,
        options: [
          ...items.map((i) => (i === "Attention" ? "To review" : i)),
          "Cancel",
        ],
        cancelButtonIndex: items.length,
      },
      (index) => {
        if (items[index]) select(items[index]);
      },
    );
  }
  const offsets = React.useRef(new Map<string, { x: number; width: number }>());
  const viewport = React.useRef({ left: 0, width: 0 });
  const reveal = React.useCallback(() => {
    const item = offsets.current.get(value);
    const { left, width } = viewport.current;
    if (!item || !width) return;
    if (item.x >= left && item.x + item.width <= left + width) return;
    rail.current?.scrollTo({
      x: Math.max(0, item.x - (width - item.width) / 2),
      animated: false,
    });
  }, [value]);
  React.useEffect(reveal, [reveal]);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <ScrollView
        ref={rail}
        onLayout={(event) => {
          viewport.current.width = event.nativeEvent.layout.width;
          setCellWidth(Math.max(0, (viewport.current.width - 10) / 3));
          reveal();
        }}
        onScroll={(event) => {
          viewport.current.left = event.nativeEvent.contentOffset.x;
        }}
        scrollEventThrottle={32}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1, backgroundColor: p.line, borderRadius: 13 }}
        snapToInterval={
          cellWidth && cellWidth >= 92 * fontScale ? cellWidth + 2 : undefined
        }
        contentContainerStyle={{ padding: 3, gap: 2 }}
        keyboardShouldPersistTaps="handled"
      >
        {items.map((item) => {
          const selected = item === value;
          const label = item === "Attention" ? "To review" : item;
          return (
            <Pressable
              key={item}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onLayout={(event) => {
                offsets.current.set(item, event.nativeEvent.layout);
                if (selected) reveal();
              }}
              onPress={() => {
                feedback("selection");
                select(item);
              }}
              style={({ pressed }) => ({
                minHeight: 44,
                minWidth: 76,
                width:
                  cellWidth && cellWidth >= 92 * fontScale
                    ? cellWidth
                    : undefined,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: selected ? p.panel : undefined,
                borderRadius: 10,
                paddingHorizontal: 6,
                paddingVertical: 4,
                opacity: pressed ? 0.65 : 1,
              })}
            >
              <T strong={selected} size={14}>
                {label}
              </T>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={menu}
        onPress={viewAll}
        style={{
          width: 44,
          minHeight: 44,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons
          name={
            Platform.OS !== "ios"
              ? "chevron-forward"
              : items.includes("Attention")
                ? "options-outline"
                : "ellipsis-horizontal-circle-outline"
          }
          size={24}
          color={p.green}
        />
      </Pressable>
    </View>
  );
}

export function ProfileHeader({
  client,
  appointments,
  upcoming,
  select,
}: {
  client: Client;
  appointments: Slot[];
  upcoming: number;
  select: (section: string) => void;
}) {
  const p = usePalette();
  const [expanded, setExpanded] = React.useState(true);
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 310;
  const counts = [
    { name: "Upcoming", value: upcoming, to: "Bookings" },
    {
      name: "Assigned",
      value: client.sessions.filter((s) => !s.completed).length,
      to: "Training",
    },
    {
      name: "Attended",
      value:
        appointments.filter((s) => s.attendedAt != null).length +
        client.sessions.filter((s) => s.completed && s.live && !s.live.slotId)
          .length,
      to: "Bookings",
    },
  ];
  const eligible = ["Active", "Paused"].includes(client.status);
  const header = (
    <Line>
      <Initials name={client.name} size={expanded ? 54 : 36} />
      <Fill>
        <T strong size={expanded ? 26 : 18}>
          {client.name}
        </T>
        {expanded && (
          <T size={14} muted>
            {client.id === "self" ? "Your account · " : ""}
            {client.mode} · {client.status}
          </T>
        )}
      </Fill>
      {eligible && (
        <Ionicons
          name={expanded ? "chevron-up" : "chevron-down"}
          size={18}
          color={p.sub}
        />
      )}
    </Line>
  );
  if (!eligible) return header;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityHint={
          expanded ? "Collapse client summary" : "Show client summary"
        }
        onPress={() => setExpanded(!expanded)}
        style={{ minHeight: 44, justifyContent: "center" }}
      >
        {header}
      </Pressable>
      {expanded && (
        <View
          style={{
            backgroundColor: p.panel,
            borderRadius: 12,
            paddingVertical: 9,
            flexDirection: stacked ? "column" : "row",
          }}
        >
          {counts.map(({ name, value, to }, i) => (
            <Pressable
              key={name}
              accessible
              accessibilityLabel={value + " " + name.toLowerCase()}
              accessibilityRole="button"
              onPress={() => select(to)}
              style={({ pressed }) => ({
                minHeight: 44,
                flex: stacked ? undefined : 1,
                alignItems: "center",
                justifyContent: stacked ? "space-between" : "center",
                flexDirection: stacked ? "row" : "column",
                paddingHorizontal: stacked ? 16 : 3,
                borderLeftWidth: i && !stacked ? StyleSheet.hairlineWidth : 0,
                borderColor: p.line,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <T strong size={20}>
                {value}
              </T>
              <T size={13} muted>
                {name}
              </T>
            </Pressable>
          ))}
        </View>
      )}
    </>
  );
}

export function NextBooking({ slot, now }: { slot: Slot; now: number }) {
  const { open } = useCoach();
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => open({ screen: "Booking", id: slot.id })}
      style={({ pressed }) => ({
        backgroundColor: p.soft,
        borderRadius: 11,
        padding: 13,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Line>
        <Ionicons name="calendar-outline" color={p.green} size={22} />
        <Fill>
          <T strong color={p.green}>
            {nextBookingLabel(slot, now)}
          </T>
          <T size={14} color={p.green}>
            {slot.service} · {slot.minutes} min
          </T>
        </Fill>
        <Ionicons name="chevron-forward" color={p.green} size={17} />
      </Line>
    </Pressable>
  );
}

export function OverviewLinks({
  client,
  select,
}: {
  client: Client;
  select: (section: string) => void;
}) {
  const p = usePalette();
  const { open } = useCoach();
  const next = pendingAssignments(client)[0];
  const checkCount = client.checks.filter((k) => k.answers && !k.reply).length;
  return (
    <View style={{ paddingHorizontal: 2, gap: 6 }}>
      <Row
        icon="barbell-outline"
        title={next?.programme || next?.plan.title || "View training"}
        sub={
          next
            ? [next.programme ? next.plan.title : "", date(next.when)]
                .filter(Boolean)
                .join(" · ")
            : "Workouts and results"
        }
        onPress={() =>
          next
            ? open({ screen: "Workout", client: client.id, id: next.id })
            : select("Training")
        }
      />
      <View
        style={{ height: StyleSheet.hairlineWidth, backgroundColor: p.line }}
      />
      <Row
        icon="clipboard-outline"
        title="Coaching check-ins"
        sub={
          checkCount
            ? checkCount + " to review"
            : "Questionnaires and responses"
        }
        onPress={() => select("Check-ins")}
      />
      <View
        style={{ height: StyleSheet.hairlineWidth, backgroundColor: p.line }}
      />
      <Row
        icon="document-text-outline"
        title={client.notes.length ? "Latest private note" : "Private notes"}
        sub={
          (
            client.notes[0]?.split("\n").slice(1).join(" ") || client.notes[0]
          )?.slice(0, 90) || "Open coaching notes"
        }
        onPress={() => select("Notes")}
      />
    </View>
  );
}
