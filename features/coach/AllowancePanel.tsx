import React, { useState } from "react";
import { Pressable, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { adjust, balance } from "./allowance";
import { date, type Client } from "./model";
import { useCoach } from "./store";
import { Button, Card, Fill, Line, Row, T, usePalette } from "./ui";

const countLabel = (n: number) => (n === 1 ? "1 session" : n + " sessions");

export function AllowancePanel({ client }: { client: Client }) {
  const { w, busy, edit, update } = useCoach();
  const p = usePalette();
  const [limit, show] = useState(0);
  const { tracked, remaining, reserved, available } = balance(w, client);
  const active = client.status === "Active";
  if (!active && !tracked) return null;

  const history = client.sessionLedger ?? [];
  const summary =
    remaining < 0
      ? countLabel(-remaining) + " owed"
      : countLabel(remaining) + " remaining";
  const reservedText =
    reserved + " reserved · " + Math.max(0, available) + " available";

  function change(remove = false) {
    if (!active || busy) return;
    const title = remove ? "Remove sessions" : "Add sessions";
    edit({
      title,
      submit: title,
      hint:
        client.name +
        " · " +
        (tracked
          ? summary + ". " + reservedText + "."
          : "Enter the sessions remaining today. Previously confirmed visits won’t be deducted."),
      fields: [
        { key: "count", label: "Number of sessions", kind: "number" },
        { key: "reason", label: "Reason", optional: !remove },
      ],
      save: async ({ count, reason }) => {
        if (!/^\d+$/.test(count) || +count < 1)
          throw Error("Enter a whole number of sessions above zero.");
        await update(
          adjust(client, remove ? -Number(count) : Number(count), reason),
        );
      },
    });
  }

  if (!tracked)
    return (
      <Card>
        <Row
          title="Add sessions"
          sub="Track bookings and sessions remaining."
          icon="add-circle-outline"
          onPress={busy ? undefined : () => change()}
        />
      </Card>
    );

  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: limit > 0 }}
        accessibilityHint={
          limit ? "Hide session history" : "Show session history"
        }
        onPress={() => show(limit ? 0 : 5)}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: "center",
          opacity: pressed ? 0.65 : 1,
        })}
      >
        <Line>
          <Fill>
            <T strong size={19} color={remaining < 0 ? p.warn : p.ink}>
              {summary}
            </T>
            <T size={15} muted>
              {reservedText}
            </T>
          </Fill>
          <T size={14} strong color={p.green}>
            History
          </T>
          <Ionicons
            name={limit ? "chevron-up" : "chevron-down"}
            color={p.green}
            size={16}
          />
        </Line>
      </Pressable>
      {reserved > Math.max(0, remaining) && (
        <T color={p.warn} size={15}>
          {countLabel(reserved - Math.max(0, remaining))} booked beyond this
          balance.
        </T>
      )}
      {active && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button
            title="Add sessions"
            secondary
            disabled={busy}
            onPress={() => change()}
          />
          {remaining > 0 && (
            <Button
              title="Remove sessions"
              secondary
              disabled={busy}
              onPress={() => change(true)}
            />
          )}
        </View>
      )}
      {history.slice(0, limit).map((entry) => (
        <Row
          key={entry.id}
          title={entry.reason}
          sub={date(entry.at, true)}
          right={
            entry.delta > 0
              ? "+" + entry.delta
              : entry.delta === 0
                ? "No change"
                : String(entry.delta)
          }
        />
      ))}
      {limit > 0 && limit < history.length && (
        <Button
          title="Earlier changes"
          secondary
          onPress={() => show(limit + 10)}
        />
      )}
    </Card>
  );
}
