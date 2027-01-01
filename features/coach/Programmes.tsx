import React from "react";
import { ProgrammeTemplate, Session, midnight, shift, uid } from "./model";
import { useCoach } from "./store";
import { Button, Card, Field, Fill, Line, Row, T, usePalette } from "./ui";

export function Programmes({ query }: { query: string }) {
  const { w, edit, open, save, update, remember } = useCoach();
  const p = usePalette();
  const templates = w.programmes ?? [];
  const workouts = w.plans.filter((p) => p.exercises.length);
  const activeClients = w.clients.filter((c) => c.status === "Active");
  const clientChoices = activeClients.map((client, index) => ({
    client,
    label: client.name,
    index,
  }));
  const labels = new Set(clientChoices.map((choice) => choice.label));
  for (const choice of clientChoices) {
    if (activeClients.filter((c) => c.name === choice.label).length < 2)
      continue;
    let label = choice.label + " · " + (choice.index + 1);
    while (labels.has(label)) label += " ·";
    labels.add(label);
    choice.label = label;
  }
  let rest = "Rest day";
  while (workouts.some((p) => p.title === rest)) rest += " (off)";
  const matches = templates.filter((t) =>
    t.title.toLowerCase().includes(query.toLowerCase().trim()),
  );
  function configure(
    template?: ProgrammeTemplate,
    action: "Edit" | "Duplicate" | "Assign" = "Edit",
  ) {
    const assign = action === "Assign";
    const programmeId = action === "Edit" && template ? template.id : uid();
    const series = Array.from({ length: 7 }, () => uid());
    const fields: Field[] = assign
      ? [
          {
            key: "client",
            label: "Client",
            choices: clientChoices.map((choice) => choice.label),
          },
          {
            key: "when",
            label: "Start date · day 1",
            kind: "date",
            value: String(midnight()),
          },
        ]
      : [
          {
            key: "title",
            label: "Programme name",
            value: template
              ? template.title + (action === "Duplicate" ? " copy" : "")
              : "",
          },
        ];
    fields.push({
      key: "weeks",
      label: "Number of weeks (1–16)",
      kind: "number",
      value: String(template?.weeks ?? 4),
    });
    for (let i = 0; i < 7; i++)
      fields.push({
        key: String(i),
        label: "Day " + (i + 1),
        choices: [rest, ...workouts.map((p) => p.title)],
        value: workouts.find((p) => p.id === template?.days[i])?.title ?? rest,
      });
    edit({
      templateKey: assign
        ? undefined
        : "programme:" + action + ":" + (template?.id ?? ""),
      title: template ? action + " programme" : "New programme",
      hint: assign
        ? "Adjust the week for this client. Changes to a session can be repeated across later weeks."
        : "Build a repeating week from your workout library. Day 1 is the chosen start date.",
      fields,
      submit: assign ? "Schedule programme" : "Save programme",
      save: async (v) => {
        const days = Array.from(
          { length: 7 },
          (_, i) => workouts.find((p) => p.title === v[i])?.id ?? null,
        );
        if (!days.some(Boolean))
          throw Error("Choose a workout for at least one day.");
        const weeks = Number(v.weeks);
        if (!Number.isInteger(weeks) || weeks < 1 || weeks > 16)
          throw Error("Choose between 1 and 16 weeks.");
        if (assign && template) {
          const client = clientChoices.find(
            (choice) => choice.label === v.client,
          )?.client;
          if (
            !client ||
            !Number.isFinite(+v.when) ||
            Number(v.when) < midnight()
          )
            throw Error(
              "Choose an active client and a start date from today onwards.",
            );
          const sessions: Session[] = [];
          for (let week = 0; week < weeks; week++)
            days.forEach((id, i) => {
              const plan = workouts.find((p) => p.id === id);
              if (!plan) return;
              const when = shift(+v.when, 7 * week + i);
              if (
                client.sessions.some(
                  (s) =>
                    midnight(s.when) === midnight(when) &&
                    (s.programmeId
                      ? s.programmeId === template.id
                      : s.programme === template.title),
                )
              )
                throw Error(
                  "This programme is already scheduled for those dates.",
                );
              sessions.push({
                id: series[i] + "-" + week,
                seriesId: series[i],
                programmeId: template.id,
                when,
                plan: { ...plan, id: series[i] },
                programme: template.title,
              });
            });
          await update({
            ...client,
            sessions: [...sessions, ...client.sessions],
          });
          open({ screen: "Client", client: client.id, id: "Training" });
        } else {
          const id = programmeId;
          if (
            templates.some(
              (t) =>
                t.id !== id && t.title.toLowerCase() === v.title.toLowerCase(),
            )
          )
            throw Error("Choose a different programme name.");
          await save({
            ...w,
            programmes: [
              { id, title: v.title, days, weeks },
              ...templates.filter((t) => t.id !== id),
            ],
          });
        }
      },
    });
  }
  return (
    <>
      {workouts.length ? (
        <Button title="New programme" icon="add" onPress={() => configure()} />
      ) : (
        <>
          <T muted>Start with a workout that has at least one exercise.</T>
          <Button
            title="Open workouts"
            onPress={() => remember({ section: "Workouts", query: "" })}
          />
        </>
      )}
      {matches.map((t) => (
        <Card key={t.id}>
          <Row
            title={t.title}
            sub={
              t.weeks +
              (t.weeks === 1 ? " week · " : " weeks · ") +
              t.days.filter(Boolean).length * t.weeks +
              (t.days.filter(Boolean).length * t.weeks === 1
                ? " session"
                : " sessions")
            }
            icon="calendar-outline"
            onPress={() => configure(t)}
          />
          {t.days.map(
            (id, i) =>
              id && (
                <Line key={i}>
                  <T size={15} color={p.green} strong>
                    Day {i + 1}
                  </T>
                  <Fill>
                    <T>
                      {workouts.find((p) => p.id === id)?.title ??
                        "Choose another workout"}
                    </T>
                  </Fill>
                </Line>
              ),
          )}
          <Line wrap>
            <Button
              title="Assign"
              disabled={!workouts.length || !activeClients.length}
              onPress={() => configure(t, "Assign")}
            />
            <Button
              secondary
              title="Duplicate"
              onPress={() => configure(t, "Duplicate")}
            />
          </Line>
        </Card>
      ))}
      {!matches.length && !!workouts.length && (
        <T muted>
          {query.trim()
            ? "No matches. Try a shorter search."
            : "Combine workouts into a weekly schedule, then assign it for up to 16 weeks."}
        </T>
      )}
    </>
  );
}
