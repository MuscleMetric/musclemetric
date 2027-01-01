import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { feedback } from "./feedback";
import {
  date,
  midnight,
  prescription,
  type Client,
  type Session,
  type Slot,
} from "./model";
import { useCoach } from "./store";
import { setText } from "./liveModel";
import { Button, Card, Fill, Line, Row, T, usePalette } from "./ui";

function Disclosure({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const p = usePalette();
  const [expanded, show] = React.useState(false);
  return (
    <View
      style={{
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: p.line,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded }}
        onPress={() => {
          feedback("selection");
          show(!expanded);
        }}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: "center",
          opacity: pressed ? 0.65 : 1,
        })}
      >
        <Line>
          <Fill>
            <T strong size={15} color={p.green}>
              {title}
            </T>
          </Fill>
          <Ionicons
            name={expanded ? "chevron-up" : "chevron-down"}
            size={18}
            color={p.green}
          />
        </Line>
      </Pressable>
      {expanded && <View style={{ gap: 12 }}>{children}</View>}
    </View>
  );
}

function ClientBrief({ client }: { client: Client }) {
  const p = usePalette();
  const { open } = useCoach();
  const goal = client.goals.find((g) => g.status === "Active");
  const note = client.notes[0];
  if (!client.focus && !goal && !note) return null;
  // Notes created by Coach prefix the body with a local date and time.
  // Legacy notes may contain arbitrary line breaks and no timestamp.
  const stamp = note?.match(/^([^\n]+ · \d\d:\d\d)\n/);
  return (
    <Card>
      {!!client.focus && (
        <View style={{ gap: 3 }}>
          <T strong size={14} color={p.green}>
            Client focus
          </T>
          <T>{client.focus}</T>
        </View>
      )}
      {goal && (
        <View style={{ gap: 3 }}>
          <T strong size={14} color={p.green}>
            Active goal
          </T>
          <T>{goal.title}</T>
          <T muted size={15}>
            Current {goal.value} · Target {goal.target} {goal.unit}
          </T>
        </View>
      )}
      {!!note && (
        <Pressable
          accessibilityRole="button"
          accessibilityHint="Open all private notes"
          style={({ pressed }) => ({
            gap: 4,
            minHeight: 44,
            opacity: pressed ? 0.65 : 1,
          })}
          onPress={() =>
            open({ screen: "Client", client: client.id, id: "Notes" })
          }
        >
          <Line>
            <Fill>
              <T size={14} strong color={p.green}>
                Private coach note
              </T>
            </Fill>
            <Ionicons name="chevron-forward" size={16} color={p.sub} />
          </Line>
          <T>{stamp ? note.slice(stamp[0].length) : note}</T>
          {!!stamp && (
            <T size={13} muted>
              {stamp[1]}
            </T>
          )}
        </Pressable>
      )}
    </Card>
  );
}

function LastWorkout({
  previous,
  clientId,
}: {
  previous: Session;
  clientId: string;
}) {
  const { open } = useCoach();
  const p = usePalette();
  const rows = previous.live
    ? previous.live.exercises.map((e) => ({
        name: e.target.name,
        actual: e.sets.map(setText).join(" · ") || "Skipped",
        note: e.note,
      }))
    : previous.results?.map((r, i) => ({
        name: previous.plan.exercises[i]?.name,
        actual: r.actual,
        note: r.feedback,
      }));
  const flagged = previous.results
    ?.flatMap((r, i) =>
      r.feedback === "Discomfort" ? [previous.plan.exercises[i]?.name] : [],
    )
    .filter(Boolean);
  return (
    <Card>
      <T strong size={14} color={p.green}>
        Last workout
      </T>
      <Row
        title={previous.plan.title}
        sub={date(previous.completed!, true)}
        icon="barbell-outline"
        onPress={() =>
          open({ screen: "Workout", id: previous.id, client: clientId })
        }
      />
      {!!flagged?.length && (
        <T strong size={15} color={p.warn}>
          Discomfort reported · {flagged.join(", ")}
        </T>
      )}
      {!!rows?.length && (
        <Disclosure title="Previous results">
          {rows.map((row, i) => (
            <View key={i} style={{ gap: 3 }}>
              <T strong size={16}>
                {row.name}
              </T>
              <T>{row.actual}</T>
              {!!row.note && (
                <T muted size={15}>
                  {row.note}
                </T>
              )}
            </View>
          ))}
          {!!previous.note && <T muted>{previous.note}</T>}
        </Disclosure>
      )}
    </Card>
  );
}

export function SessionPrep({ client, slot }: { client: Client; slot: Slot }) {
  const { open, busy, liveSlotId } = useCoach();
  const pending = client.sessions
    .filter((s) => !s.completed)
    .sort(
      (a, b) => Math.abs(a.when - slot.when) - Math.abs(b.when - slot.when),
    );
  const sameDay = pending.find((s) => midnight(s.when) === midnight(slot.when));
  const [selection, setSelection] = React.useState<string | null>(
    sameDay?.id ?? null,
  );
  const [choosing, choose] = React.useState(false);
  const [limit, show] = React.useState(6);
  const assignment = pending.find((s) => s.id === selection);
  const previous = client.sessions
    .filter((s) => s.completed)
    .sort((a, b) => b.completed! - a.completed!)[0];
  const resume = slot.id === liveSlotId;
  const plan = assignment?.plan;
  function select(id: string | null) {
    feedback("selection");
    setSelection(id);
    choose(false);
  }
  return (
    <>
      <Card>
        {choosing && !resume ? (
          <>
            <T strong>Choose workout</T>
            <Row
              title="Quick Start"
              sub="Build a workout as you go"
              right={!assignment ? "Selected" : undefined}
              onPress={() => select(null)}
            />
            {pending.slice(0, limit).map((item) => (
              <Row
                key={item.id}
                title={item.plan.title}
                sub={[date(item.when), item.programme]
                  .filter(Boolean)
                  .join(" · ")}
                right={item.id === selection ? "Selected" : undefined}
                onPress={() => select(item.id)}
              />
            ))}
            {pending.length > limit && (
              <Button
                secondary
                title="More workouts"
                onPress={() => show(limit + 6)}
              />
            )}
            <Button
              secondary
              title="Keep selection"
              onPress={() => choose(false)}
            />
          </>
        ) : (
          <>
            {!resume && (
              <Row
                title={plan?.title ?? "Quick Start"}
                icon={plan ? "barbell-outline" : "flash-outline"}
                sub={
                  plan
                    ? [
                        assignment && date(assignment.when),
                        plan.exercises.length +
                          (plan.exercises.length === 1
                            ? " exercise"
                            : " exercises"),
                        plan.minutes && plan.minutes + " min",
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : "Add exercises and sets as you go."
                }
                right={pending.length ? "Change" : undefined}
                onPress={pending.length ? () => choose(true) : undefined}
              />
            )}
            <Button
              title={resume ? "Resume session" : "Start session"}
              icon="play"
              disabled={busy}
              onPress={() =>
                open({
                  screen: "Live",
                  client: client.id,
                  id: slot.id,
                  assignment: assignment?.id,
                })
              }
            />
            {!resume && !!plan?.notes && <T muted>{plan.notes}</T>}
            {!resume && !!plan?.exercises.length && (
              <Disclosure key={assignment?.id} title="Planned exercises">
                {plan.exercises.map((e, i) => (
                  <View key={i} style={{ gap: 3 }}>
                    <T strong size={16}>
                      {e.name}
                    </T>
                    <T muted size={15}>
                      {prescription(e)}
                    </T>
                  </View>
                ))}
              </Disclosure>
            )}
          </>
        )}
      </Card>
      <ClientBrief client={client} />
      {previous && (
        <LastWorkout
          key={previous.id}
          previous={previous}
          clientId={client.id}
        />
      )}
    </>
  );
}

// Preserve old activity text, including times embedded in a reschedule message.
function ActivityEntry({
  entry,
  latest = false,
}: {
  entry: string;
  latest?: boolean;
}) {
  const p = usePalette();
  const stamp = entry.match(/^(.+? · \d\d:\d\d) · /);
  const action = stamp ? entry.slice(stamp[0].length) : entry;
  return (
    <Line>
      <Ionicons
        name={latest ? "time-outline" : "ellipse-outline"}
        size={latest ? 20 : 12}
        color={latest ? p.green : p.sub}
        style={{ width: 20, textAlign: "center" }}
      />
      <Fill>
        <T size={16} strong={latest}>
          {action === "Booked" ? "Session booked" : action}
        </T>
        {stamp && (
          <T muted size={14}>
            {stamp[1]}
          </T>
        )}
      </Fill>
    </Line>
  );
}

export function BookingActivity({ slot }: { slot: Slot }) {
  const log = Array.isArray(slot.audit)
    ? slot.audit.filter((entry) => typeof entry === "string" && entry.trim())
    : [];
  if (!log.length) return null;
  return (
    <Card>
      <T strong>Booking activity</T>
      <ActivityEntry entry={log[0]} latest />
      {log.length > 1 && (
        <Disclosure title={"Earlier changes (" + (log.length - 1) + ")"}>
          {log.slice(1).map((entry, index) => (
            <ActivityEntry key={index} entry={entry} />
          ))}
        </Disclosure>
      )}
    </Card>
  );
}
