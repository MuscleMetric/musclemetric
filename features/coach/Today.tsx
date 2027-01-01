import { AttendanceReview } from "./AttendanceReview";
import { balance, pendingBooking } from "./allowance";
import React from "react";
import { AppState, Pressable, View, useWindowDimensions } from "react-native";
import { DayPlan } from "./DayPlan";
import Ionicons from "@expo/vector-icons/Ionicons";
import { monthStep, weekStart } from "./CalendarDates";
import { T, Fill, Line, Card, Heading, Tabs, Row, usePalette } from "./ui";
import { useCoach } from "./store";
import { alerts, midnight, shift, date } from "./model";
import { SlotRow } from "./Calendar";
import { sectionFor, useNewClient } from "./Clients";

function useCoachClock() {
  const [now, tick] = React.useState(Date.now);
  React.useEffect(() => {
    const refresh = () => tick(Date.now());
    const id = setInterval(refresh, 30000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      clearInterval(id);
      subscription?.remove();
    };
  }, []);
  return now;
}

export function Today() {
  const { w, open } = useCoach();
  const now = useCoachClock();
  const today = midnight(now),
    tomorrow = shift(today, 1),
    after = shift(tomorrow, 1);
  const queue = w.clients
    .map((c) => ({ c, issues: alerts(c) }))
    .filter((x) => x.issues.length);
  const slots = w.slots
    .filter(
      (s) =>
        s.state === "Booked" &&
        s.client &&
        !s.cancelled &&
        s.when >= today &&
        s.when < tomorrow,
    )
    .sort((a, b) => a.when - b.when);
  const tomorrowSlots = w.slots
    .filter((s) => pendingBooking(s) && s.when >= tomorrow && s.when < after)
    .sort((a, b) => a.when - b.when);
  const add = useNewClient(),
    self = w.clients.find((c) => c.id === "self")!;
  const attended = slots.filter((s) => s.attendedAt).length;
  const upcoming = slots.filter(
    (s) => pendingBooking(s) && s.when + s.minutes * 60000 > now,
  );
  return (
    <>
      <View accessibilityRole="header">
        <T strong size={28}>
          {new Date(now)
            .toLocaleDateString("en-GB", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })
            .replace(",", "")}
        </T>
      </View>
      {!!slots.length && (
        <Metrics
          items={[
            [
              attended + "/" + slots.length,
              "Attended",
              () => open({ screen: "Insights" }),
            ],
            [upcoming.length, "Upcoming", () => open({ screen: "Calendar" })],
            [
              queue.length,
              "To review",
              () => open({ screen: "Clients", id: "Attention" }),
            ],
          ]}
        />
      )}
      <DayPlan slots={slots} now={now} tomorrow={tomorrowSlots[0]} />
      <AttendanceReview now={now} />
      {!!queue.length && (
        <>
          <Heading
            title="Review queue"
            action="View all"
            onPress={() => open({ screen: "Clients", id: "Attention" })}
          />
          <Card>
            {queue.slice(0, 4).map(({ c, issues }) => (
              <Row
                key={c.id}
                avatar
                title={c.name}
                sub={issues.join(" · ")}
                warn={issues.some((a) => /Discomfort/.test(a))}
                onPress={() =>
                  open({
                    screen: "Client",
                    client: c.id,
                    id: sectionFor(issues),
                  })
                }
              />
            ))}
          </Card>
        </>
      )}
      {!!slots.length && (
        <>
          <Heading
            title="Today’s sessions"
            action="Calendar"
            onPress={() => open({ screen: "Calendar" })}
          />
          <Card>
            {slots.map((s) => (
              <SlotRow key={s.id} slot={s} />
            ))}
          </Card>
        </>
      )}
      {tomorrowSlots.length ? (
        <>
          <Heading
            title={
              tomorrowSlots.length > 3
                ? "Tomorrow · " + tomorrowSlots.length + " booked"
                : "Tomorrow"
            }
            action="View day"
            onPress={() =>
              open({ screen: "Calendar", query: String(tomorrow) })
            }
          />
          <Card>
            {tomorrowSlots.slice(0, 3).map((s) => (
              <SlotRow key={s.id} slot={s} />
            ))}
          </Card>
        </>
      ) : slots.some(pendingBooking) ? (
        <Card>
          <Row
            icon="calendar-outline"
            title="Plan tomorrow’s schedule"
            sub="Book a client or open availability"
            onPress={() =>
              open({ screen: "Calendar", query: String(tomorrow) })
            }
          />
        </Card>
      ) : null}
      <Heading
        title="Client setup"
        action="+ Add client"
        onPress={() => add()}
      />
      <Card>
        {self.status !== "Former" ? (
          <Row
            avatar
            title={self.name}
            sub={
              self.status === "Pending" || self.intakeReview
                ? "Finish setup"
                : !self.answers
                  ? "Start intake or book a session"
                  : "Personal history and coaching"
            }
            right="You"
            onPress={() => open({ screen: "Client", client: "self" })}
          />
        ) : (
          <Row
            icon="people-outline"
            title="View clients"
            sub="Manage your roster or reactivate a former client."
            onPress={() => open({ screen: "Clients" })}
          />
        )}
      </Card>
    </>
  );
}

type Metric = [number | string, string, (() => void)?];
function Metrics({ items }: { items: Metric[] }) {
  const p = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const large = width / fontScale < 285;
  return (
    <View style={{ flexDirection: large ? "column" : "row" }}>
      {items.map(([value, label, press], i) => (
        <Pressable
          key={label}
          onPress={press}
          disabled={!press}
          accessible
          accessibilityLabel={label + ", " + value}
          accessibilityRole={press ? "button" : "text"}
          style={{
            flex: large ? undefined : 1,
            alignItems: "center",
            justifyContent: "center",
            flexDirection: large ? "row" : "column",
            gap: large ? 10 : 0,
            borderLeftWidth: i && !large ? 1 : 0,
            borderTopWidth: i && large ? 1 : 0,
            borderColor: p.line,
            minHeight: 48,
          }}
        >
          <T size={26} strong>
            {value}
          </T>
          <T muted size={13}>
            {label}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

export function Insights() {
  const { w, open } = useCoach();
  const p = usePalette();
  const [range, choose] = React.useState("Week");
  const [offset, move] = React.useState(0);
  const now = useCoachClock(),
    day = new Date(now);
  const weekly = range === "Week";
  const start = weekly
    ? shift(weekStart(midnight(now)), offset * 7)
    : new Date(day.getFullYear(), day.getMonth() + offset, 1).getTime();
  const end = weekly ? shift(start, 7) : monthStep(start, 1);
  const inRange = (t: number) => t >= start && t < end;
  const appointments = w.slots.filter(
    (s) => s.state === "Booked" && s.client && inRange(s.when),
  );
  const booked = appointments.filter((s) => !s.cancelled);
  const attended = booked.filter((s) => s.attendedAt != null);
  const upcoming = booked.filter((s) => pendingBooking(s) && s.when >= now);
  const next = w.slots.reduce<(typeof w.slots)[number] | undefined>(
    (first, s) =>
      pendingBooking(s) && s.when >= now && (!first || s.when < first.when)
        ? s
        : first,
    undefined,
  );
  const missed = booked.filter((s) => s.noShowAt != null).length;
  const counts = w.clients
    .map((c) => {
      const scheduled = booked.filter((s) => s.client === c.id);
      const extra = c.sessions.filter(
        (s) => s.live && !s.live.slotId && inRange(s.live.started),
      ).length;
      return {
        c,
        remaining: c.sessionLedger?.length
          ? balance(w, c).remaining
          : undefined,
        booked: scheduled.length,
        upcoming: scheduled.filter((s) => pendingBooking(s) && s.when >= now)
          .length,
        visits: scheduled.filter((s) => s.attendedAt != null).length + extra,
        workouts: c.sessions.filter((s) => s.completed && inRange(s.completed))
          .length,
      };
    })
    .filter(
      (x) =>
        x.booked ||
        x.visits ||
        x.workouts ||
        (x.remaining !== undefined && x.c.status === "Active"),
    )
    .sort(
      (a, b) =>
        b.visits - a.visits || b.upcoming - a.upcoming || b.booked - a.booked,
    );
  const visits = counts.reduce((n, x) => n + x.visits, 0);
  const clients = counts.filter((x) => x.visits).length;
  const minutes = attended.reduce((n, s) => n + s.minutes, 0);
  const duration = [
    minutes >= 60 && Math.floor(minutes / 60) + " hr",
    (minutes % 60 || !minutes) && (minutes % 60) + " min",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <>
      <Line>
        <Fill>
          <Tabs
            items={["Week", "Month"]}
            value={range}
            select={(value) => {
              choose(value);
              move(0);
            }}
          />
        </Fill>
        {[-1, 1].map((step) => (
          <Pressable
            key={step}
            accessibilityRole="button"
            accessibilityLabel={
              (step < 0 ? "Previous " : "Next ") + range.toLowerCase()
            }
            onPress={() => move((v) => v + step)}
            style={{
              width: 44,
              minHeight: 44,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name={step < 0 ? "chevron-back" : "chevron-forward"}
              color={p.green}
              size={23}
            />
          </Pressable>
        ))}
      </Line>
      <Line wrap>
        <View style={{ flexGrow: 1, maxWidth: "100%" }}>
          <T strong>
            {weekly
              ? date(start) + " – " + date(shift(end, -1))
              : new Date(start).toLocaleDateString("en-GB", {
                  month: "long",
                  year: "numeric",
                })}
          </T>
        </View>
        {!!offset && (
          <Pressable
            accessibilityRole="button"
            onPress={() => move(0)}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <T strong color={p.green}>
              {weekly ? "This week" : "This month"}
            </T>
          </Pressable>
        )}
      </Line>
      <Metrics
        items={[
          [booked.length, "Booked"],
          [upcoming.length, "Upcoming"],
          [visits, "Attended"],
        ]}
      />
      <Card>
        <T strong>Coaching activity</T>
        <T>
          {clients} {clients === 1 ? "client" : "clients"} seen · {duration}{" "}
          scheduled time attended
        </T>
        <T muted>
          {attended.length} scheduled{" "}
          {attended.length === 1 ? "visit" : "visits"} ·{" "}
          {visits - attended.length} unscheduled
        </T>
        <T muted>
          {appointments.length - booked.length} cancelled · {missed}{" "}
          {missed === 1 ? "no-show" : "no-shows"}
        </T>
      </Card>
      {!offset && next && (
        <>
          <Heading
            title={
              inRange(next.when)
                ? "Next booking"
                : "Next booking · outside this " + range.toLowerCase()
            }
          />
          <Card>
            <SlotRow slot={next} />
          </Card>
        </>
      )}
      <Heading title="By client" />
      <Card>
        {counts.length ? (
          counts.map(({ c, visits, workouts, remaining, booked, upcoming }) => (
            <Row
              key={c.id}
              avatar
              title={c.name}
              sub={[
                booked + " booked",
                upcoming > 0 && upcoming + " upcoming",
                workouts + (workouts === 1 ? " workout" : " workouts"),
                remaining !== undefined &&
                  (remaining < 0
                    ? -remaining + " owed"
                    : remaining + " remaining"),
              ]
                .filter(Boolean)
                .join(" · ")}
              right={visits + " attended"}
              onPress={() => open({ screen: "Client", client: c.id })}
            />
          ))
        ) : (
          <T muted>
            No bookings or completed workouts in this {range.toLowerCase()}.
          </T>
        )}
      </Card>
    </>
  );
}
