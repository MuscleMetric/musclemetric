import { Attendance } from "./Attendance";
import { balance } from "./allowance";
import React from "react";
import {
  Alert,
  Pressable,
  View,
  useWindowDimensions,
  StyleSheet,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useCoach } from "./store";
import { CalendarDates, weekStart } from "./CalendarDates";
import { BookingActivity, SessionPrep } from "./SessionPrep";
import {
  Client,
  Slot,
  Workspace,
  date,
  hour,
  midnight,
  occurrences,
  previewSchedule,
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
  Initials,
  Line,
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
const stateOf = (s: Slot) =>
  s.cancelled
    ? "Cancelled"
    : s.attendedAt != null
      ? "Attended"
      : s.noShowAt
        ? "No-show"
        : s.state;
function record(s: Slot, message: string): Slot {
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
function beyondBalance(
  w: Workspace,
  clientFor: (v: Values) => Client | undefined,
  bookingCount: (v: Values) => number = () => 1,
): Field {
  return {
    key: "overLimit",
    resetOn: [
      "type",
      "client",
      "frequency",
      "count",
      "when",
      "minutes",
      "conflicts",
      "opening",
    ],
    label: "More bookings than available sessions",
    choices: ["Book anyway"],
    value: "",
    show: (v) => {
      const c = clientFor(v);
      if (!c) return false;
      const { tracked, available } = balance(w, c);
      return tracked && bookingCount(v) > available;
    },
  };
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
    const preview = (v: Values) => {
      if (isReservation(v) || v.frequency === "Once") return [];
      const count = +v.count;
      const minutes =
        v.type === block ? Math.ceil((+v.end - +v.when) / 60000) : +v.minutes;
      if (
        !Number.isInteger(count) ||
        count < 1 ||
        count > 52 ||
        !Number.isInteger(minutes) ||
        minutes < 1 ||
        !Number.isFinite(+v.when)
      )
        return [];
      return previewSchedule(
        activeSlots,
        occurrences(+v.when, v.frequency, count),
        minutes,
      );
    };
    const skip = "Skip clashes";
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
        {
          key: "conflicts",
          label:
            "Some dates are unavailable. Change the time or skip those dates.",
          choices: [skip],
          value: "",
          resetOn: ["type", "frequency", "count", "when", "minutes", "end"],
          show: (v) => preview(v).some((t) => t.when !== t.available),
        },
        beyondBalance(
          w,
          (v) =>
            selectedClient ??
            (v.type === booked ? choices.get(v.client) : undefined),
          (v) =>
            isReservation(v) || v.frequency === "Once"
              ? 1
              : preview(v).filter((t) => t.when === t.available).length,
        ),
      ],
      preview: (v) => {
        const items = preview(v);
        if (!items.length) return null;
        const free = items.filter((t) => t.when === t.available).length;
        return (
          <Card>
            <T strong>
              {free} of {items.length} available
            </T>
            {items.map(({ when, available }) => (
              <Row
                key={when}
                title={date(when, true)}
                sub={
                  when === available
                    ? undefined
                    : "Next free time · " + date(available, true)
                }
                warn={when !== available}
                right={
                  when === available
                    ? "Available"
                    : v.conflicts === skip
                      ? "Skipped"
                      : "Clash"
                }
              />
            ))}
          </Card>
        );
      },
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
        const chosen =
          v.conflicts === skip
            ? previewSchedule(activeSlots, dates, minutes)
                .filter((t) => t.when === t.available)
                .map((t) => t.when)
            : dates;
        if (!chosen.length)
          throw Error("All dates clash. Choose a different start time.");
        const next = schedule(w, record(slot, slot.state), chosen);
        await save(next);
        selectDay?.(midnight(chosen[0]));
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
      avatar={!!s.client && !s.cancelled}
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
function AgendaEntry({ slot: s, day }: { slot: Slot; day: number }) {
  const { w, open, liveSlotId } = useCoach(),
    p = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const stack =
    width / fontScale < 345 || duration(s) > shift(day, 1) || s.when < day;
  const start = s.when < day ? "Ongoing" : hour(s.when);
  const end =
    duration(s) > shift(day, 1) ? date(duration(s), true) : hour(duration(s));
  const title =
    clientName(w, s.client) ??
    (s.state === "Open" ? "Open slot" : "Time blocked");
  const status = s.id === liveSlotId ? "In progress" : stateOf(s);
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
        alignItems: stack ? "stretch" : "center",
        gap: stack ? 6 : 10,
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
        <View style={{ width: 50 * fontScale, gap: 2 }}>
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
          gap: 10,
          ...(stack ? {} : { flex: 1 }),
        }}
      >
        {s.client ? (
          <Initials name={title} size={35} />
        ) : (
          <Ionicons
            name={
              s.state === "Open" ? "add-circle-outline" : "lock-closed-outline"
            }
            size={24}
            color={p.green}
          />
        )}
        <Fill>
          <T strong size={17}>
            {title}
          </T>
          {!!detail && (
            <T muted size={14}>
              {detail}
            </T>
          )}
          {(s.attendedAt != null ||
            s.noShowAt ||
            s.cancelled ||
            s.id === liveSlotId) && (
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

function Agenda({
  slots,
  day,
  startDay,
}: {
  slots: Slot[];
  day?: number;
  startDay?: number;
}) {
  const p = usePalette();
  const [limit, setLimit] = React.useState(24);
  const groups = new Map<number, Slot[]>();
  for (const s of slots.slice(0, limit)) {
    const start = day ?? Math.max(startDay ?? -Infinity, midnight(s.when));
    if (!groups.has(start)) groups.set(start, []);
    groups.get(start)!.push(s);
  }
  return (
    <>
      {Array.from(groups, ([start, entries]) => (
        <React.Fragment key={start}>
          {day === undefined && <Heading title={date(start)} />}
          <Card>
            {entries.map((s, i) => (
              <React.Fragment key={s.id}>
                {i > 0 && (
                  <View
                    style={{
                      height: StyleSheet.hairlineWidth,
                      backgroundColor: p.line,
                    }}
                  />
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

function useCalendarSelection() {
  const { page, remember } = useCoach();
  const day = Number(page.query ?? midnight());
  const section = page.section ?? "Day";
  const agenda = ["Upcoming", "Open", "Cancelled"].includes(section);
  return { day, section, agenda, remember };
}

export function AddBooking() {
  const { day, section, agenda, remember } = useCalendarSelection();
  const book = useBooking();
  return (
    <Button
      secondary
      icon="add"
      title="Add"
      onPress={() =>
        book(
          undefined,
          agenda ? midnight() : day,
          (t) => remember({ query: String(t), section: "Day" }),
          section === "Open",
        )
      }
    />
  );
}

export function Calendar() {
  const { w, open } = useCoach();
  const { day, section, agenda, remember } = useCalendarSelection();
  const hasActiveClient = w.clients.some((c) => c.status === "Active");
  const tab = agenda ? "Agenda" : section;
  const week = tab === "Week";
  const from = week ? weekStart(day) : day;
  const until = shift(from, week ? 7 : 1);
  const select = (t: number) =>
    remember({ query: String(t), section: week ? "Day" : tab });
  const now = Date.now();
  const slots = w.slots
    .filter((s) => {
      if (section === "Cancelled") return s.cancelled;
      if (s.cancelled) return false;
      if (section === "Open") return s.state === "Open" && s.when > now;
      if (section === "Upcoming")
        return s.attendedAt == null && !s.noShowAt && duration(s) > now;
      return s.when < until && duration(s) > from;
    })
    .sort(chronological);
  const sessions = slots.filter((s) => s.state === "Booked");
  const bookedMinutes = sessions.reduce((sum, s) => sum + s.minutes, 0);
  const length = [
    bookedMinutes >= 60 && Math.floor(bookedMinutes / 60) + " hr",
    bookedMinutes % 60 > 0 && (bookedMinutes % 60) + " min",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <>
      <Tabs
        items={["Day", "Week", "Month", "Agenda"]}
        value={tab}
        select={(next) =>
          remember({ section: next === "Agenda" ? "Upcoming" : next })
        }
      />
      {agenda ? (
        <Tabs
          items={["Upcoming", "Open", "Cancelled"]}
          value={section}
          select={(next) => remember({ section: next })}
        />
      ) : (
        <>
          <CalendarDates
            day={day}
            slots={w.slots}
            month={tab === "Month"}
            select={select}
            moveTo={(t) => remember({ query: String(t) })}
          />
          <Heading
            title={
              week
                ? "Week schedule"
                : new Date(day).toLocaleDateString("en-GB", {
                    weekday: "long",
                    day: "numeric",
                    month: "short",
                  })
            }
            action="Today"
            onPress={() =>
              remember({ query: String(midnight()), section: "Day" })
            }
          />
        </>
      )}
      {slots.length ? (
        <>
          <Agenda
            key={section + day}
            slots={slots}
            startDay={week ? from : undefined}
            day={week || agenda ? undefined : day}
          />
          {!agenda && sessions.length > 0 && (
            <T muted size={14}>
              {sessions.length} {sessions.length === 1 ? "session" : "sessions"}{" "}
              · {length} scheduled
            </T>
          )}
        </>
      ) : (
        <Card>
          <T strong>
            {section === "Cancelled"
              ? "No cancellations"
              : section === "Open"
                ? "No open slots"
                : section === "Upcoming"
                  ? "Nothing coming up"
                  : week
                    ? "No appointments this week"
                    : "No appointments"}
          </T>
          {section !== "Cancelled" && (
            <T muted>
              {!agenda && until <= midnight()
                ? "Select another date to plan a session."
                : hasActiveClient
                  ? "Use Add to book a session, open a slot or block time."
                  : "Activate a client to book their first session. You can open slots or block time now."}
            </T>
          )}
        </Card>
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
  const palette = usePalette();
  const { w, page, open, edit, save, run, busy, liveSlotId } = useCoach();
  const s: Slot | undefined = w.slots.find((x) => x.id === page.id);
  if (!s) return <T muted>Booking unavailable.</T>;
  const series = w.slots
    .filter((x) => x.series === s.series && !x.cancelled)
    .sort(chronological);
  const now = Date.now();
  const editable =
    !s.cancelled &&
    s.attendedAt == null &&
    !s.noShowAt &&
    !s.sessionId &&
    s.id !== liveSlotId &&
    s.when > now;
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
  const later = series.filter(
    (x) =>
      x.when >= s.when &&
      x.client === s.client &&
      x.attendedAt == null &&
      !x.noShowAt &&
      !x.sessionId &&
      x.id !== liveSlotId,
  );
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
      fields: [
        clientField(choices),
        beyondBalance(w, (v) => choices.get(v.client)),
      ],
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
      <View style={{ gap: 10 }}>
        {c && (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              open({ screen: "Client", client: c.id, id: "Bookings" })
            }
          >
            <Line>
              <Initials name={c.name} size={50} />
              <Fill>
                <T strong size={24}>
                  {c.name}
                </T>
                <T muted size={15}>
                  {s.service}
                </T>
              </Fill>
              <Ionicons name="chevron-forward" size={17} color={palette.sub} />
            </Line>
          </Pressable>
        )}
        {!c && (
          <T strong size={26}>
            {s.service}
          </T>
        )}
        <View style={{ gap: 4 }}>
          <T strong>
            {date(s.when, true)} –{" "}
            {midnight(duration(s)) !== midnight(s.when)
              ? date(duration(s), true)
              : hour(duration(s))}
          </T>
          <T muted size={15}>
            {[
              s.id === liveSlotId ? "In progress" : stateOf(s),
              s.minutes + " min",
              s.location,
              series.length > 1 && series.length + " in series",
            ]
              .filter(Boolean)
              .join(" · ")}
          </T>
        </View>
      </View>
      {c &&
        !s.cancelled &&
        s.state === "Booked" &&
        (s.attendedAt != null ? (
          <Card>
            <T strong>Attendance confirmed</T>
            <T muted>{date(s.attendedAt, true)}</T>
            {c.status !== "Former" &&
              s.sessionId &&
              c.sessions.some(
                (item) => item.id === s.sessionId && item.completed,
              ) && (
                <Button
                  title="View session results"
                  onPress={() =>
                    open({ screen: "Workout", client: c.id, id: s.sessionId })
                  }
                />
              )}
          </Card>
        ) : c.status === "Active" && !s.noShowAt && !s.sessionId ? (
          <SessionPrep key={s.id} client={c} slot={s} />
        ) : null)}
      {c && !s.cancelled && s.state === "Booked" && (
        <Attendance key={"attendance-" + s.id} client={c} slot={s} />
      )}
      {editable && (!s.client || c?.status === "Active") && (
        <Button
          secondary
          title={series.length > 1 ? "Change this occurrence" : "Reschedule"}
          disabled={busy}
          onPress={() => reschedule(s)}
        />
      )}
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
      <BookingActivity key={"history-" + s.id} slot={s} />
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
