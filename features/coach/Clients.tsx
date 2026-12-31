import React from "react";
import { Alert, View, Pressable } from "react-native";
import { DayPlan } from "./DayPlan";
import {
  T,
  Line,
  Card,
  Heading,
  PageTitle,
  Button,
  Row,
  Tabs,
  Input,
  usePalette,
  Field,
} from "./ui";
import { useCoach, useClient } from "./store";
import {
  Client,
  Goal,
  alerts,
  uid,
  newClient,
  nextCheckDue,
  shift,
  date,
  midnight,
  removeClient,
} from "./model";
import { PersonalHistory, Trend } from "./History";
import { SlotRow, useBooking } from "./Calendar";
import { useAssign } from "./Library";
const modes = ["In person", "Online", "Hybrid"];
export function Today() {
  const { w, open } = useCoach(),
    p = usePalette();
  const [now, tick] = React.useState(Date.now);
  React.useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const queue = w.clients
    .map((c) => ({ c, issues: alerts(c) }))
    .filter((x) => x.issues.length)
    .sort(
      (a, b) =>
        Number(b.issues.includes("Discomfort reported")) -
        Number(a.issues.includes("Discomfort reported")),
    );
  const slots = w.slots
    .filter(
      (s) => s.client && !s.cancelled && midnight(s.when) === midnight(now),
    )
    .sort((a, b) => a.when - b.when);
  const add = useNewClient(),
    self = w.clients.find((c) => c.id === "self")!;
  const active = w.clients.filter((c) => c.status === "Active");
  return (
    <>
      <PageTitle title="Today">
        <T muted size={15}>
          {new Date(now).toLocaleDateString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "long",
          })}
        </T>
      </PageTitle>
      <DayPlan slots={slots} now={now} />
      <Line wrap>
        {[
          [active.length, "active"],
          [slots.length, slots.length === 1 ? "session" : "sessions"],
          [queue.length, "to review"],
        ].map(([count, label], i) => (
          <Pressable
            accessibilityRole="button"
            key={label}
            onPress={() =>
              open(
                i === 1
                  ? { screen: "Calendar" }
                  : { screen: "Clients", id: i ? "Attention" : "Active" },
              )
            }
            style={({ pressed }) => ({
              flexGrow: 1,
              minHeight: 44,
              justifyContent: "center",
              alignItems: "center",
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <T color={p.green} size={15} strong>
              {count} {label}
            </T>
          </Pressable>
        ))}
      </Line>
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
      {!!queue.length && (
        <>
          <Heading
            title="Needs attention"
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
    </>
  );
}
function sectionFor(issues: string[]) {
  const first = issues[0] ?? "";
  if (/workout|Discomfort/.test(first)) return "Training";
  if (first.includes("Check")) return "Check-ins";
  return "Overview";
}
function useNewClient() {
  const { w, edit, open, save } = useCoach();
  return (source?: Client) => {
    // Use only the library definition. A client's answers and individual
    // modifications must never enter another intake.
    const questionnaire = w.forms.find((f) => f.id === source?.intake.id);

    edit({
      title: "New client",
      hint: source
        ? "Only coaching mode and the library questionnaire carry over. Enter a new name and focus. No invitation will be sent."
        : "Choose a questionnaire, complete it as the client, then review it as coach. This stays in your private workspace.",
      fields: [
        { key: "name", label: "Full name" },
        { key: "mode", label: "Coaching", choices: modes, value: source?.mode },
        { key: "focus", label: "Main focus" },
        {
          key: "form",
          label: "Intake questionnaire",
          choices: w.forms.map((f) => f.title),
          value: questionnaire?.title,
        },
      ],
      submit: "Create intake",
      save: async (v) => {
        if (
          w.clients.some((c) => c.name.toLowerCase() === v.name.toLowerCase())
        )
          throw Error("Use a distinct client name.");
        const c = newClient(
          v.name,
          v.mode,
          v.focus,
          w.forms.find((f) => f.title === v.form)!,
        );
        await save({ ...w, clients: [...w.clients, c] });
        open({ screen: "Intake", client: c.id, preview: true });
      },
    });
  };
}
export function Clients() {
  const { page, w, open, remember } = useCoach(),
    add = useNewClient();
  const filter = page.section ?? page.id ?? "All",
    text = page.query ?? "";
  const set = (section: string) => remember({ section }),
    search = (query: string) => remember({ query });
  const now = Date.now(),
    recent = shift(now, -7),
    term = text.trim().toLowerCase();
  const booked =
    filter === "Booked"
      ? new Set(
          w.slots
            .filter((s) => !s.cancelled && s.when > now)
            .map((s) => s.client),
        )
      : undefined;
  const clients = w.clients.filter(
    (c) =>
      (c.name + " " + c.focus).toLowerCase().includes(term) &&
      (filter === "Former") === (c.status === "Former") &&
      (["All", c.mode, c.status].includes(filter) ||
        (filter === "Attention" && alerts(c).length) ||
        booked?.has(c.id) ||
        (filter === "Recent" &&
          c.sessions.some((s) => s.completed && s.completed > recent))),
  );
  return (
    <>
      <PageTitle title="Clients">
        <Button title="Add client" icon="add" onPress={() => add()} />
      </PageTitle>
      <Input placeholder="Search name or focus" value={text} change={search} />
      <Tabs
        items={[
          "All",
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
      <T muted size={13}>
        {clients.length} {clients.length === 1 ? "client" : "clients"}
      </T>
      <Card>
        {clients.map((c) => (
          <Row
            key={c.id}
            avatar
            title={c.name}
            sub={alerts(c).join(" · ") || c.focus}
            right={
              c.id === "self" && c.status === "Active"
                ? "You"
                : c.status === "Active"
                  ? c.mode
                  : c.status
            }
            onPress={() =>
              open({
                screen: "Client",
                client: c.id,
                id: filter === "Attention" ? sectionFor(alerts(c)) : undefined,
              })
            }
          />
        ))}
        {!clients.length && (
          <>
            <T muted>
              {filter === "All" && !text
                ? "Add a client to start intake or open Former to reactivate a client."
                : "No clients match this search."}
            </T>
            {(filter !== "All" || text.length > 0) && (
              <Button
                secondary
                title="Clear filters"
                onPress={() => remember({ query: "", section: "All" })}
              />
            )}
          </>
        )}
      </Card>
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
export function Detail() {
  const c = useClient(),
    { page, open, edit, update, w, run, save, busy } = useCoach(),
    p = usePalette(),
    reuse = useNewClient(),
    assign = useAssign(),
    book = useBooking();
  const { remember } = useCoach();
  const tab = page.section ?? page.id ?? "Overview",
    set = (section: string) => remember({ section }),
    self = c.id === "self",
    active = c.status === "Active";
  const appointments = w.slots.filter((s) => s.client === c.id);
  const now = Date.now();
  const upcoming = appointments.filter((s) => !s.cancelled && s.when >= now);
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
      <T strong size={28}>
        {c.name}
      </T>
      {!!c.focus && <T muted>{c.focus}</T>}
      <T strong size={14} color={p.green}>
        {self ? "Your account · " : ""}
        {c.mode} · {c.status}
      </T>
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
          <Tabs
            items={["Overview", "Training", "Check-ins", "Bookings", "Notes"]}
            value={tab}
            select={set}
          />
          {tab === "Overview" && (
            <>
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
              {active && (
                <Button
                  title="Book session"
                  icon="calendar-outline"
                  secondary
                  onPress={() => book(c)}
                />
              )}
              {self ? (
                <PersonalHistory compact />
              ) : (
                <Trend
                  times={c.sessions.flatMap((s) =>
                    s.completed ? [s.completed] : [],
                  )}
                />
              )}
              <Goals />
              <Heading title="Client settings" />
              <Card>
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
              {self && <PersonalHistory />}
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
              {active && (
                <Button title="Book session" onPress={() => book(c)} />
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
