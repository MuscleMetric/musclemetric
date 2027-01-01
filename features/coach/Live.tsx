import { CardioSet } from "./CardioSet";
import { emptyCardio } from "./cardio";
import { VisitPreview } from "./Attendance";
import { balance } from "./allowance";
import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";
import { CoachExercisePicker } from "./CoachExercisePicker";
import { feedback } from "./feedback";
import {
  checkDraft,
  completeDraft,
  initialExercise,
  setText,
  totals,
  validSet,
  type Draft,
} from "./liveModel";
import {
  prescription,
  type LiveExercise,
  type LiveSet,
  type Client,
} from "./model";
import { useCoach } from "./store";
import {
  Button,
  Card,
  Fill,
  Heading,
  Input,
  Line,
  Row,
  T,
  usePalette,
} from "./ui";

export function duration(seconds: number) {
  const n = Math.max(0, Math.floor(seconds));
  return [Math.floor(n / 60), n % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
export function Clock({
  started,
  ended,
  small = false,
}: {
  started: number;
  ended?: number;
  small?: boolean;
}) {
  const p = usePalette();
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <T strong size={small ? 16 : 24} color={p.green}>
      {duration(((ended ?? now) - started) / 1000)}
    </T>
  );
}
function previous(client: Client, row: LiveExercise) {
  const match = (e: LiveExercise) =>
    row.target.catalogueId && e.target.catalogueId
      ? row.target.catalogueId === e.target.catalogueId
      : row.target.name.trim().toLowerCase() ===
        e.target.name.trim().toLowerCase();
  for (const s of client.sessions
    .filter((s) => s.live)
    .sort((a, b) => (b.completed ?? 0) - (a.completed ?? 0))) {
    const last = s.live?.exercises.find((e) => e.sets.length && match(e));
    if (last) return last.sets;
  }
  return [];
}
function Sets({
  row,
  change,
  last,
}: {
  row: LiveExercise;
  change: (r: LiveExercise) => void;
  last: LiveSet[];
}) {
  const p = usePalette(),
    { fontScale, width } = useWindowDimensions(),
    compact = fontScale > 1.15 || width < 365;
  const [invalid, setInvalid] = useState<number>();
  function update(i: number, values: Partial<LiveSet>) {
    setInvalid(undefined);
    change({
      ...row,
      sets: row.sets.map((s, n) => (i === n ? { ...s, ...values } : s)),
    });
  }
  const column = { flex: 1, minWidth: 48 };
  return (
    <View
      style={{
        backgroundColor: p.panel,
        borderRadius: 16,
        padding: 10,
        gap: 8,
      }}
    >
      {!row.sets[0]?.cardio && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={{ width: 26 }}>
            <T muted size={13}>
              Set
            </T>
          </View>
          {!compact && (
            <View style={column}>
              <T muted size={13}>
                Last
              </T>
            </View>
          )}
          {["Kg", "Reps"].map((label) => (
            <View key={label} style={column}>
              <T muted size={13}>
                {label}
              </T>
            </View>
          ))}
          <View style={{ width: 46 }}>
            <T muted size={13}>
              Done
            </T>
          </View>
        </View>
      )}
      {row.sets.map((s, i) => {
        const lastSet = last[i];
        if (s.cardio)
          return (
            <CardioSet
              key={i}
              index={i + 1}
              previous={lastSet}
              set={s}
              update={(v) => update(i, v)}
            />
          );
        return (
          <View
            key={i}
            style={{
              borderTopWidth: 1,
              borderColor: p.line,
              paddingTop: 8,
              gap: 4,
            }}
          >
            {compact && lastSet && (
              <T muted size={13}>
                Last · {setText(lastSet)}
              </T>
            )}
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
            >
              <View style={{ width: 26 }}>
                <T size={15} strong>
                  {i + 1}
                </T>
              </View>
              {!compact && (
                <View style={column}>
                  <T muted size={13}>
                    {lastSet ? setText(lastSet) : "—"}
                  </T>
                </View>
              )}
              {(["weight", "reps"] as const).map((k) => (
                <TextInput
                  key={k}
                  accessibilityLabel={
                    "Set " +
                    (i + 1) +
                    (k === "weight" ? " weight in kg" : " reps")
                  }
                  selectTextOnFocus
                  editable={!s.done}
                  value={s[k]}
                  inputMode={k === "weight" ? "decimal" : "numeric"}
                  maxLength={7}
                  onChangeText={(v) =>
                    update(i, { [k]: k === "weight" ? v.replace(",", ".") : v })
                  }
                  placeholder="—"
                  placeholderTextColor={p.sub}
                  selectionColor={p.green}
                  style={{
                    ...column,
                    minHeight: 46,
                    padding: 3,
                    textAlign: "center",
                    fontVariant: ["tabular-nums"],
                    fontWeight: "600",
                    fontSize: 17,
                    color: s.done ? p.green : p.ink,
                    backgroundColor: s.done ? p.soft : p.bg,
                    borderRadius: 10,
                  }}
                />
              ))}
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: s.done }}
                accessibilityLabel={"Complete set " + (i + 1)}
                onPress={() => {
                  if (!s.done && !validSet(s)) {
                    setInvalid(i);
                    return;
                  }
                  update(i, { done: !s.done });
                  feedback("selection");
                }}
                style={{
                  width: 46,
                  minHeight: 46,
                  borderRadius: 12,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: s.done ? "#B5F989" : p.bg,
                }}
              >
                <Ionicons
                  name="checkmark"
                  size={22}
                  color={s.done ? "#0B3321" : p.sub}
                />
              </Pressable>
            </View>
            {invalid === i && (
              <T size={14} color={p.warn}>
                Enter whole reps above zero. Leave kg blank for bodyweight.
              </T>
            )}
          </View>
        );
      })}
      <Line>
        <Fill>
          <Button
            title="Add set"
            secondary
            icon="add"
            onPress={() => {
              const prior = row.sets[row.sets.length - 1];
              change({
                ...row,
                sets: [
                  ...row.sets,
                  {
                    ...(prior?.cardio ? { cardio: emptyCardio() } : {}),
                    weight: prior?.weight ?? "",
                    reps: prior?.reps ?? "",
                    done: false,
                  },
                ],
              });
              feedback("selection");
            }}
          />
        </Fill>
        {row.sets.length > 1 && !row.sets[row.sets.length - 1].done && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove last unfinished set"
            style={{
              width: 46,
              minHeight: 46,
              alignItems: "center",
              justifyContent: "center",
            }}
            onPress={() => {
              setInvalid(undefined);
              change({ ...row, sets: row.sets.slice(0, -1) });
            }}
          >
            <Ionicons name="remove-circle-outline" size={24} color={p.sub} />
          </Pressable>
        )}
      </Line>
    </View>
  );
}

export function Live({
  draft: d,
  change,
  unsaved,
  close,
}: {
  draft: Draft;
  change: (next: Draft | null) => void;
  unsaved: boolean;
  close: (id?: string) => void;
}) {
  const { w, busy, save } = useCoach(),
    p = usePalette(),
    scroll = useRef<ScrollView>(null);
  const [picker, pick] = useState(false),
    [review, showReview] = useState(!!d.finishAttempt),
    [error, fail] = useState("");
  const client = w.clients.find((c) => c.id === d.client);
  const sessions = client && balance(w, client);
  const mustChoose =
    sessions?.tracked && sessions.remaining <= 0 && !d.allowanceChoice;
  const row = d.exercises[d.index],
    stats = totals(d.exercises);
  const cardio = !!row?.sets[0]?.cardio;
  const km = d.exercises.reduce(
    (sum, e) =>
      sum +
      e.sets.reduce(
        (n, s) => n + (s.done && s.cardio ? Number(s.cardio.distance) : 0),
        0,
      ),
    0,
  );
  const last = React.useMemo(
    () => (client && row ? previous(client, row) : []),
    [client, row],
  );
  const update = (v: Partial<Draft>) => {
    if (!busy) {
      fail("");
      change({ ...d, ...v });
    }
  };
  function editExercise(next: LiveExercise) {
    update({
      exercises: d.exercises.map((e, i) => (i === d.index ? next : e)),
    });
  }
  const top = () => scroll.current?.scrollTo({ y: 0, animated: false });
  function select(index: number) {
    update({ index });
    top();
  }
  function changeLogging() {
    if (!row || row.sets.some((s) => s.done)) return;
    const logging = cardio ? "strength" : "cardio";
    Alert.alert(
      cardio ? "Log weight and reps?" : "Log distance and time?",
      "This resets unfinished sets for this exercise only. Your notes and the original workout stay unchanged.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Change logging",
          onPress: () => {
            const next = initialExercise({
              ...row.target,
              logging,
              sets: cardio ? "3" : "1",
              reps: cardio ? "8–10" : "",
              weight: "",
              cardioTarget: undefined,
            });
            editExercise({ ...next, note: row.note });
            top();
          },
        },
      ],
    );
  }
  function discard() {
    Alert.alert(
      "Discard this session?",
      "This removes the unfinished log. The original workout and appointment stay unchanged.",
      [
        { text: "Keep coaching", style: "cancel" },
        {
          text: "Discard",
          style: "destructive",
          onPress: () => {
            change(null);
            close();
          },
        },
      ],
    );
  }
  async function finish() {
    if (busy) return;
    try {
      const attempt = d.finishAttempt ? d : { ...d, finishAttempt: Date.now() };
      const next = completeDraft(w, attempt);
      change(attempt);
      await save(next);
      change(null);
      close(d.assignment ?? d.id);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Couldn’t save. Try again.");
    }
  }
  function toggleReview() {
    if (review && d.finishAttempt) update({ finishAttempt: undefined });
    showReview(!review);
    top();
  }
  let conflict = "";
  try {
    checkDraft(w, d);
  } catch (e) {
    conflict = e instanceof Error ? e.message : "This session changed.";
  }
  const detached = () =>
    Alert.alert(
      "Save separately?",
      "This will record an unscheduled session. The changed appointment and assigned workout will remain untouched.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue",
          onPress: () =>
            update({
              slotId: undefined,
              bookedFor: undefined,
              bookingMinutes: undefined,
              assignment: undefined,
            }),
        },
      ],
    );
  const canDetach =
    client?.status === "Active" &&
    !w.slots.some((s) => s.id === d.slotId && (s.attendedAt || s.sessionId)) &&
    !client.sessions.some((s) => s.id === d.assignment && s.completed);
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: p.bg }}
      edges={["bottom", "left", "right"]}
    >
      <View style={{ paddingHorizontal: 16 }}>
        <Line>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={review ? toggleReview : () => close()}
            disabled={busy}
            style={{ minHeight: 44, width: 44, justifyContent: "center" }}
          >
            <Ionicons name="chevron-back" color={p.green} size={26} />
          </Pressable>
          <Fill>
            <T strong>{review ? "Session summary" : "Live coaching"}</T>
          </Fill>
          {!review && (
            <Pressable
              accessibilityRole="button"
              style={{ minHeight: 44, justifyContent: "center" }}
              onPress={toggleReview}
            >
              <T strong color={p.green}>
                Finish
              </T>
            </Pressable>
          )}
        </Line>
      </View>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{ gap: 12, padding: 18, paddingBottom: 48 }}
        >
          <Line>
            <Fill>
              <T strong size={22}>
                {client?.name ?? "Unavailable client"}
              </T>
              <T muted size={15}>
                {d.plan.title}
              </T>
            </Fill>
            <Clock started={d.started} ended={d.finishAttempt} />
          </Line>
          {unsaved && (
            <Button
              title="Draft not saved · Retry"
              secondary
              onPress={() => change(d)}
            />
          )}
          <Line>
            <Fill>
              <T strong size={28}>
                {stats.done}/{stats.count}
              </T>
              <T muted size={14}>
                Sets done
              </T>
            </Fill>
            <View style={{ width: 1, height: 42, backgroundColor: p.line }} />
            <Fill>
              <T strong size={28}>
                {(cardio ? km : stats.kg).toLocaleString("en-GB")}
              </T>
              <T muted size={14}>
                {cardio ? "Total km" : "Total kg"}
              </T>
            </Fill>
          </Line>
          {review ? (
            <>
              {client && !conflict && !!stats.done && (
                <VisitPreview
                  client={client}
                  scheduled={!!d.slotId}
                  choice={d.allowanceChoice}
                  choose={(allowanceChoice) => update({ allowanceChoice })}
                />
              )}
              {d.exercises.map((r, i) => (
                <Card key={i}>
                  <T strong>{r.target.name}</T>
                  <T>
                    {r.sets
                      .filter((s) => s.done)
                      .map(setText)
                      .join(" · ") || "Skipped"}
                  </T>
                  {!!r.note && <T muted>{r.note}</T>}
                </Card>
              ))}
              <Input
                multi
                placeholder="Workout notes"
                value={d.note}
                change={(v) => update({ note: v })}
              />
              <T muted size={15}>
                {stats.done
                  ? "Only checked sets will be saved to Coach. Confirm attendance to finish. Personal history stays unchanged."
                  : "Complete a set before finishing, or discard this session."}
              </T>
              {!!conflict && (
                <>
                  <T color={p.warn}>{conflict}</T>
                  {canDetach && (
                    <Button
                      title="Keep as unscheduled"
                      secondary
                      onPress={detached}
                    />
                  )}
                </>
              )}
              <Button
                title="Keep coaching"
                secondary
                disabled={busy}
                onPress={toggleReview}
              />
              <Button
                title="Discard session"
                secondary
                disabled={busy}
                onPress={discard}
              />
            </>
          ) : (
            <>
              {!!d.plan.notes && (
                <T muted size={15}>
                  {d.plan.notes}
                </T>
              )}
              {row ? (
                <>
                  <Heading
                    title={row.target.name}
                    action="Add exercise"
                    onPress={() => pick(true)}
                  />
                  <T muted size={15}>
                    Target · {prescription(row.target)}
                  </T>
                  {!!row.target.cues && <T size={15}>{row.target.cues}</T>}
                  <Sets
                    key={d.index + (cardio ? "cardio" : "strength")}
                    row={row}
                    last={last}
                    change={editExercise}
                  />
                  <Input
                    placeholder="Exercise notes"
                    value={row.note}
                    change={(v) => editExercise({ ...row, note: v })}
                  />
                  <Pressable
                    accessibilityRole="button"
                    onPress={
                      d.index + 1 < d.exercises.length
                        ? () => select(d.index + 1)
                        : toggleReview
                    }
                    style={({ pressed }) => ({
                      backgroundColor: "#B5F989",
                      borderRadius: 14,
                      minHeight: 50,
                      alignItems: "center",
                      justifyContent: "center",
                      opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <T color="#0B3321" strong>
                      {d.index + 1 < d.exercises.length
                        ? "Next exercise"
                        : "Review session"}
                    </T>
                  </Pressable>
                  {!row.sets.some((s) => s.done) && (
                    <Row
                      title={
                        cardio ? "Log weight and reps" : "Log distance and time"
                      }
                      icon="swap-horizontal-outline"
                      onPress={changeLogging}
                    />
                  )}
                  <Heading title="Exercises" />
                  {d.exercises.map((r, i) => (
                    <Row
                      key={i}
                      title={r.target.name}
                      sub={i === d.index ? "Current exercise" : undefined}
                      right={
                        r.sets.filter((s) => s.done).length +
                        "/" +
                        r.sets.length
                      }
                      icon={i === d.index ? "chevron-down" : "barbell-outline"}
                      onPress={() => select(i)}
                    />
                  ))}
                </>
              ) : (
                <Card>
                  <T strong size={20}>
                    Start with an exercise
                  </T>
                  <T muted>
                    Choose one or more exercises to begin logging sets.
                  </T>
                </Card>
              )}
              <Button
                title="Add exercises"
                secondary={!!row}
                icon="add"
                onPress={() => pick(true)}
              />
            </>
          )}
        </ScrollView>
        {review && !conflict && (
          <View
            style={{
              gap: 8,
              paddingHorizontal: 18,
              paddingVertical: 10,
              borderTopWidth: 1,
              borderColor: p.line,
            }}
          >
            {!!error && <T color={p.warn}>{error}</T>}
            {mustChoose && !!stats.done && (
              <T muted size={14}>
                Choose how to count this visit above.
              </T>
            )}
            <Button
              title={busy ? "Saving…" : "Confirm attendance & finish"}
              disabled={busy || !stats.done || mustChoose}
              onPress={() => void finish()}
            />
          </View>
        )}
      </KeyboardAvoidingView>
      {picker && (
        <CoachExercisePicker
          existing={d.exercises.map((e) => e.target)}
          onClose={() => pick(false)}
          onAdd={(items) => {
            if (!items.length) return;
            update({
              index: d.exercises.length,
              exercises: [...d.exercises, ...items.map(initialExercise)],
            });
            pick(false);
            top();
          }}
        />
      )}
    </SafeAreaView>
  );
}
