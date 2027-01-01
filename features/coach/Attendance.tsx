import React, { useState } from "react";
import { Alert } from "react-native";
import {
  balance,
  markAttendance,
  type AllowanceChoice,
  type Outcome,
} from "./allowance";
import { date, type Slot, type Client } from "./model";
import { useCoach } from "./store";
import { Button, Card, Row, T, usePalette } from "./ui";

export function VisitPreview({
  client,
  choice,
  choose,
  scheduled,
}: {
  client: Client;
  choice?: AllowanceChoice;
  choose: (value?: AllowanceChoice) => void;
  scheduled: boolean;
}) {
  const { w } = useCoach();
  const { tracked, remaining, available } = balance(w, client);
  const p = usePalette();
  if (!tracked) return null;
  const empty = remaining <= 0;
  const free = choice === "complimentary";
  return (
    <Card>
      <T strong>
        {empty
          ? remaining === 0
            ? "No sessions remaining"
            : -remaining + " owed"
          : remaining + " remaining"}
      </T>
      {!scheduled && !empty && available <= 0 && (
        <T color={p.warn}>
          All remaining sessions are reserved for other bookings.
        </T>
      )}
      {empty ? (
        <>
          <T muted>
            Choose how to count this visit, or add sessions from the client’s
            bookings.
          </T>
          <Row
            title="Record one owed"
            right={choice === "owed" ? "Selected" : undefined}
            onPress={() => choose("owed")}
          />
        </>
      ) : (
        <Row
          title="Use one session"
          sub={remaining - 1 + " remaining afterwards"}
          right={!free ? "Selected" : undefined}
          onPress={() => choose()}
        />
      )}
      <Row
        title="Complimentary"
        sub="Keep the balance unchanged"
        right={free ? "Selected" : undefined}
        onPress={() => choose("complimentary")}
      />
    </Card>
  );
}

export function Attendance({ client, slot }: { client: Client; slot: Slot }) {
  const { w, run, save, busy, liveSlotId, open } = useCoach();
  const [recording, set] = useState(false);
  const [choice, choose] = useState<AllowanceChoice>();
  const [started, start] = useState(() => slot.when <= Date.now());
  React.useEffect(() => {
    if (slot.when <= Date.now()) {
      start(true);
      return;
    }
    start(false);
    const id = setInterval(() => {
      if (slot.when <= Date.now()) {
        start(true);
        clearInterval(id);
      }
    }, 15000);
    return () => clearInterval(id);
  }, [slot.when]);
  const { tracked, remaining } = balance(w, client);
  if (
    slot.id === liveSlotId ||
    client.status !== "Active" ||
    (!started && !slot.sessionId)
  )
    return null;
  const reset = () => {
    set(false);
    choose(undefined);
  };
  const apply = (outcome: Outcome) =>
    run(
      (async () => save(markAttendance(w, slot.id, outcome, choice)))(),
      reset,
    );
  const confirm = (outcome: "undo" | "no-show") =>
    Alert.alert(
      outcome === "undo" ? "Reset attendance?" : "Record a no-show?",
      outcome === "undo"
        ? "The appointment will need confirmation again. Any session used will be restored. Saved workouts stay on file."
        : "Release the reservation without using a session.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: outcome === "undo" ? "Reset attendance" : "Confirm no-show",
          onPress: () => apply(outcome),
        },
      ],
    );
  if (slot.attendedAt || slot.noShowAt)
    return (
      <>
        {!!slot.noShowAt && <T muted>No-show · {date(slot.noShowAt, true)}</T>}
        <Button
          title="Correct attendance"
          secondary
          disabled={busy}
          onPress={() => confirm("undo")}
        />
      </>
    );
  if (!recording)
    return (
      <Button
        title="Record attendance"
        secondary
        disabled={busy}
        onPress={() => set(true)}
      />
    );
  return (
    <>
      <T strong>
        {client.name} · {date(slot.when, true)}
      </T>
      <T muted>
        {slot.sessionId
          ? "The saved workout will stay unchanged."
          : "Confirm the visit without logging a workout."}
      </T>
      <VisitPreview client={client} scheduled choice={choice} choose={choose} />
      {tracked && remaining <= 0 && (
        <Button
          title="Manage sessions"
          secondary
          onPress={() =>
            open({ screen: "Client", client: client.id, id: "Bookings" })
          }
        />
      )}
      <Button
        title="Confirm attended"
        disabled={busy || (tracked && remaining <= 0 && !choice)}
        onPress={() => apply("attended")}
      />
      <Button
        title="No-show"
        secondary
        disabled={busy}
        onPress={() => confirm("no-show")}
      />
      <Button title="Cancel" secondary disabled={busy} onPress={reset} />
    </>
  );
}
