import React from "react";
import { View, ActivityIndicator, useWindowDimensions } from "react-native";
import { useHistoryList } from "@/app/features/history/data/useHistoryList";
import { useWorkoutHistoryDetail } from "@/app/features/history/data/useWorkoutHistoryDetail";
import { T, Row, Card, Button, Line, Fill, Heading, usePalette } from "./ui";
import { date, midnight, shift, Session, prescription } from "./model";
import type {
  WorkoutDetailExercise,
  WorkoutHistoryDetailPayload,
} from "@/app/features/history/data/history.types";
import { useCoach } from "./store";
export function Trend({ times }: { times: number[] }) {
  const p = usePalette(),
    today = midnight();
  const weeks = Array.from({ length: 6 }, (_, i) => {
    const start = shift(today, 7 * i - 41);
    return {
      start,
      n: times.filter((t) => t >= start && t < shift(start, 7)).length,
    };
  });
  const max = Math.max(1, ...weeks.map((x) => x.n));
  const { width, fontScale } = useWindowDimensions();
  const stacked = fontScale > 1.16 || width < 365;
  return (
    <Card>
      <T strong>Training frequency</T>
      <T muted size={13}>
        Sessions per 7 days · last six weeks
      </T>
      {stacked ? (
        weeks.map(({ start, n }) => (
          <Line key={start}>
            <Fill>
              <T size={15}>{date(start)}</T>
            </Fill>
            <T strong size={15}>
              {n} {n === 1 ? "session" : "sessions"}
            </T>
          </Line>
        ))
      ) : (
        <Line>
          {weeks.map(({ start, n }, i) => (
            <View
              key={start}
              accessible
              accessibilityLabel={date(start) + ", " + n + " sessions"}
              style={{
                flex: 1,
                alignItems: "center",
                gap: 5,
                justifyContent: "flex-end",
                height: 125,
              }}
            >
              <T strong size={13}>
                {n}
              </T>
              <View
                style={{
                  width: "80%",
                  height: Math.max(3, (n / max) * 76),
                  backgroundColor: n ? p.green : p.line,
                  opacity: i === 5 ? 1 : 0.6,
                  borderRadius: 6,
                }}
              />
              <T size={11} muted>
                {new Date(start).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                })}
              </T>
            </View>
          ))}
        </Line>
      )}
    </Card>
  );
}
export function PersonalHistory({ compact = false }: { compact?: boolean }) {
  const { items, loading, error, refresh, refreshing, hasMore, loadMore } =
      useHistoryList({ pageSize: 50 }),
    { open } = useCoach();
  const { fontScale } = useWindowDimensions();
  const oldest = items[items.length - 1];
  const incomplete = !!(
    hasMore &&
    oldest &&
    Date.parse(oldest.completed_at) >= shift(midnight(), -41)
  );
  const requested = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (
      !incomplete ||
      loading ||
      refreshing ||
      error ||
      requested.current === oldest.workout_history_id
    )
      return;
    requested.current = oldest.workout_history_id;
    loadMore();
  }, [incomplete, loading, refreshing, error, oldest, loadMore]);
  const reload = () => {
    requested.current = undefined;
    refresh();
  };
  if (loading || (!error && incomplete))
    return <ActivityIndicator accessibilityLabel="Loading training totals" />;
  if (error) return <Button title="Retry personal history" onPress={reload} />;
  if (!items.length) return <T muted>No workouts logged in Personal yet.</T>;
  const recent = items.filter(
    (x) => Date.parse(x.completed_at) >= shift(midnight(), -27),
  );
  return (
    <>
      <Heading
        title="Personal training"
        action={refreshing ? "Refreshing…" : "Refresh"}
        onPress={reload}
      />
      <Card>
        <View
          style={{
            flexDirection: fontScale > 1.25 ? "column" : "row",
            gap: 10,
          }}
        >
          {[
            [recent.length, "Sessions"],
            [
              Math.round(
                recent.reduce((s, x) => s + x.volume_kg, 0),
              ).toLocaleString("en-GB"),
              "kg lifted",
            ],
            [recent.reduce((s, x) => s + x.pr_count, 0), "PRs"],
          ].map(([value, label]) => (
            <View
              key={label}
              style={{ flex: fontScale > 1.25 ? undefined : 1 }}
            >
              <T size={22} strong>
                {value}
              </T>
              <T muted size={12}>
                {label}
              </T>
            </View>
          ))}
        </View>
        <T muted size={12}>
          Last 28 days · live MuscleMetric data
        </T>
      </Card>
      {!compact && (
        <Trend times={items.map((x) => Date.parse(x.completed_at))} />
      )}
      <Card>
        {items.slice(0, compact ? 2 : items.length).map((x) => (
          <Row
            key={x.workout_history_id}
            icon="barbell-outline"
            title={x.title}
            sub={[
              date(Date.parse(x.completed_at)),
              x.sets_count + " sets",
              Math.round(x.volume_kg) + " kg",
            ].join(" · ")}
            right={x.pr_count ? x.pr_count + " PR" : ""}
            onPress={() =>
              open({ screen: "History", id: x.workout_history_id })
            }
          />
        ))}
      </Card>
      {!compact && hasMore && (
        <Button
          secondary
          disabled={refreshing}
          title="Load older workouts"
          onPress={loadMore}
        />
      )}
    </>
  );
}
export function History() {
  const { page, w } = useCoach(),
    { data, loading, refresh } = useWorkoutHistoryDetail(page.id);
  if (loading) return <ActivityIndicator />;
  if (!data) return <Button title="Retry workout" onPress={refresh} />;
  return (
    <>
      <T muted>{date(Date.parse(data.header.completed_at), true)} · Personal</T>
      <T size={28} strong>
        {data.header.title}
      </T>
      <T>
        {data.stats.sets_count} sets · {Math.round(data.stats.volume_kg)} kg ·{" "}
        {Math.round((data.stats.duration_seconds ?? 0) / 60)} min
      </T>
      {page.assignment &&
        w.clients
          .find((c) => c.id === "self")
          ?.sessions.some((s) => s.id === page.assignment && !s.completed) && (
          <Compare data={data} />
        )}
      {!!data.header.notes && <T muted>{data.header.notes}</T>}
      {data.exercises.map((e, i) => (
        <Card key={i}>
          <T strong>{e.exercise_name}</T>
          {e.sets.map((s, j) => (
            <Line key={j}>
              <T muted>Set {s.set_number}</T>
              <Fill>
                <T strong>
                  {[
                    s.weight_kg != null ? s.weight_kg + " kg" : "",
                    s.reps != null ? s.reps + " reps" : "",
                    s.time_seconds ? s.time_seconds + " sec" : "",
                    s.distance ? s.distance + " km" : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </T>
              </Fill>
              {(s.is_pr || s.is_cardio_pr) && <T strong>PR</T>}
            </Line>
          ))}
        </Card>
      ))}
    </>
  );
}

export function LinkPersonal({ session }: { session: Session }) {
  const [choose, set] = React.useState(false);
  const { page, open } = useCoach();
  if (page.client !== "self") return null;
  if (session.historyId)
    return (
      <Button
        secondary
        title="View original workout"
        onPress={() => open({ screen: "History", id: session.historyId })}
      />
    );
  if (session.completed) return null;
  return (
    <>
      <Button
        secondary
        icon="link-outline"
        title={choose ? "Hide history" : "Link a Personal workout"}
        onPress={() => set(!choose)}
      />
      {choose && <ChooseHistory session={session} />}
    </>
  );
}
function ChooseHistory({ session }: { session: Session }) {
  const { open } = useCoach(),
    { items, error, refresh, hasMore, loadMore, refreshing, loading } =
      useHistoryList({ pageSize: 12 });
  if (loading) return <ActivityIndicator />;
  if (error) return <Button title="Retry history" onPress={refresh} />;
  return (
    <Card>
      <T strong>Choose a completed workout</T>
      <T muted>
        Review the sets before linking. Personal history stays unchanged.
      </T>
      {!items.length && <T muted>No workouts yet.</T>}
      {items.map((item) => (
        <Row
          key={item.workout_history_id}
          title={item.title}
          sub={date(Date.parse(item.completed_at), true)}
          onPress={() =>
            open({
              screen: "History",
              id: item.workout_history_id,
              assignment: session.id,
              client: "self",
            })
          }
        />
      ))}
      {hasMore && (
        <Button
          secondary
          title="Show more"
          disabled={refreshing}
          onPress={loadMore}
        />
      )}
    </Card>
  );
}
function describe(e: WorkoutDetailExercise) {
  return e.sets
    .map((s) =>
      [
        s.weight_kg != null ? s.weight_kg + " kg" : "",
        s.reps != null ? s.reps + " reps" : "",
        s.distance ? s.distance + " km" : "",
        s.time_seconds ? s.time_seconds + " sec" : "",
      ]
        .filter(Boolean)
        .join(" × "),
    )
    .join(", ");
}
function Compare({ data }: { data: WorkoutHistoryDetailPayload }) {
  const { page, w, update, edit, back } = useCoach();
  const self = w.clients.find((c) => c.id === "self")!,
    session = self.sessions.find((s) => s.id === page.assignment)!;
  const exercises = data.exercises.filter((e) => describe(e)),
    options = exercises.map((e, i) => i + 1 + ". " + e.exercise_name);
  const skip = "No match";
  return (
    <Card>
      <T strong>Compare with {session.plan.title}</T>
      {session.plan.exercises.map((e, i) => (
        <T key={i}>
          {e.name} · {prescription(e)}
        </T>
      ))}
      <Button
        title="Match exercises"
        onPress={() =>
          edit({
            title: "Match exercises",
            hint: "Select the completed movement for each target. Unmatched exercises stay marked for review.",
            submit: "Link to Coach only",
            fields: session.plan.exercises.map((e, i) => ({
              key: String(i),
              label: e.name,
              choices: [skip, ...options],
              value:
                options[
                  exercises.findIndex(
                    (x) =>
                      x.exercise_name.toLowerCase() === e.name.toLowerCase(),
                  )
                ] ?? skip,
            })),
            save: async (v) => {
              if (self.sessions.some((s) => s.historyId === page.id))
                throw Error("Already linked to another assignment.");
              const used = Object.values(v).filter((x) => x !== skip);
              if (!used.length || new Set(used).size !== used.length)
                throw Error(
                  "Match at least one exercise and use each movement once.",
                );
              const results = session.plan.exercises.map((e, i) => {
                const x = exercises[options.indexOf(v[i])];
                return x
                  ? {
                      actual: describe(x),
                      feedback:
                        x.exercise_name.toLowerCase() === e.name.toLowerCase()
                          ? "From Personal"
                          : "Substitute · " + x.exercise_name,
                    }
                  : { actual: "No matching sets", feedback: "Review" };
              });
              await update({
                ...self,
                sessions: self.sessions.map((s) =>
                  s === session
                    ? {
                        ...s,
                        results,
                        historyId: page.id,
                        completed: Date.parse(data.header.completed_at),
                        note: "Linked from Personal · " + data.header.title,
                      }
                    : s,
                ),
              });
              back();
            },
          })
        }
      />
    </Card>
  );
}
