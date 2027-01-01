import { cardioExercise, validCardio } from "./cardio";
import React, { useState } from "react";
import { Alert, View, StyleSheet } from "react-native";
import {
  blankExercise,
  Client,
  date,
  Exercise,
  midnight,
  Plan,
  prescription,
  Questionnaire,
  Session,
  shift,
  uid,
} from "./model";
import { useClient, useCoach } from "./store";
import { CoachExercisePicker } from "./CoachExercisePicker";
import { setText, totals } from "./liveModel";
import { Programmes } from "./Programmes";
import { LinkPersonal } from "./History";
import {
  Button,
  Card,
  Field,
  Heading,
  Input,
  Line,
  Row,
  T,
  Tabs,
  usePalette,
  Values,
} from "./ui";

function unique(
  title: string,
  others: { title: string; id: string }[],
  id?: string,
) {
  if (
    others.some(
      (x) => x.id !== id && x.title.toLowerCase() === title.toLowerCase(),
    )
  )
    throw Error("That name is already in your library.");
}
function count(value: string, limit: number, label: string) {
  if (!Number.isInteger(+value) || +value < 1 || +value > limit)
    throw Error(label + " must be a whole number from 1 to " + limit + ".");
  return +value;
}
function useNew() {
  const { w, edit, save, open } = useCoach();
  function plan(source?: Plan, fromClient = false) {
    edit({
      title: source ? "Save a copy" : "New workout",
      templateKey: fromClient ? undefined : "workout:new:" + (source?.id ?? ""),
      hint: fromClient
        ? "Only exercise names, sets, reps and duration carry over. Check the names before sharing."
        : undefined,
      fields: [
        {
          key: "title",
          label: "Template name",
          value: source && !fromClient ? source.title + " copy" : "",
        },
        {
          key: "minutes",
          label: "Minutes",
          kind: "number",
          value: source?.minutes ?? "45",
        },
      ],
      submit: "Create template",
      save: async (v) => {
        unique(v.title, w.plans);
        count(v.minutes, 1440, "Duration");
        const copy: Plan =
          source && !fromClient
            ? { ...source, id: uid(), title: v.title, minutes: v.minutes }
            : {
                id: uid(),
                title: v.title,
                minutes: v.minutes,
                purpose: "",
                warmup: "",
                notes: "",
                finish: "",
                exercises:
                  source?.exercises.map(
                    ({ name, sets, reps, logging, cardioTarget }) => ({
                      ...blankExercise(),
                      name,
                      sets,
                      logging,
                      cardioTarget,
                      reps,
                    }),
                  ) ?? [],
              };
        await save({ ...w, plans: [copy, ...w.plans] });
        open({ screen: "Programme", id: copy.id });
      },
    });
  }
  function form(source?: Questionnaire) {
    edit({
      title: source ? "Duplicate form" : "New form",
      templateKey: "form:new:" + (source?.id ?? ""),
      fields: [
        {
          key: "title",
          label: "Form name",
          value: source ? source.title + " copy" : "",
        },
        ...(source
          ? []
          : [
              { key: "first", label: "First question" },
              {
                key: "response",
                label: "Response",
                choices: ["Required", "Optional"],
              },
            ]),
      ],
      submit: "Create form",
      save: async (v) => {
        unique(v.title, w.forms);
        const copy = {
          id: uid(),
          title: v.title,
          questions: source?.questions ?? [
            question(v.first, v.response === "Required"),
          ],
        };
        await save({ ...w, forms: [...w.forms, copy] });
        open({ screen: "Form", id: copy.id });
      },
    });
  }
  return { plan, form };
}

export function Library() {
  const { w, open, page, remember } = useCoach(),
    create = useNew();
  const tab = page.section ?? "Workouts",
    query = page.query ?? "",
    setQuery = (query: string) => remember({ query });
  const workouts = tab === "Workouts";
  const lookup = query.trim().toLowerCase();
  const matches = (workouts ? w.plans : w.forms).filter(
    (item) =>
      item.title.toLowerCase().includes(lookup) ||
      ("exercises" in item
        ? item.exercises.some((e) => e.name.toLowerCase().includes(lookup))
        : item.questions.some((q) => q.toLowerCase().includes(lookup))),
  );
  return (
    <>
      <Tabs
        items={["Workouts", "Programmes", "Forms"]}
        value={tab}
        select={(s) => {
          remember({ section: s, query: "" });
        }}
      />
      <Input
        placeholder={
          workouts
            ? "Search workouts or exercises"
            : tab === "Forms"
              ? "Search forms or questions"
              : "Search programmes"
        }
        value={query}
        change={setQuery}
      />
      {tab === "Programmes" ? (
        <Programmes query={query} />
      ) : (
        <>
          <Button
            icon="add"
            title={workouts ? "New workout" : "New form"}
            onPress={() => (workouts ? create.plan() : create.form())}
          />
          {matches.length ? (
            <Card>
              {matches.map((item) => {
                if ("exercises" in item) {
                  const names = item.exercises.map((e) => e.name);
                  const selected = lookup
                    ? names.find((n) => n.toLowerCase().includes(lookup))
                    : undefined;
                  return (
                    <Row
                      key={item.id}
                      title={item.title}
                      sub={
                        names.length
                          ? [
                              item.minutes + " min",
                              names.length +
                                (names.length === 1
                                  ? " exercise"
                                  : " exercises"),
                              selected ?? item.purpose,
                            ]
                              .filter(Boolean)
                              .join(" · ")
                          : "Add the first exercise to assign this workout"
                      }
                      icon="barbell-outline"
                      onPress={() => open({ screen: "Programme", id: item.id })}
                    />
                  );
                }
                return (
                  <Row
                    key={item.id}
                    title={item.title}
                    icon="document-text-outline"
                    sub={
                      item.questions.length +
                      (item.questions.length === 1
                        ? " question"
                        : " questions") +
                      " · " +
                      item.questions.filter((q) => q.endsWith("*")).length +
                      " required"
                    }
                    onPress={() => open({ screen: "Form", id: item.id })}
                  />
                );
              })}
            </Card>
          ) : (
            <T muted>
              {lookup
                ? "No matches. Try a shorter search."
                : workouts
                  ? "Create a workout to schedule it for a client."
                  : "Create a form for intake or weekly check-ins."}
            </T>
          )}
          {!!matches.length && (
            <T muted size={14}>
              Edits to templates apply to future assignments only.
            </T>
          )}
        </>
      )}
    </>
  );
}

function details(plan: Plan): Field[] {
  return [
    { key: "title", label: "Workout name", value: plan.title },
    {
      key: "minutes",
      label: "Estimated minutes",
      value: plan.minutes,
      kind: "number",
    },
    ...(["purpose", "warmup", "notes", "finish"] as const).map((key, i) => ({
      key,
      label: ["Purpose", "Warm-up", "Workout notes", "Completion instructions"][
        i
      ],
      value: plan[key],
      kind: "multi" as const,
      optional: true,
    })),
  ];
}
const extra = {
  tempo: "Tempo",
  rest: "Rest",
  cues: "Technique cues and notes",
  alternative: "Alternative exercise",
  progression: "Progression",
};
const basics = {
  name: "Exercise name",
  sets: "Sets",
  reps: "Reps, range or time",
  weight: "Weight with unit",
  effort: "RPE or RIR",
};
const keys = <T extends object>(obj: T) => Object.keys(obj) as (keyof T)[];
function exerciseFields(e: Exercise, prefix = ""): Field[] {
  const advanced = prefix + "advanced";
  const cardio = (v: Values) => v[prefix + "logging"] === "Cardio";
  return [
    {
      key: prefix + "logging",
      label: "Logging",
      choices: ["Strength", "Cardio"],
      value: cardioExercise(e) ? "Cardio" : "Strength",
    },
    ...keys(basics).map((k) => ({
      key: prefix + k,
      label: basics[k],
      show: (v: Values) => !cardio(v) || !["reps", "weight"].includes(k),
      value: e[k],
      optional: k === "weight" || k === "effort",
      kind: k === "sets" ? ("number" as const) : undefined,
    })),
    ...(["distance", "minutes", "seconds"] as const).map((k) => ({
      key: prefix + "cardio-" + k,
      label: {
        distance: "Distance per set (km)",
        minutes: "Minutes per set",
        seconds: "Seconds per set",
      }[k],
      optional: true,
      kind: "number" as const,
      value: e.cardioTarget?.[k],
      show: cardio,
    })),
    {
      key: advanced,
      label: keys(extra).some((k) => e[k])
        ? "Prescription · includes advanced details"
        : "Prescription",
      choices: ["Simple", "Advanced"],
      value: "Simple",
    },
    ...keys(extra).map((k) => ({
      key: prefix + k,
      label: extra[k],
      value: e[k],
      optional: true,
      show: (v: Values) => v[advanced] === "Advanced",
    })),
  ];
}
function exercise(v: Values, prefix = "", original?: Exercise) {
  const e = blankExercise();
  for (const k of [...keys(basics), ...keys(extra)]) e[k] = v[prefix + k];
  count(e.sets, 100, "Sets");
  const result = original?.name === e.name ? { ...original, ...e } : e;
  result.logging = v[prefix + "logging"] === "Cardio" ? "cardio" : "strength";
  delete result.cardioTarget;
  if (result.logging === "cardio") {
    result.weight = "";
    result.reps = "";
    const target = {
      distance: (v[prefix + "cardio-distance"] || "").replace(",", "."),
      minutes: v[prefix + "cardio-minutes"] || "",
      seconds: v[prefix + "cardio-seconds"] || "",
    };
    if (target.distance || target.minutes || target.seconds) {
      if (!validCardio(target))
        throw Error(
          "Check the target distance and duration for " +
            e.name +
            ". Use 0–59 for seconds.",
        );
      result.cardioTarget = target;
    }
  }
  return result;
}
function Prescription({ item: e }: { item: Exercise }) {
  return (
    <>
      <T strong>{prescription(e)}</T>
      {keys(extra).map((k) =>
        e[k] ? (
          <T key={k} muted size={14}>
            {extra[k]} · {e[k]}
          </T>
        ) : null,
      )}
    </>
  );
}
function Notes({ plan }: { plan: Plan }) {
  return (
    <Card>
      <T strong>
        {plan.minutes} min{plan.purpose ? "  ·  " + plan.purpose : ""}
      </T>
      {!!plan.warmup && <T muted>Warm-up · {plan.warmup}</T>}
      {!!plan.notes && <T>{plan.notes}</T>}
      {!!plan.finish && <T muted>Finish · {plan.finish}</T>}
    </Card>
  );
}
function reorder<T>(items: T[], from: number, to: number) {
  const copy = [...items];
  copy.splice(to, 0, ...copy.splice(from, 1));
  return copy;
}
function Order({
  index,
  length,
  onMove,
  onRemove,
}: {
  index: number;
  length: number;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  return (
    <Line wrap>
      {index > 0 && (
        <Button
          secondary
          title="Up"
          icon="arrow-up"
          onPress={() => onMove(index - 1)}
        />
      )}
      {index < length - 1 && (
        <Button
          secondary
          title="Down"
          icon="arrow-down"
          onPress={() => onMove(index + 1)}
        />
      )}
      {length > 1 && (
        <Button
          secondary
          title="Remove"
          onPress={() =>
            Alert.alert(
              "Remove this item?",
              "Existing assignments will stay as they are.",
              [
                { text: "Cancel", style: "cancel" },
                { text: "Remove", style: "destructive", onPress: onRemove },
              ],
            )
          }
        />
      )}
    </Line>
  );
}

export function useAssign() {
  const { w, edit, update, open } = useCoach();
  return (client: Client, source?: Plan) => {
    if (client.status !== "Active") return;
    const plans = (source ? [source] : w.plans).filter(
      (p) => p.exercises.length,
    );
    if (!plans.length) {
      Alert.alert(
        "No workouts ready",
        "Add an exercise to a workout in Library first.",
      );
      return;
    }
    const fields: Field[] = [
      { key: "template", label: "Workout", choices: plans.map((p) => p.title) },
      {
        key: "when",
        label: "First session",
        kind: "date",
        value: String(midnight()),
      },
      {
        key: "weeks",
        label: "Number of weeks (1–16)",
        value: "1",
        kind: "number",
      },
      {
        key: "notes",
        label: "Extra instructions for " + client.name,
        optional: true,
        kind: "multi",
      },
      { key: "mode", label: "Exercises", choices: ["As planned", "Customise"] },
    ];
    plans.forEach((plan, i) =>
      plan.exercises.forEach((item, j) => {
        for (const f of exerciseFields(item, i + "-" + j + "-")) {
          fields.push({
            ...f,
            label: f.key.endsWith("-name") ? j + 1 + " · " + f.label : f.label,
            show: (v) =>
              v.template === plan.title &&
              v.mode === "Customise" &&
              (!f.show || f.show(v)),
          });
        }
      }),
    );
    const seriesId = uid();
    const ids = Array.from({ length: 16 }, () => uid());
    edit({
      title: "Assign to " + client.name,
      hint: "Schedule one workout per week. Changes stay with this client.",
      fields,
      submit: "Assign workout",
      save: async (v) => {
        const weeks = count(v.weeks, 16, "Weeks");
        if (!Number.isFinite(+v.when) || +v.when < midnight())
          throw Error("Select today or a future date.");
        const index = plans.findIndex((x) => x.title === v.template),
          base = plans[index];
        if (!base) throw Error("Choose a workout.");
        const plan = {
          ...base,
          id: seriesId,
          notes: [base.notes, v.notes].filter(Boolean).join("\n"),
          exercises:
            v.mode === "Customise"
              ? base.exercises.map((item, j) =>
                  exercise(v, index + "-" + j + "-", item),
                )
              : base.exercises,
        };
        const sessions = Array.from({ length: weeks }, (_, i) => ({
          id: ids[i],
          seriesId,
          when: shift(+v.when, i * 7),
          plan,
        }));
        const duplicate = sessions.find((next) =>
          client.sessions.some(
            (s) =>
              midnight(s.when) === midnight(next.when) &&
              s.plan.title === plan.title,
          ),
        );
        if (duplicate)
          throw Error(
            plan.title +
              " is already scheduled on " +
              date(duplicate.when) +
              ". Choose a different start date.",
          );
        await update({
          ...client,
          sessions: [...sessions, ...client.sessions],
        });
        open({ screen: "Workout", id: sessions[0].id, client: client.id });
      },
    });
  };
}

export function Programme() {
  const { w, page, run, edit, save } = useCoach(),
    create = useNew(),
    assign = useAssign();
  const plan = w.plans.find((p) => p.id === page.id)!;
  const [picking, setPicking] = useState(false);
  const [organise, setOrganise] = useState(false),
    [choose, setChoose] = useState(false),
    [search, setSearch] = useState("");
  const clients = w.clients.filter(
    (c) =>
      c.status === "Active" &&
      c.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const change = (next: Plan) =>
    save({ ...w, plans: w.plans.map((p) => (p.id === plan.id ? next : p)) });
  const replace = (exercises: Exercise[]) => change({ ...plan, exercises });
  function editDetails() {
    edit({
      title: "Workout details",
      templateKey: "workout:" + plan.id,
      fields: details(plan),
      save: async (v) => {
        unique(v.title, w.plans, plan.id);
        count(v.minutes, 1440, "Minutes");
        await change({ ...plan, ...v });
      },
    });
  }
  function editExercise(index: number) {
    const existing = plan.exercises[index];
    edit({
      title: existing ? "Edit exercise" : "Add exercise",
      templateKey: "exercise:" + plan.id + ":" + index,
      fields: exerciseFields(existing ?? blankExercise()),
      save: (v) => {
        const exercises = [...plan.exercises];
        exercises[index] = exercise(v, "", existing);
        return replace(exercises);
      },
    });
  }
  return (
    <>
      <T strong size={28}>
        {plan.title}
      </T>
      <Line wrap>
        <Button
          title={choose ? "Close clients" : "Assign"}
          icon="person-add-outline"
          disabled={!plan.exercises.length}
          onPress={() => setChoose(!choose)}
        />
        <Button
          secondary
          title="Duplicate"
          icon="copy-outline"
          onPress={() => create.plan(plan)}
        />
      </Line>
      {choose && (
        <Card>
          <Input
            placeholder="Search active clients"
            value={search}
            change={setSearch}
          />
          {!clients.length && (
            <T muted>No active clients match. Try a different name.</T>
          )}
          {clients.map((c) => (
            <Row
              key={c.id}
              avatar
              title={c.name}
              sub={c.id === "self" ? "You" : c.mode}
              onPress={() => assign(c, plan)}
            />
          ))}
        </Card>
      )}
      <Heading title="Instructions" action="Edit" onPress={editDetails} />
      <Notes plan={plan} />
      <Heading
        title={"Exercises · " + plan.exercises.length}
        action={
          plan.exercises.length > 1
            ? organise
              ? "Done"
              : "Organise"
            : undefined
        }
        onPress={() => setOrganise(!organise)}
      />
      {plan.exercises.length ? (
        <Card>
          {plan.exercises.map((e, i) => (
            <View key={i} style={{ gap: 6 }}>
              <Row
                title={i + 1 + "  ·  " + e.name}
                sub={prescription(e)}
                onPress={() => editExercise(i)}
              />
              {organise && (
                <Order
                  index={i}
                  length={plan.exercises.length}
                  onMove={(to) => run(replace(reorder(plan.exercises, i, to)))}
                  onRemove={() =>
                    run(replace(plan.exercises.filter((_, n) => n !== i)))
                  }
                />
              )}
            </View>
          ))}
        </Card>
      ) : (
        <T muted>Add an exercise before assigning this workout.</T>
      )}
      <Button
        title="Add exercise"
        secondary={!!plan.exercises.length}
        icon="add"
        onPress={() => setPicking(true)}
      />
      {picking && (
        <CoachExercisePicker
          existing={plan.exercises}
          onClose={() => setPicking(false)}
          onAdd={async (items) => {
            await replace([...plan.exercises, ...items]);
            setPicking(false);
          }}
        />
      )}
    </>
  );
}

const feedback = [
  "About right",
  "Too easy",
  "Too difficult",
  "Discomfort",
  "Substituted",
  "Could not complete",
  "Skipped",
];
export function Workout() {
  const { page, update, edit, run, busy, open } = useCoach(),
    client = useClient(),
    p = usePalette(),
    create = useNew(),
    assign = useAssign();
  const [changesOnly, setChangesOnly] = useState(false);
  const session = client.sessions.find((s) => s.id === page.id);
  if (!session)
    return (
      <T muted>
        This session is unavailable. Return to Training and select a different
        workout.
      </T>
    );
  const { plan, results, completed, reviewed } = session;
  const change = (next: Session) =>
    update({
      ...client,
      sessions: client.sessions.map((s) => (s.id === session.id ? next : s)),
    });
  const changed = (i: number) =>
    results &&
    (!results[i] ||
      (results[i].feedback !== "From Personal" &&
        (results[i].actual !== prescription(plan.exercises[i]) ||
          results[i].feedback !== "About right")));
  const changes = plan.exercises.filter((_, i) => changed(i)).length;
  const record = () => {
    const fields: Field[] = plan.exercises.flatMap((e, i): Field[] => [
      { key: "feedback" + i, label: i + 1 + " · " + e.name, choices: feedback },
      {
        key: "actual" + i,
        label: "Actual result · target " + prescription(e),
        value: prescription(e),
        kind: "multi",
        show: (v) => v["feedback" + i] !== "Skipped",
      },
    ]);
    fields.push({
      key: "note",
      label: "Message to coach",
      optional: true,
      kind: "multi",
    });
    edit({
      title: "Log as client",
      hint: "Check the prefilled targets and enter your actual sets, reps, load and effort. This saves to Coach only.",
      fields,
      submit: "Submit results",
      save: async (v) => {
        const results = plan.exercises.map((e, i) => {
          const feedback = v["feedback" + i],
            actual = feedback === "Skipped" ? "Skipped" : v["actual" + i];
          if (
            ["Substituted", "Could not complete"].includes(feedback) &&
            actual === prescription(e)
          )
            throw Error("Describe what you completed for " + e.name + ".");
          return { feedback, actual };
        });
        await change({
          ...session,
          completed: Date.now(),
          results,
          note: v.note,
          reviewed: false,
        });
      },
    });
  };
  const adjust = () => {
    // A single-session edit creates a new plan version. Later series edits
    // must leave these individual overrides and all prior results untouched.
    const following = client.sessions.filter(
      (s) =>
        session.seriesId &&
        s.seriesId === session.seriesId &&
        s.when > session.when &&
        !s.completed &&
        s.plan.id === plan.id,
    );
    const shared = "This and " + following.length + " later";
    const version = uid();
    edit({
      title: "Edit this session",
      hint: following.length
        ? "Apply changes to this session or include later repeats with the same plan. Completed sessions and individual edits stay unchanged."
        : "Changes apply to this session only.",
      fields: [
        ...(following.length
          ? [
              {
                key: "scope",
                label: "Apply to",
                choices: ["This session", shared],
              },
            ]
          : []),
        {
          key: "when",
          label: "Session date",
          kind: "date",
          value: String(session.when),
          show: (v) => v.scope !== shared,
        },
        ...details(plan),
        ...plan.exercises.flatMap((e, i) => exerciseFields(e, i + "-")),
      ],
      submit: "Save workout",
      save: async (v) => {
        count(v.minutes, 1440, "Minutes");
        const { title, minutes, purpose, warmup, notes, finish } = v;
        const nextPlan: Plan = {
          id: version,
          title,
          minutes,
          purpose,
          warmup,
          notes,
          finish,
          exercises: plan.exercises.map((item, i) =>
            exercise(v, i + "-", item),
          ),
        };
        const bulk = v.scope === shared;
        const when = bulk ? session.when : +v.when;
        if (
          !Number.isFinite(when) ||
          (when !== session.when && when < midnight())
        )
          throw Error("Choose a date from today onwards.");
        const affected = bulk ? [session, ...following] : [session];
        const dates = new Set(
          affected.map((s) => midnight(s.id === session.id ? when : s.when)),
        );
        if (
          (when !== session.when || title !== plan.title) &&
          client.sessions.some(
            (s) =>
              !affected.includes(s) &&
              s.plan.title === title &&
              dates.has(midnight(s.when)),
          )
        )
          throw Error("Already scheduled on that day. Choose another date.");
        await update({
          ...client,
          sessions: client.sessions.map((s) => {
            if (s.id === session.id) return { ...s, when, plan: nextPlan };
            if (bulk && following.includes(s)) return { ...s, plan: nextPlan };
            return s;
          }),
        });
      },
    });
  };
  return (
    <>
      <T strong size={28}>
        {plan.title}
      </T>
      <T muted>
        {[client.name, session.programme, date(session.when)]
          .filter(Boolean)
          .join(" · ")}
      </T>
      {completed ? (
        <Card>
          <T strong color={p.green}>
            {reviewed ? "Reviewed" : "Ready to review"} ·{" "}
            {date(completed, true)}
          </T>
          <T>
            {session.live
              ? "Attended · " +
                Math.floor(session.live.seconds / 60) +
                " min " +
                (session.live.seconds % 60) +
                " sec · " +
                totals(session.live.exercises).done +
                " sets"
              : changes
                ? changes +
                  (changes === 1 ? " exercise" : " exercises") +
                  " with changes or feedback"
                : session.historyId
                  ? "Linked results · compare the recorded sets below"
                  : "All exercises as planned"}
          </T>
          {results?.some((r) => r.feedback === "Discomfort") && (
            <T color={p.warn} strong>
              Discomfort reported
            </T>
          )}
          {!!session.note && <T>“{session.note}”</T>}
          {client.id === "self" && <LinkPersonal session={session} />}
        </Card>
      ) : (
        client.status === "Active" && (
          <>
            {client.id === "self" && <LinkPersonal session={session} />}
            <Button
              title="Start session"
              icon="play"
              onPress={() =>
                open({
                  screen: "Live",
                  client: client.id,
                  assignment: session.id,
                })
              }
            />
            <Button
              secondary
              title="Log as client"
              icon="barbell-outline"
              onPress={record}
            />
            <Button secondary title="Edit this session" onPress={adjust} />
          </>
        )
      )}
      {!completed && <Notes plan={plan} />}
      <Heading
        title={completed ? "Session review" : "Exercises"}
        action={
          !session.live && changes && changes < plan.exercises.length
            ? changesOnly
              ? "Show all"
              : "Changes only"
            : undefined
        }
        onPress={() => setChangesOnly((v) => !v)}
      />
      <Card>
        {session.live
          ? session.live.exercises.map(({ target, sets, note }, i) => (
              <View key={i} style={{ gap: 5 }}>
                <T strong size={18}>
                  {i + 1} · {target.name}
                </T>
                {i >= plan.exercises.length ? (
                  <T color={p.green} size={14}>
                    Added during session
                  </T>
                ) : (
                  <T muted size={14}>
                    Target · {prescription(target)}
                  </T>
                )}
                <T>{sets.map(setText).join(" · ") || "Skipped"}</T>
                {!!note && <T muted>{note}</T>}
              </View>
            ))
          : plan.exercises.map((e, i) => {
              if (changesOnly && !changed(i)) return null;
              const result = results?.[i];
              return (
                <View
                  key={i}
                  style={{
                    gap: 6,
                    paddingTop: i && !changesOnly ? 14 : 0,
                    borderColor: p.line,
                    borderTopWidth:
                      i && !changesOnly ? StyleSheet.hairlineWidth : 0,
                  }}
                >
                  <T strong size={18}>
                    {i + 1} · {e.name}
                  </T>
                  {completed ? (
                    <>
                      <T size={15} muted>
                        Target · {prescription(e)}
                      </T>
                      {result ? (
                        <>
                          <T strong>{result.actual}</T>
                          <T size={15} color={changed(i) ? p.warn : p.sub}>
                            {result.feedback}
                            {!session.historyId &&
                            result.actual !== prescription(e) &&
                            result.feedback !== "Skipped"
                              ? " · Changed"
                              : ""}
                          </T>
                        </>
                      ) : (
                        <T color={p.warn}>No result recorded</T>
                      )}
                    </>
                  ) : (
                    <Prescription item={e} />
                  )}
                </View>
              );
            })}
      </Card>
      {!!completed && !reviewed && (
        <Button
          title="Mark reviewed"
          icon="checkmark"
          disabled={busy}
          onPress={() => run(change({ ...session, reviewed: true }))}
        />
      )}
      {!!completed && (
        <>
          <Heading title="Original instructions" />
          <Notes plan={plan} />
        </>
      )}
      {client.status === "Active" && (
        <Button
          secondary
          title="Repeat for this client"
          onPress={() => assign(client, plan)}
        />
      )}
      <Button
        title="Save as library template"
        secondary
        onPress={() => create.plan(plan, true)}
      />
    </>
  );
}

function question(text: string, required: boolean) {
  const clean = text.replace(/[\s*]+$/, "");
  if (!clean) throw Error("Enter a question.");
  return clean + (required ? " *" : "");
}
export function FormBuilder() {
  const { w, page, edit, save, run } = useCoach(),
    create = useNew(),
    form = w.forms.find((f) => f.id === page.id)!;
  const [organise, setOrganise] = useState(false);
  const change = (questions: string[], title = form.title) =>
    save({
      ...w,
      forms: w.forms.map((f) =>
        f.id === form.id ? { ...form, title, questions } : f,
      ),
    });
  function editQuestion(i: number) {
    const current = form.questions[i];
    edit({
      title: current ? "Edit question" : "Add question",
      templateKey: "question:" + form.id + ":" + i,
      fields: [
        {
          key: "text",
          label: "Question",
          kind: "multi",
          value: current?.replace(/\s*\*$/, ""),
        },
        {
          key: "required",
          label: "Response",
          choices: ["Required", "Optional"],
          value: !current || current.endsWith("*") ? "Required" : "Optional",
        },
      ],
      save: async (v) => {
        const questions = [...form.questions];
        questions[i] = question(v.text, v.required === "Required");
        await change(questions);
      },
    });
  }
  return (
    <>
      <T strong size={28}>
        {form.title}
      </T>
      <Line wrap>
        <Button
          title="Rename"
          secondary
          onPress={() =>
            edit({
              title: "Rename form",
              templateKey: "form:" + form.id,
              fields: [{ key: "title", label: "Name", value: form.title }],
              save: async (v) => {
                unique(v.title, w.forms, form.id);
                await change(form.questions, v.title);
              },
            })
          }
        />
        <Button
          title="Duplicate"
          secondary
          icon="copy-outline"
          onPress={() => create.form(form)}
        />
      </Line>
      <T muted>
        Use this form for intake or a check-in. Existing responses keep their
        original questions.
      </T>
      <Heading
        title={"Questions · " + form.questions.length}
        action={
          form.questions.length > 1
            ? organise
              ? "Done"
              : "Organise"
            : undefined
        }
        onPress={() => setOrganise(!organise)}
      />
      <Card>
        {form.questions.map((q, i) => (
          <View key={i}>
            <Row
              title={i + 1 + "  ·  " + q.replace(/\s*\*$/, "")}
              sub={q.endsWith("*") ? "Required" : "Optional"}
              onPress={() => editQuestion(i)}
            />
            {organise && (
              <Order
                index={i}
                length={form.questions.length}
                onMove={(to) => run(change(reorder(form.questions, i, to)))}
                onRemove={() =>
                  run(change(form.questions.filter((_, n) => n !== i)))
                }
              />
            )}
          </View>
        ))}
      </Card>
      <Button
        title="Add question"
        icon="add"
        onPress={() => editQuestion(form.questions.length)}
      />
    </>
  );
}
