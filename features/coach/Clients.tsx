import { ClientConnection } from "./ClientConnection";
import { AllowancePanel } from "./AllowancePanel";
import { balance, pendingBooking } from "./allowance";
import React from "react";
import {
  Alert,
  AppState,
  View,
  Pressable,
  TextInput,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  ClientSections,
  ProfileHeader,
  NextBooking,
  OverviewLinks,
  nextBookingLabel,
  pendingAssignments,
} from "./ClientOverview";
import {
  T,
  Line,
  Card,
  Heading,
  Button,
  Row,
  Fill,
  Initials,
  usePalette,
  Field,
} from "./ui";
import { useCoach, useClient } from "./store";
import {
  Client,
  Slot,
  midnight,
  Goal,
  alerts,
  uid,
  newClient,
  nextCheckDue,
  shift,
  date,
  removeClient,
} from "./model";
import { PersonalHistory, Trend } from "./History";
import { SlotRow, useBooking } from "./Calendar";
import { useAssign } from "./Library";
const modes = ["In person", "Online", "Hybrid"];
export function sectionFor(issues: string[]) {
  const first = issues[0] ?? "";
  if (/workout|Discomfort/.test(first)) return "Training";
  if (first.includes("Check")) return "Check-ins";
  return "Overview";
}
export function useNewClient() {
  const { w, edit, open, save } = useCoach();
  return (source?: Client) => {
    // Use only the library definition. A client's answers and individual
    // modifications must never enter another intake.
    const questionnaire = w.forms.find((f) => f.id === source?.intake.id);

    const quick = (v: Record<string, string>) => v.setup === "Existing client";
    edit({
      title: "New client",
      hint: source
        ? "Only coaching mode and the library questionnaire carry over. Enter a new name and focus. No invitation will be sent."
        : "Existing clients can start training now and complete intake later. No invitation will be sent.",
      fields: [
        {
          key: "setup",
          label: "Setup",
          choices: ["With intake", "Existing client"],
          show: () => !source,
        },
        { key: "name", label: "Full name" },
        { key: "mode", label: "Coaching", choices: modes, value: source?.mode },
        { key: "focus", label: "Main focus", show: (v) => !quick(v) },
        {
          key: "form",
          label: "Intake questionnaire",
          choices: w.forms.map((f) => f.title),
          value: questionnaire?.title,
          show: (v) => !quick(v),
        },
      ],
      submit: (v) => (quick(v) ? "Create client" : "Create intake"),
      save: async (v) => {
        if (
          w.clients.some((c) => c.name.toLowerCase() === v.name.toLowerCase())
        )
          throw Error("Use a distinct client name.");
        const c = newClient(
          v.name,
          v.mode,
          quick(v) ? "" : v.focus,
          quick(v) ? w.forms[0] : w.forms.find((f) => f.title === v.form)!,
        );
        if (quick(v)) c.status = "Active";
        await save({ ...w, clients: [...w.clients, c] });
        open(
          quick(v)
            ? { screen: "Client", client: c.id }
            : { screen: "Intake", client: c.id, preview: true },
        );
      },
    });
  };
}
function useRosterClock() {
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = setInterval(refresh, 60_000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      clearInterval(timer);
      sub?.remove();
    };
  }, []);
  return now;
}

function usePin() {
  const { run, update, busy } = useCoach();
  return (c: Client) => {
    if (!busy && ["Active", "Paused"].includes(c.status))
      run(update({ ...c, pinned: !c.pinned }));
  };
}

function RosterRow({
  client: c,
  next,
  now,
  attention,
}: {
  client: Client;
  next?: Slot;
  now: number;
  attention: boolean;
}) {
  const p = usePalette(),
    { open } = useCoach(),
    pin = usePin();
  const { fontScale, width } = useWindowDimensions();
  const stacked = width / fontScale < 360;
  const issues = alerts(c);
  const workout = pendingAssignments(c)[0];
  const summary =
    issues.join(" · ") ||
    workout?.programme ||
    workout?.plan.title ||
    c.focus ||
    c.mode;
  const canPin = ["Active", "Paused"].includes(c.status);
  const detail =
    c.status !== "Active" ? c.status : c.id === "self" ? "You" : c.mode;
  const timing = next ? nextBookingLabel(next, now) : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={
        canPin
          ? c.pinned
            ? "Hold to unpin client"
            : "Hold to pin client"
          : undefined
      }
      onLongPress={canPin ? () => pin(c) : undefined}
      onPress={() =>
        open({
          screen: "Client",
          client: c.id,
          id: attention ? sectionFor(issues) : undefined,
        })
      }
      style={({ pressed }) => ({
        paddingVertical: 13,
        minHeight: 64,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Line>
        <Initials name={c.name} />
        <Fill>
          <Line>
            <T strong>{c.name}</T>
            {canPin && c.pinned && (
              <Ionicons
                name="pin"
                color={p.green}
                size={15}
                accessibilityLabel="Pinned"
              />
            )}
          </Line>
          {(stacked || summary !== detail) && (
            <T size={14} muted>
              {summary}
            </T>
          )}
          {stacked && (summary !== detail || timing) && (
            <T size={13} color={p.green}>
              {[summary !== detail ? detail : null, timing]
                .filter(Boolean)
                .join(" · ")}
            </T>
          )}
        </Fill>
        {!stacked && (
          <View style={{ alignItems: "flex-end", maxWidth: "37%", gap: 3 }}>
            <T strong size={13} color={p.green}>
              {detail}
            </T>
            {!!timing && (
              <T size={13} muted>
                {timing}
              </T>
            )}
          </View>
        )}
        <Ionicons name="chevron-forward" size={15} color={p.sub} />
      </Line>
    </Pressable>
  );
}

export function AddClient() {
  const add = useNewClient();
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => add()}
      style={({ pressed }) => ({
        minHeight: 44,
        opacity: pressed ? 0.65 : 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
      })}
    >
      <Ionicons name="add" size={22} color={p.green} />
      <T size={16} strong color={p.green}>
        Add client
      </T>
    </Pressable>
  );
}

export function Clients() {
  const { page, w, remember } = useCoach(),
    p = usePalette();
  const filter = page.section ?? page.id ?? "All",
    text = page.query ?? "";
  const set = (section: string) => remember({ section }),
    search = (query: string) => remember({ query });
  const now = useRosterClock(),
    recent = shift(now, -7),
    term = text.trim().toLowerCase();
  const next = new Map<string, Slot>();
  for (const slot of w.slots) {
    if (!pendingBooking(slot) || slot.when + slot.minutes * 60000 <= now)
      continue;
    const existing = next.get(slot.client);
    if (!existing || slot.when < existing.when) next.set(slot.client, slot);
  }
  const clients = w.clients
    .filter((c) => {
      if ((filter === "Former") !== (c.status === "Former")) return false;
      const booking = next.get(c.id);
      if (!(
        ["All", c.mode, c.status].includes(filter) ||
        (filter === "Attention" && alerts(c).length) ||
        (filter === "Today" &&
          booking &&
          midnight(booking.when) === midnight(now)) ||
        (filter === "Booked" && booking) ||
        (filter === "Recent" &&
          c.sessions.some((s) => s.completed && s.completed > recent))
      ))
        return false;
      const matches = (value?: string) => value?.toLowerCase().includes(term);
      return (
        !term ||
        matches(c.name) ||
        matches(c.focus) ||
        c.goals.some((g) => matches(g.title)) ||
        c.sessions.some((s) => matches(s.programme) || matches(s.plan.title))
      );
    })
    .sort(
      (a, b) =>
        Number(!!b.pinned) - Number(!!a.pinned) || a.name.localeCompare(b.name),
    );
  const active = w.clients.filter((c) => c.status === "Active").length;
  const empty = !w.clients.some((c) => c.status !== "Former");
  return (
    <>
      <T size={15} muted>
        {empty && filter === "All"
          ? "0 clients"
          : filter === "All" && !term
            ? active + " active " + (active === 1 ? "client" : "clients")
            : clients.length +
              " " +
              (clients.length === 1 ? "match" : "matches")}
      </T>
      <View
        style={{
          backgroundColor: p.line,
          borderRadius: 12,
          paddingHorizontal: 11,
        }}
      >
        <Line>
          <Ionicons name="search" size={19} color={p.sub} />
          <TextInput
            accessibilityLabel="Search by name, focus, goal or programme"
            placeholder="Search name or focus"
            placeholderTextColor={p.sub}
            selectionColor={p.green}
            value={text}
            onChangeText={search}
            clearButtonMode="while-editing"
            autoCorrect={false}
            returnKeyType="search"
            style={{ flex: 1, minHeight: 44, fontSize: 16, color: p.ink }}
          />
        </Line>
      </View>
      <ClientSections
        items={[
          "All",
          ...(empty ? [] : ["Today"]),
          "Attention",
          "Active",
          "Pending",
          "Paused",
          "Former",
          ...modes,
          "Booked",
          "Recent",
        ]}
        value={filter}
        select={set}
      />
      {clients.length > 0 ? (
        <View
          style={{
            paddingHorizontal: 13,
            borderRadius: 17,
            backgroundColor: p.panel,
          }}
        >
          {clients.map((c, i) => (
            <View
              key={c.id}
              style={{
                borderTopWidth: i ? StyleSheet.hairlineWidth : 0,
                borderColor: p.line,
              }}
            >
              <RosterRow
                client={c}
                next={next.get(c.id)}
                now={now}
                attention={filter === "Attention"}
              />
            </View>
          ))}
        </View>
      ) : (
        <Card>
          <T muted>
            {filter === "All" && !text
              ? "Add a client to start intake or open Former to reactivate a client."
              : filter === "Today" && !term
                ? "No upcoming appointments today."
                : "No clients match this search."}
          </T>
          {(filter !== "All" || text.length > 0) && (
            <Button
              secondary
              title="Clear filters"
              onPress={() => remember({ query: "", section: "All" })}
            />
          )}
        </Card>
      )}
    </>
  );
}
function Goals() {
  const c = useClient(),
    { edit, update } = useCoach(),
    p = usePalette();
  function goal(g?: Goal) {
    const num = (key: string, label: string, value?: number): Field => ({
      key,
      label,
      value: value?.toString(),
      kind: "number",
      show: (v) => v.type === "Number",
    });
    edit({
      title: g ? "Review goal" : "New goal",

      fields: [
        { key: "title", label: "Goal", value: g?.title },
        {
          key: "type",
          label: "Track by",
          choices: ["Number", "Milestone"],
          value: g?.milestone ? "Milestone" : "Number",
        },
        {
          key: "milestone",
          label: "What will success look like?",
          value: g?.milestone,
          kind: "multi",
          show: (v) => v.type === "Milestone",
        },
        {
          key: "reflection",
          label: "Progress so far",
          value: g?.reflection,
          kind: "multi",
          optional: true,
          show: (v) => v.type === "Milestone",
        },
        num("start", "Starting value", g?.start),
        num("target", "Target", g?.target),
        num("value", "Current value", g?.value),
        {
          key: "unit",
          label: "Unit or scale",
          value: g?.unit,
          optional: true,
          show: (v) => v.type === "Number",
        },
        {
          key: "due",
          label: "Review date",
          kind: "date",
          value: String(g?.due ?? shift(Date.now(), 28)),
        },
        {
          key: "notes",
          label: "Method, milestones and notes",
          kind: "multi",
          optional: true,
          value: g?.notes,
        },
        {
          key: "status",
          label: "Status",
          choices: ["Active", "Paused", "Completed", "Replaced"],
          value: g?.status,
        },
      ],
      save: async (v) => {
        const milestone = v.type === "Milestone";
        if (!milestone && +v.start === +v.target)
          throw Error("Start and target must differ.");
        const next: Goal = {
          id: g?.id ?? uid(),
          title: v.title,
          start: milestone ? 0 : +v.start,
          value: milestone ? Number(v.status === "Completed") : +v.value,
          target: milestone ? 1 : +v.target,
          unit: milestone ? "" : v.unit,
          ...(milestone
            ? { milestone: v.milestone, reflection: v.reflection }
            : {}),
          due: +v.due,
          status: v.status,
          notes: v.notes,
          history: g
            ? [
                [
                  date(Date.now()),
                  g.title,
                  g.milestone ??
                    `Start ${g.start} · Current ${g.value} · Target ${g.target} ${g.unit}`,
                  g.reflection,
                  g.status,
                  "Review " + date(g.due),
                  g.notes,
                ]
                  .filter(Boolean)
                  .join(" · "),
                ...g.history,
              ]
            : [],
        };
        await update({
          ...c,
          goals: [next, ...c.goals.filter((x) => x.id !== next.id)],
        });
      },
    });
  }
  return (
    <>
      <Heading title="Goals" action="+ Add goal" onPress={() => goal()} />
      {!c.goals.length && (
        <T muted>Set the first goal and choose a review date.</T>
      )}
      {c.goals.map((g) => {
        const progress = Math.max(
          0,
          Math.min(
            100,
            Math.round((100 * (g.value - g.start)) / (g.target - g.start)),
          ),
        );
        return (
          <Card key={g.id}>
            <Row
              title={g.title}
              sub={g.status + " · Review " + date(g.due)}
              right={g.milestone ? "Milestone" : progress + "%"}
              onPress={() => goal(g)}
            />
            {g.milestone ? (
              <>
                <T strong>{g.milestone}</T>
                {!!g.reflection && <T>{g.reflection}</T>}
              </>
            ) : (
              <>
                <View
                  style={{
                    height: 8,
                    borderRadius: 6,
                    backgroundColor: p.soft,
                  }}
                >
                  <View
                    style={{
                      width: (progress + "%") as `${number}%`,
                      backgroundColor: p.green,
                      height: 8,
                      borderRadius: 6,
                    }}
                  />
                </View>
                <View style={{ gap: 3 }}>
                  <T strong>
                    Current {g.value} {g.unit}
                  </T>
                  <T muted size={15}>
                    Target {g.target} {g.unit}
                  </T>
                </View>
              </>
            )}
            {!!g.notes && <T muted>{g.notes}</T>}
            {g.history.map((h, i) => (
              <T key={i} muted size={12}>
                {h}
              </T>
            ))}
          </Card>
        );
      })}
    </>
  );
}
// Personal tools belong to the signed-in owner. Keep them separate from the
// summaries shared through My Coach and never fetch the full feed by default.
function OwnHistory({ compact = false }: { compact?: boolean }) {
  const [visible, setVisible] = React.useState(false);
  return (
    <>
      <Button
        secondary
        title={visible ? "Hide my own history" : "View my own history"}
        onPress={() => setVisible(!visible)}
      />
      {visible && <PersonalHistory compact={compact} />}
    </>
  );
}

export function Detail() {
  const c = useClient(),
    { page, open, edit, update, w, run, save, busy } = useCoach(),
    pin = usePin(),
    reuse = useNewClient(),
    assign = useAssign(),
    book = useBooking();
  const { remember, ownerId } = useCoach();
  const tab = page.section ?? page.id ?? "Overview",
    set = (section: string) => remember({ section }),
    self = c.id === "self",
    active = c.status === "Active";
  const sessions = balance(w, c);
  const appointments = w.slots.filter((s) => s.client === c.id);
  const now = useRosterClock();
  const upcoming = appointments
    .filter((s) => pendingBooking(s) && s.when >= now)
    .sort((a, b) => a.when - b.when);
  const current = appointments.find(
    (s) =>
      pendingBooking(s) && s.when < now && s.when + s.minutes * 60000 > now,
  );
  const next = current ?? upcoming[0];
  const unscheduled = c.sessions
    .filter((s) => s.completed && s.live && !s.live.slotId)
    .sort((a, b) => b.when - a.when);
  const progress = self ? (
    <OwnHistory compact />
  ) : (
    <Trend
      times={c.sessions.flatMap((s) => (s.completed ? [s.completed] : []))}
    />
  );
  const remove = () =>
    Alert.alert(
      "Remove " + c.name + "?",
      "Move this client to Former and keep their history." +
        (upcoming.length
          ? " This will cancel " +
            upcoming.length +
            (upcoming.length === 1
              ? " upcoming session."
              : " upcoming sessions.")
          : "") +
        " Any Personal connection or invitation will end." +
        (self ? " Your Personal account and Coach access stay unchanged." : ""),
      [
        { text: "Keep client", style: "cancel" },
        {
          text: "Remove client",
          style: "destructive",
          onPress: () => run(save(removeClient(w, c))),
        },
      ],
    );
  const intake = () =>
    open({ screen: "Intake", client: c.id, preview: !c.answers });
  function check() {
    edit({
      title: "Schedule check-in",
      fields: [
        {
          key: "form",
          label: "Questionnaire",
          choices: w.forms.map((f) => f.title),
          value: w.forms[1]?.title,
        },
        {
          key: "due",
          kind: "date",
          label: "Due",
          value: String(shift(Date.now(), 7)),
        },
        {
          key: "repeat",
          label: "Repeat",
          choices: ["Once", "Weekly", "Fortnightly"],
        },
      ],
      save: (v) =>
        update({
          ...c,
          checks: [
            {
              id: uid(),
              form: w.forms.find((f) => f.title === v.form)!,
              due: +v.due,
              repeat: v.repeat === "Once" ? 0 : v.repeat === "Weekly" ? 7 : 14,
            },
            ...c.checks,
          ],
        }),
    });
  }
  return (
    <>
      <ProfileHeader
        client={c}
        appointments={appointments}
        upcoming={upcoming.length}
        select={set}
      />
      {c.status === "Former" ? (
        <Card>
          <T strong>Former client</T>
          <T muted>
            History is saved. Reactivating won’t restore cancelled sessions.
          </T>
          <Button
            title="Reactivate client"
            disabled={busy}
            onPress={() =>
              run(
                update({
                  ...c,
                  status: c.removedWhilePending ? "Pending" : "Active",
                  removedWhilePending: undefined,
                }),
                () => set("Overview"),
              )
            }
          />
        </Card>
      ) : c.status === "Pending" ? (
        <>
          <Card>
            <T strong>{c.answers ? "Ready for review" : "Intake pending"}</T>
            <T muted>
              Review the questionnaire before booking sessions or assigning
              training.
            </T>
            <Button
              title={c.answers ? "Review intake" : "Complete intake as client"}
              onPress={intake}
            />
          </Card>
          <Button
            secondary
            title="Remove client"
            disabled={busy}
            onPress={remove}
          />
        </>
      ) : (
        <>
          <ClientSections
            items={[
              "Overview",
              "Training",
              "Progress",
              "Check-ins",
              "Bookings",
              "Notes",
            ]}
            value={tab}
            select={set}
          />
          {tab === "Overview" && (
            <>
              {next && <NextBooking slot={next} now={now} />}
              {active && (
                <Line>
                  <Fill>
                    <Button
                      title={current ? "Session prep" : "Start session"}
                      icon="play"
                      disabled={busy}
                      onPress={() =>
                        open(
                          current
                            ? { screen: "Booking", id: current.id }
                            : { screen: "Live", client: c.id },
                        )
                      }
                    />
                  </Fill>
                  <Fill>
                    <Button
                      title="Book session"
                      icon="calendar-outline"
                      secondary
                      onPress={() => book(c)}
                    />
                  </Fill>
                </Line>
              )}
              {!!c.focus && <T muted>{c.focus}</T>}
              {active && (
                <Row
                  title={
                    sessions.tracked
                      ? sessions.remaining < 0
                        ? -sessions.remaining + " sessions owed"
                        : sessions.remaining + " sessions remaining"
                      : "Sessions remaining"
                  }
                  sub={
                    sessions.tracked
                      ? sessions.reserved + " reserved · View history"
                      : "Set up an allowance"
                  }
                  icon="ticket-outline"
                  onPress={() => set("Bookings")}
                />
              )}
              <OverviewLinks client={c} select={set} />
              {(!c.answers || c.intakeReview) && (
                <Card>
                  <T strong>
                    {c.intakeReview ? "Review client answers" : "Client intake"}
                  </T>
                  <T muted>
                    {c.intake.title} · {c.intake.questions.length} questions
                  </T>
                  <Button
                    title={c.intakeReview ? "Review intake" : "Start intake"}
                    icon="document-text-outline"
                    onPress={intake}
                  />
                </Card>
              )}
              <Goals />
              <Heading
                title="Progress summary"
                action="View progress"
                onPress={() => set("Progress")}
              />
              {progress}
              <Heading title="Client settings" />
              <Card>
                <Row
                  title="Personal connection"
                  icon="person-outline"
                  sub="View invitation status and shared workouts"
                  onPress={() => set("Training")}
                />
                {c.answers && !c.intakeReview && (
                  <Row
                    title="Onboarding answers"
                    icon="document-text-outline"
                    onPress={intake}
                  />
                )}
                <Row
                  title="Reuse intake setup"
                  icon="copy-outline"
                  sub="New client with the same coaching mode and form"
                  onPress={() => reuse(c)}
                />
                <Row
                  title={c.pinned ? "Unpin client" : "Pin client"}
                  icon={c.pinned ? "pin" : "pin-outline"}
                  onPress={() => pin(c)}
                />
                <Row
                  title="Manage client"
                  sub={c.status + " · " + c.mode}
                  onPress={() =>
                    edit({
                      title: "Manage client",
                      fields: [
                        {
                          key: "status",
                          label: "Status",
                          choices: ["Active", "Paused"],
                          value: c.status,
                        },
                        {
                          key: "mode",
                          label: "Coaching",
                          choices: modes,
                          value: c.mode,
                        },
                        {
                          key: "focus",
                          label: "Focus",
                          value: c.focus,
                          optional: true,
                        },
                      ],
                      save: (v) =>
                        update({
                          ...c,
                          status: v.status,
                          mode: v.mode,
                          focus: v.focus,
                        }),
                    })
                  }
                />
              </Card>
              <Button
                secondary
                title="Remove client"
                disabled={busy}
                onPress={remove}
              />
            </>
          )}
          {tab === "Progress" && (
            <>
              {progress}
              <Goals />
            </>
          )}
          {tab === "Training" && (
            <>
              {active &&
                (w.plans.some((plan) => plan.exercises.length) ? (
                  <Button
                    title="Assign workout"
                    icon="add"
                    onPress={() => assign(c)}
                  />
                ) : (
                  <Button
                    title="Create a workout in Library"
                    icon="add"
                    onPress={() => open({ screen: "Library" })}
                  />
                ))}
              {ownerId && (
                <ClientConnection
                  key={c.id}
                  ownerId={ownerId}
                  clientId={c.id}
                />
              )}
              <Heading title="Coach workouts" />
              {!c.sessions.length && (
                <T muted>
                  Assign from your library to compare targets and results.
                </T>
              )}
              {c.sessions
                .slice()
                .sort(
                  (a, b) =>
                    Number(!!b.completed && !b.reviewed) -
                      Number(!!a.completed && !a.reviewed) ||
                    Number(!!a.completed) - Number(!!b.completed) ||
                    (a.completed ? b.when - a.when : a.when - b.when),
                )
                .map((s) => (
                  <Card key={s.id}>
                    <Row
                      icon="barbell-outline"
                      title={s.plan.title}
                      sub={
                        (s.programme ? s.programme + " · " : "") +
                        date(s.when) +
                        " · " +
                        (s.completed
                          ? s.reviewed
                            ? "Reviewed"
                            : "Review results"
                          : "Assigned")
                      }
                      onPress={() =>
                        open({ screen: "Workout", id: s.id, client: c.id })
                      }
                    />
                  </Card>
                ))}
              {self && <OwnHistory />}
            </>
          )}
          {tab === "Notes" && (
            <>
              <Button
                title="Add private note"
                onPress={() =>
                  edit({
                    title: "Private note",
                    fields: [{ key: "note", label: "Note", kind: "multi" }],
                    save: (v) =>
                      update({
                        ...c,
                        notes: [
                          date(Date.now(), true) + "\n" + v.note,
                          ...c.notes,
                        ],
                      }),
                  })
                }
              />
              {!c.notes.length && (
                <T muted>
                  Keep coaching observations here. They stay out of client
                  responses.
                </T>
              )}
              {c.notes.map((n, i) => (
                <Card key={i}>
                  <T>{n}</T>
                </Card>
              ))}
            </>
          )}
          {tab === "Check-ins" && (
            <>
              {active && <Button title="Schedule check-in" onPress={check} />}
              {!c.checks.length && (
                <T muted>
                  No check-ins yet. Schedule a form to start a conversation
                  about training and recovery.
                </T>
              )}
              {c.checks.map((k) => (
                <Card key={k.id}>
                  <Row
                    title={k.form.title}
                    sub={
                      date(k.due) +
                      (k.reply
                        ? " · Replied"
                        : k.answers
                          ? " · Review response"
                          : " · Awaiting response")
                    }
                    onPress={() =>
                      open({
                        screen: "Check-in",
                        id: k.id,
                        client: c.id,
                        preview: !k.answers,
                      })
                    }
                  />
                </Card>
              ))}
            </>
          )}
          {tab === "Bookings" && (
            <>
              <AllowancePanel client={c} />
              {active && (
                <Button title="Book session" onPress={() => book(c)} />
              )}
              {!!unscheduled.length && (
                <>
                  <Heading title="Unscheduled sessions" />
                  {unscheduled.map((s) => (
                    <Row
                      key={s.id}
                      title={s.plan.title}
                      sub={date(s.when, true) + " · Attended"}
                      onPress={() =>
                        open({ screen: "Workout", id: s.id, client: c.id })
                      }
                    />
                  ))}
                  <Heading title="Appointments" />
                </>
              )}
              {!appointments.length && <T muted>No sessions booked yet.</T>}
              {appointments
                .sort(
                  (a, b) =>
                    Number(!!a.cancelled) - Number(!!b.cancelled) ||
                    Number(a.when < now) - Number(b.when < now) ||
                    a.when - b.when,
                )
                .map((s) => (
                  <Card key={s.id}>
                    <SlotRow slot={s} />
                  </Card>
                ))}
            </>
          )}
        </>
      )}
    </>
  );
}
function useAnswers() {
  const { edit } = useCoach();
  return (questions: string[], save: (answers: string[]) => Promise<void>) =>
    edit({
      title: "Client response",
      submit: "Submit response",
      fields: questions.map((q, i) => ({
        key: String(i),
        label: q,
        kind: "multi",
        optional: !q.endsWith("*"),
      })),
      save: (v) => save(questions.map((_, i) => v[i])),
    });
}
export function Intake() {
  const c = useClient(),
    { update, run, open, edit, w, busy } = useCoach(),
    answer = useAnswers();
  return (
    <>
      <T strong size={26}>
        {c.intake.title}
      </T>
      <T muted>
        {c.name} · {c.answers ? "Coach review" : "Client questionnaire"}
      </T>
      {!c.answers ? (
        <>
          <Card>
            <Row
              title="Intake setup"
              icon="options-outline"
              sub={c.mode + " · " + c.intake.questions.length + " questions"}
              onPress={() =>
                edit({
                  title: "Intake setup",
                  fields: [
                    {
                      key: "mode",
                      label: "Coaching",
                      choices: modes,
                      value: c.mode,
                    },
                    {
                      key: "focus",
                      label: "Main focus",
                      value: c.focus,
                      optional: true,
                    },
                    {
                      key: "form",
                      label: "Intake questionnaire",
                      choices: w.forms.map((f) => f.title),
                      value: w.forms.find((f) => f.id === c.intake.id)?.title,
                    },
                  ],
                  save: (v) =>
                    update({
                      ...c,
                      mode: v.mode,
                      focus: v.focus,
                      intake: w.forms.find((f) => f.title === v.form)!,
                    }),
                })
              }
            />
            <T muted>
              Enter the client’s answers, then review them as coach. Nothing is
              sent outside this account.
            </T>
            <Button
              title="Complete as client"
              disabled={busy}
              onPress={() =>
                answer(c.intake.questions, async (answers) => {
                  await update({ ...c, answers, intakeReview: true });
                  open({ screen: "Intake", client: c.id });
                })
              }
            />
          </Card>
          <Heading title="Questionnaire preview" />
          <Card>
            {c.intake.questions.map((q, i) => (
              <Row
                key={i}
                title={q.replace(/\s*\*$/, "")}
                sub={q.endsWith("*") ? "Required" : "Optional"}
              />
            ))}
          </Card>
        </>
      ) : (
        <>
          {c.intake.questions.map((q, i) => (
            <Card key={i}>
              <T strong>{q.replace(/\s*\*$/, "")}</T>
              <T muted>{c.answers?.[i] || "No response"}</T>
            </Card>
          ))}
          {(c.status === "Pending" || c.intakeReview) && (
            <Button
              title="Accept as coach"
              disabled={busy}
              onPress={() =>
                run(
                  update({
                    ...c,
                    status: c.status === "Pending" ? "Active" : c.status,
                    intakeReview: false,
                    focus:
                      c.focus ||
                      (c.intake.questions[0] ===
                      "What would you like to achieve? *"
                        ? (c.answers?.[0] ?? "")
                        : ""),
                  }),
                  () => open({ screen: "Client", client: c.id }),
                )
              }
            />
          )}
        </>
      )}
    </>
  );
}
export function CheckIn() {
  const c = useClient(),
    { page, edit, update, back } = useCoach(),
    k = c.checks.find((x) => x.id === page.id)!,
    answer = useAnswers();
  return (
    <>
      <T strong size={26}>
        {k.form.title}
      </T>
      <T muted>
        {c.name} · {date(k.due)} ·{" "}
        {k.repeat ? "Every " + k.repeat + " days" : "One-off"}
      </T>
      {k.form.questions.map((q, i) => (
        <Card key={i}>
          <T strong>{q}</T>
          <T>{k.answers?.[i] || "Awaiting response"}</T>
        </Card>
      ))}
      {!k.answers ? (
        <Button
          title="Respond as client"
          onPress={() =>
            answer(k.form.questions, async (answers) => {
              const checks = c.checks.map((x) =>
                x === k ? { ...k, answers } : x,
              );
              if (k.repeat)
                checks.unshift({
                  id: uid(),
                  form: k.form,
                  repeat: k.repeat,
                  due: nextCheckDue(k.due, k.repeat),
                });
              await update({ ...c, checks });
              back();
            })
          }
        />
      ) : k.reply ? (
        <Card>
          <T strong>Coach response</T>
          <T>{k.reply}</T>
        </Card>
      ) : (
        <Button
          title="Reply as coach"
          onPress={() =>
            edit({
              title: "Coach response",
              fields: [{ key: "reply", label: "Reply", kind: "multi" }],
              save: (v) =>
                update({
                  ...c,
                  checks: c.checks.map((x) =>
                    x === k ? { ...k, reply: v.reply } : x,
                  ),
                }),
            })
          }
        />
      )}
    </>
  );
}
