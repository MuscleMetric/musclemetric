import React from "react";
import {
  Alert,
  Pressable,
  View,
  useWindowDimensions,
  ScrollView,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useCoach } from "./store";
import {
  Client,
  Slot,
  Workspace,
  date,
  hour,
  midnight,
  occurrences,
  schedule,
  shift,
  uid,
} from "./model";
import {
  Button,
  Card,
  Field,
  Fill,
  Heading,
  PageTitle,
  Row,
  T,
  Tabs,
  usePalette,
  Values,
} from "./ui";

const duration = (s: Slot) => s.when + s.minutes * 60000;
const chronological = (a: Slot, b: Slot) => a.when - b.when;
const clientName = (w: Workspace, id: string) =>
  w.clients.find((c) => c.id === id)?.name;
const stateOf = (s: Slot) => (s.cancelled ? "Cancelled" : s.state);
type Tracked = Slot & { audit?: string[] };
function record(s: Tracked, message: string): Tracked {
  return {
    ...s,
    audit: [date(Date.now(), true) + " · " + message, ...(s.audit ?? [])],
  };
}
function numberIn(value: string, max: number, label: string) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > max)
    throw Error("Enter " + label + " between 1 and " + max + ".");
  return n;
}
function clientChoices(w: Workspace) {
  const choices = new Map<string, Client>();
  for (const client of w.clients) {
    if (client.status !== "Active") continue;
    let label = client.name;
    for (let suffix = 2; choices.has(label); suffix++) {
      label = client.name + " (" + suffix + ")";
    }
    choices.set(label, client);
  }
  return choices;
}
function clientField(choices: Map<string, Client>): Field {
  return {
    key: "client",
    label: "Client",
    choices: [...choices.keys()],
    value: choices.size > 1 ? "" : undefined,
  };
}
function reserve(w: Workspace, slot: Slot, client?: Client) {
  if (slot.state !== "Open" || slot.cancelled || slot.when <= Date.now())
    throw Error("Choose a future open slot.");
  if (client?.status !== "Active") throw Error("Choose an active client.");
  const booked: Slot = {
    ...slot,
    client: client.id,
    state: "Booked",
    series: uid(),
  };
  return schedule(w, record(booked, "Booked"), [slot.when], slot.id);
}
export function useBooking() {
  const { w, edit, save, open } = useCoach();
  return (
    selected?: Client,
    day = midnight(),
    selectDay?: (d: number) => void,
    openTime = false,
  ) => {
    const choices = clientChoices(w);
    const canBook = choices.size > 0;
    const selectedClient =
      selected && w.clients.find((c) => c.id === selected.id);
    if (selected && selectedClient?.status !== "Active") {
      Alert.alert(
        "Client unavailable",
        "Activate this client before booking a session.",
      );
      return;
    }
    let start = Math.max(
      new Date(day).setHours(10, 0, 0, 0),
      Math.ceil((Date.now() + 60000) / 1800000) * 1800000,
    );
    // Offer the first free hour, including after a block spanning several days.
    const activeSlots = w.slots.filter((s) => !s.cancelled).sort(chronological);
    for (const slot of activeSlots) {
      if (slot.when >= start + 3600000) break;
      start = Math.max(start, duration(slot));
    }
    const booked = "Book client",
      available = "Open slot",
      block = "Block time";
    // A reservation claims exactly one opening without changing later repeats.
    const openings = new Map<string, Slot>();
    if (selectedClient) {
      for (const slot of activeSlots) {
        if (slot.state !== "Open" || slot.when <= Date.now()) continue;
        const label = [
          date(slot.when, true),
          slot.service,
          slot.minutes + " min",
          slot.location,
        ]
          .filter(Boolean)
          .join(" · ");
        openings.set(label, slot);
      }
    }
    const isReservation = (v: Values) => v.type === "Use open slot";
    const isNewSession = (v: Values) => !isReservation(v) && v.type !== block;
    edit({
      title: selected ? "Book session" : "Add to calendar",
      hint: selectedClient
        ? selectedClient.name
        : canBook
          ? undefined
          : "Activate a client in Clients to book a session. You can still open slots or block time.",
      fields: [
        {
          key: "type",
          label: "Action",
          choices: selectedClient
            ? ["New time", "Use open slot"]
            : canBook
              ? [booked, available, block]
              : [available, block],
          value: !selectedClient && openTime ? available : undefined,
          show: () => !selectedClient || openings.size > 0,
        },
        ...(!selected && canBook
          ? [
              {
                ...clientField(choices),
                show: (v: Values) => v.type === booked,
              },
            ]
          : []),
        ...(openings.size
          ? [
              {
                key: "opening",
                label: "Available times",
                choices: [...openings.keys()],
                show: isReservation,
              },
            ]
          : []),
        {
          key: "when",
          label: "Starts",
          kind: "time",
          value: String(start),
          show: (v) => !isReservation(v),
        },
        {
          key: "end",
          label: "Blocked until",
          kind: "time",
          value: String(start + 3600000),
          show: (v) => v.type === block,
        },
        {
          key: "minutes",
          label: "Duration in minutes",
          kind: "number",
          value: "60",
          show: isNewSession,
        },
        {
          key: "service",
          label: "Service",
          value: "PT session",
          show: isNewSession,
        },
        {
          key: "location",
          label: "Location",
          optional: true,
          show: isNewSession,
        },
        {
          key: "frequency",
          label: "Repeat",
          choices: ["Once", "Weekly", "Fortnightly", "Monthly"],
          show: (v) => !isReservation(v),
        },
        {
          key: "count",
          label: "Total occurrences",
          kind: "number",
          value: "4",
          show: (v) => !isReservation(v) && v.frequency !== "Once",
        },
      ],
      submit: selected ? "Book session" : "Add to calendar",
      save: async (v) => {
        if (isReservation(v)) {
          const slot = openings.get(v.opening);
          if (!slot) throw Error("Choose an open slot.");
          await save(reserve(w, slot, selectedClient));
          open({ screen: "Booking", id: slot.id });
          return;
        }
        const when = +v.when;
        if (when <= Date.now()) throw Error("Choose a future start time.");
        const client =
          selectedClient ??
          (v.type === booked ? choices.get(v.client) : undefined);
        if (v.type === booked && client?.status !== "Active")
          throw Error("Choose an active client.");
        const blocked = v.type === block;
        const minutes = blocked
          ? Math.ceil((+v.end - when) / 60000)
          : numberIn(v.minutes, 1440, "a duration");
        if (minutes < 1) throw Error("The block must end after it starts.");
        const dates = occurrences(
          when,
          v.frequency,
          v.frequency === "Once"
            ? 1
            : numberIn(v.count, 52, "the number of occurrences"),
        );
        const slot: Slot = {
          id: uid(),
          series: uid(),
          when,
          minutes,
          client: client?.id ?? "",
          location: blocked ? "" : v.location,
          state: blocked ? "Blocked" : client ? "Booked" : "Open",
          service: blocked ? "Unavailable" : v.service,
        };
        const next = schedule(w, record(slot, slot.state), dates);
        await save(next);
        selectDay?.(midnight(when));
        open({
          screen: "Booking",
          id: next.slots.find((s) => s.series === slot.series)!.id,
        });
      },
    });
  };
}

export function SlotRow({ slot: s }: { slot: Slot }) {
  const { w, open } = useCoach();
  return (
    <Row
      icon={
        s.cancelled
          ? "close-circle-outline"
          : s.client
            ? "person-outline"
            : s.state === "Open"
              ? "add-circle-outline"
              : "lock-closed-outline"
      }
      title={
        clientName(w, s.client) ??
        (s.state === "Open" ? "Open · " + s.service : "Time blocked")
      }
      sub={
        date(s.when, true) +
        (midnight(s.when) !== midnight(duration(s))
          ? " – " + date(duration(s), true)
          : " – " + hour(duration(s)))
      }
      right={stateOf(s)}
      onPress={() => open({ screen: "Booking", id: s.id })}
    />
  );
}
function Week({ day, select }: { day: number; select: (t: number) => void }) {
  const p = usePalette(),
    { w } = useCoach();
  const { fontScale } = useWindowDimensions();
  const monday = shift(day, -((new Date(day).getDay() + 6) % 7));
  const cellWidth = Math.max(44, Math.ceil(fontScale * 34));
  const days = Array.from({ length: 7 }, (_, i) => shift(monday, i));
  const arrow = (dir: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={dir === 1 ? "Next week" : "Previous week"}
      style={({ pressed }) => ({
        minHeight: 44,
        minWidth: 44,
        justifyContent: "center",
        alignItems: "center",
        opacity: pressed ? 0.55 : 1,
      })}
      onPress={() => select(shift(day, dir * 7))}
    >
      <Ionicons
        name={dir === 1 ? "chevron-forward" : "chevron-back"}
        size={21}
        color={p.green}
      />
    </Pressable>
  );
  return (
    <>
      <View
        style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}
      >
        <View
          style={{
            minWidth: Math.min(220, 145 * fontScale),
            flexGrow: 1,
            flexShrink: 1,
          }}
        >
          <T strong size={19}>
            {new Date(day).toLocaleDateString("en-GB", {
              month: "long",
              year: "numeric",
            })}
          </T>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            marginLeft: "auto",
          }}
        >
          <Pressable
            accessibilityRole="button"
            style={{
              minHeight: 44,
              minWidth: 44,
              justifyContent: "center",
              paddingHorizontal: 6,
            }}
            onPress={() => select(midnight())}
          >
            <T size={15} strong color={p.green}>
              Today
            </T>
          </Pressable>
          {arrow(-1)}
          {arrow(1)}
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        key={monday + "-" + cellWidth}
        style={{ flexGrow: 0 }}
        contentOffset={{
          x: Math.max(0, days.indexOf(day) - 3) * cellWidth,
          y: 0,
        }}
        contentContainerStyle={{ flexGrow: 1 }}
      >
        {days.map((t) => {
          const active = t === day,
            d = new Date(t);
          const total = w.slots.filter(
            (s) => !s.cancelled && s.when < shift(t, 1) && duration(s) > t,
          ).length;
          return (
            <Pressable
              key={t}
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
                flex: 1,
                minWidth: cellWidth,
                gap: 4,
                alignItems: "center",
                paddingVertical: 8,
                borderRadius: 14,
                backgroundColor: active
                  ? p.green
                  : t === midnight() || pressed
                    ? p.soft
                    : "transparent",
              })}
            >
              <T size={13} color={active ? p.button : p.sub}>
                {d
                  .toLocaleDateString("en-GB", { weekday: "short" })
                  .slice(0, 2)}
              </T>
              <T size={18} strong color={active ? p.button : p.ink}>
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
          );
        })}
      </ScrollView>
    </>
  );
}

function AgendaEntry({ slot: s, day }: { slot: Slot; day: number }) {
  const { w, open } = useCoach(),
    p = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const stack = fontScale > 1.35 || width < 350;
  const start = s.when < day ? "Ongoing" : hour(s.when);
  const end =
    duration(s) > shift(day, 1) ? date(duration(s), true) : hour(duration(s));
  const title =
    clientName(w, s.client) ??
    (s.state === "Open" ? "Open slot" : "Time blocked");
  const status = stateOf(s);
  const detail = [s.state !== "Blocked" && s.service, s.location]
    .filter(Boolean)
    .join(" · ");
  const time = [date(s.when, true), "until", date(duration(s), true)].join(" ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[time, title, detail, status]
        .filter(Boolean)
        .join(", ")}
      onPress={() => open({ screen: "Booking", id: s.id })}
      style={({ pressed }) => ({
        flexDirection: stack ? "column" : "row",
        gap: stack ? 5 : 14,
        paddingVertical: 5,
        opacity: pressed ? 0.6 : 1,
        minHeight: 48,
      })}
    >
      {stack ? (
        <T size={15} strong color={p.green}>
          {start} – {end}
        </T>
      ) : (
        <View style={{ width: 74 * fontScale, gap: 4 }}>
          <T size={16} strong>
            {start}
          </T>
          <T size={14} muted>
            {end}
          </T>
        </View>
      )}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          ...(stack ? {} : { flex: 1 }),
        }}
      >
        <Fill>
          <T strong size={17}>
            {title}
          </T>
          {!!detail && (
            <T muted size={14}>
              {detail}
            </T>
          )}
          {(s.client || s.cancelled) && (
            <T size={14} strong color={s.cancelled ? p.sub : p.green}>
              {status}
            </T>
          )}
        </Fill>
        <Ionicons name="chevron-forward" size={16} color={p.sub} />
      </View>
    </Pressable>
  );
}

function Agenda({ slots, day }: { slots: Slot[]; day?: number }) {
  const p = usePalette();
  const [limit, setLimit] = React.useState(24);
  const groups = new Map<number, Slot[]>();
  for (const s of slots.slice(0, limit)) {
    const start = day ?? midnight(s.when);
    if (!groups.has(start)) groups.set(start, []);
    groups.get(start)!.push(s);
  }
  return (
    <>
      {Array.from(groups, ([start, entries]) => (
        <React.Fragment key={start}>
          <Heading title={date(start)} />
          <Card>
            {entries.map((s, i) => (
              <React.Fragment key={s.id}>
                {i > 0 && (
                  <View style={{ height: 1, backgroundColor: p.line }} />
                )}
                <AgendaEntry slot={s} day={start} />
              </React.Fragment>
            ))}
          </Card>
        </React.Fragment>
      ))}
      {slots.length > limit && (
        <Button
          secondary
          title="Show more dates"
          onPress={() => setLimit((n) => n + 24)}
        />
      )}
    </>
  );
}

export function Calendar() {
  const { w, open, page, remember } = useCoach(),
    book = useBooking();
  const hasActiveClient = w.clients.some((c) => c.status === "Active");
  const day = Number(page.query ?? midnight()),
    tab = page.section ?? "Day";
  const select = (t: number) => remember({ query: String(t), section: "Day" });
  const slots = w.slots
    .filter((s) =>
      tab === "Cancelled"
        ? s.cancelled
        : !s.cancelled &&
          (tab === "Day"
            ? s.when < shift(day, 1) && duration(s) > day
            : tab === "Open"
              ? s.state === "Open" && s.when > Date.now()
              : duration(s) > Date.now()),
    )
    .sort(chronological);
  return (
    <>
      <PageTitle title="Calendar">
        <Button
          icon="add"
          title="Add"
          onPress={() =>
            book(
              undefined,
              tab === "Day" ? day : midnight(),
              select,
              tab === "Open",
            )
          }
        />
      </PageTitle>
      <Tabs
        items={["Day", "Upcoming", "Open", "Cancelled"]}
        value={tab}
        select={(section) => remember({ section })}
      />
      {tab === "Day" && <Week day={day} select={select} />}
      {slots.length ? (
        <Agenda
          key={tab + day}
          slots={slots}
          day={tab === "Day" ? day : undefined}
        />
      ) : (
        <>
          {tab === "Day" && <Heading title={date(day)} />}
          <Card>
            <T strong>
              {tab === "Cancelled"
                ? "No cancellations"
                : tab === "Open"
                  ? "No open slots"
                  : tab === "Upcoming"
                    ? "Nothing coming up"
                    : "No sessions"}
            </T>
            {tab !== "Cancelled" && (
              <T muted>
                {tab === "Day" && day < midnight()
                  ? "Select another date to plan a session."
                  : hasActiveClient
                    ? "Use Add to book a session, open a slot or block time."
                    : "Activate a client to book their first session. You can open slots or block time now."}
              </T>
            )}
          </Card>
        </>
      )}
      {!hasActiveClient && (
        <Button
          title="View clients"
          secondary
          onPress={() => open({ screen: "Clients" })}
        />
      )}
    </>
  );
}

export function Booking() {
  const { w, page, open, edit, save, run, busy } = useCoach();
  const s: Tracked | undefined = w.slots.find((x) => x.id === page.id);
  if (!s) return <T muted>Booking unavailable.</T>;
  const series = w.slots
    .filter((x) => x.series === s.series && !x.cancelled)
    .sort(chronological);
  const now = Date.now();
  const editable = !s.cancelled && s.when > now;
  const ongoingBlock =
    !s.cancelled &&
    s.state === "Blocked" &&
    s.when <= now &&
    duration(s) - now >= 60000;
  const endBlock = () =>
    Alert.alert(
      "End this block now?",
      "The remaining time will be available for bookings. Later blocks stay unchanged.",
      [
        { text: "Keep block", style: "cancel" },
        {
          text: "End block",
          onPress: () => {
            const minutes = Math.max(
              1,
              Math.ceil((Date.now() - s.when) / 60000),
            );
            if (minutes >= s.minutes) return;
            run(
              save({
                ...w,
                slots: w.slots.map((slot) =>
                  slot === s
                    ? record({ ...slot, minutes }, "Ended early")
                    : slot,
                ),
              }),
            );
          },
        },
      ],
    );
  const later = series.filter((x) => x.when >= s.when && x.client === s.client);
  const c = w.clients.find((x) => x.id === s.client);
  const choices = clientChoices(w);
  function cancel(all: boolean) {
    const targets = all ? later : [s!];
    Alert.alert(
      all ? "End this series?" : "Cancel this time?",
      targets.length === 1
        ? "This time will be free for another booking."
        : "This will cancel " +
            targets.length +
            " entries, including this one.",
      [
        { text: "Keep", style: "cancel" },
        {
          text: "Confirm cancellation",
          style: "destructive",
          onPress: () =>
            run(
              save({
                ...w,
                slots: w.slots.map((x) =>
                  targets.includes(x)
                    ? record({ ...x, cancelled: true }, "Cancelled")
                    : x,
                ),
              }),
            ),
        },
      ],
    );
  }
  function reserveSlot(slot: Slot) {
    edit({
      title: "Book this slot",
      hint: date(slot.when, true) + " · " + slot.service,
      fields: [clientField(choices)],
      submit: "Confirm session",
      save: async (v) => {
        await save(reserve(w, slot, choices.get(v.client)));
      },
    });
  }
  function reschedule(slot: Slot) {
    edit({
      title: "Reschedule",
      hint:
        series.length > 1 ? "Only this occurrence will change." : slot.service,
      fields: [
        {
          key: "when",
          kind: "time",
          label: "New start",
          value: String(slot.when),
        },
        {
          key: "location",
          label: "Location",
          value: slot.location,
          optional: true,
          show: () => slot.state !== "Blocked",
        },
      ],
      save: async (v) => {
        if (+v.when <= Date.now()) throw Error("Choose a future start time.");
        const moved = record(
          { ...slot, location: v.location },
          "Moved from " + date(slot.when, true) + " to " + date(+v.when, true),
        );
        await save(schedule(w, moved, [+v.when], slot.id));
      },
    });
  }
  return (
    <>
      <T size={27} strong>
        {s.service}
      </T>
      <T muted strong size={15}>
        {stateOf(s)} · {s.minutes} min
        {series.length > 1 ? " · " + series.length + " in series" : ""}
      </T>
      <Card>
        {c && (
          <Row
            avatar
            title={c.name}
            sub={c.status}
            onPress={() =>
              open({ screen: "Client", client: c.id, id: "Bookings" })
            }
          />
        )}
        <Row
          icon="calendar-outline"
          title={date(s.when, true)}
          sub={
            "Until " +
            (midnight(duration(s)) !== midnight(s.when)
              ? date(duration(s), true)
              : hour(duration(s))) +
            (s.location ? " · " + s.location : "")
          }
        />
        {editable && (!s.client || c?.status === "Active") && (
          <Button
            secondary
            title={series.length > 1 ? "Change this occurrence" : "Reschedule"}
            disabled={busy}
            onPress={() => reschedule(s)}
          />
        )}
      </Card>
      {s.state === "Open" &&
        editable &&
        (choices.size ? (
          <Button
            disabled={busy}
            title="Book this slot"
            onPress={() => reserveSlot(s)}
          />
        ) : (
          <Card>
            <T muted>Activate a client before booking this slot.</T>
            <Button
              title="View clients"
              onPress={() => open({ screen: "Clients" })}
            />
          </Card>
        ))}
      {ongoingBlock && (
        <Button
          title="End block now"
          secondary
          disabled={busy}
          onPress={endBlock}
        />
      )}
      {!!s.audit?.length && (
        <Card>
          <T strong>Activity</T>
          {s.audit.map((a, i) => (
            <T muted key={i} size={13}>
              {a}
            </T>
          ))}
        </Card>
      )}
      {editable && (
        <>
          <Button
            disabled={busy}
            secondary
            title={
              series.length > 1
                ? "Cancel this occurrence"
                : s.client
                  ? "Cancel session"
                  : s.state === "Open"
                    ? "Close slot"
                    : "Unblock time"
            }
            onPress={() => cancel(false)}
          />
          {later.length > 1 && (
            <Button
              disabled={busy}
              secondary
              title={"End series from here (" + later.length + ")"}
              onPress={() => cancel(true)}
            />
          )}
        </>
      )}
      {series.length > 1 && (
        <Card>
          <T strong>Series</T>
          {series
            .filter((x) => x.id !== s.id)
            .map((x) => (
              <SlotRow key={x.id} slot={x} />
            ))}
        </Card>
      )}
    </>
  );
}
