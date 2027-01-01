import React, { useState } from "react";
import { Pressable } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { balance, markAttendance, pendingBooking } from "./allowance";
import { feedback } from "./feedback";
import { hour, midnight, type Slot, type Workspace } from "./model";
import { useCoach } from "./store";
import { Button, Card, Fill, Line, Row, T, usePalette } from "./ui";

export function AttendanceReview({ now }: { now: number }) {
  const { w, save, run, busy, liveSlotId, open } = useCoach();
  const p = usePalette();
  const [expanded, expand] = useState(false);
  const [selected, select] = useState<Slot[]>([]);
  const [preview, review] = useState<Workspace>();
  const day = midnight(now);
  const active = new Map(
    w.clients.filter((c) => c.status === "Active").map((c) => [c.id, c]),
  );
  const pending = w.slots
    .filter(
      (s) =>
        pendingBooking(s) &&
        active.has(s.client) &&
        s.id !== liveSlotId &&
        s.when >= day &&
        s.when + s.minutes * 60000 <= now,
    )
    .sort((a, b) => a.when - b.when);
  if (!pending.length) return null;

  // An edited booking must be selected again, even if its ID hasn't changed.
  const picked = pending.filter((s) => selected.includes(s));
  const reviewing = preview === w && picked.length === selected.length;
  const uses = new Map<string, number>();
  for (const s of picked) uses.set(s.client, (uses.get(s.client) ?? 0) + 1);
  const close = () => {
    expand(false);
    review(undefined);
    select([]);
  };
  async function confirm() {
    let next = w;
    for (const slot of picked) next = markAttendance(next, slot.id, "attended");
    await save(next);
  }
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded, disabled: busy }}
        disabled={busy}
        onPress={() => (expanded ? close() : expand(true))}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: "center",
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Line>
          <Fill>
            <T strong>
              {reviewing ? "Mark as attended?" : "Review attendance"}
            </T>
          </Fill>
          <T color={p.green} strong size={15}>
            {reviewing
              ? picked.length + " selected"
              : pending.length + " pending"}
          </T>
          <Ionicons
            name={expanded ? "chevron-up" : "chevron-down"}
            color={p.sub}
            size={18}
          />
        </Line>
      </Pressable>
      {expanded && (
        <>
          <T muted size={15}>
            {reviewing
              ? "Other appointments will stay unchanged."
              : "Select the sessions you coached today."}
          </T>
          {(reviewing ? picked : pending).map((slot) => {
            const client = active.get(slot.client)!;
            const checked = picked.includes(slot);
            const { remaining, tracked } = balance(w, client);
            const count = uses.get(client.id) ?? 0;
            const subtitle = hour(slot.when) + " · " + slot.service;
            if (reviewing)
              return (
                <Row
                  key={slot.id}
                  title={client.name}
                  sub={subtitle}
                  right={tracked ? "Uses 1 session" : undefined}
                />
              );
            if (!checked && tracked && count >= remaining)
              return (
                <Row
                  key={slot.id}
                  title={client.name}
                  warn
                  sub={
                    subtitle +
                    " · " +
                    (remaining > 0
                      ? "Last session selected elsewhere"
                      : "No sessions left")
                  }
                  right="Review"
                  onPress={
                    busy
                      ? undefined
                      : () => open({ screen: "Booking", id: slot.id })
                  }
                />
              );
            return (
              <Pressable
                key={slot.id}
                accessibilityRole="checkbox"
                accessibilityLabel={client.name + ", " + subtitle}
                accessibilityState={{ checked, disabled: busy }}
                disabled={busy}
                style={({ pressed }) => ({
                  minHeight: 48,
                  justifyContent: "center",
                  opacity: pressed ? 0.6 : 1,
                })}
                onPress={() => {
                  feedback("selection");
                  select(
                    checked
                      ? picked.filter((s) => s !== slot)
                      : [...picked, slot],
                  );
                }}
              >
                <Line>
                  <Fill>
                    <T strong>{client.name}</T>
                    <T muted size={15}>
                      {subtitle}
                    </T>
                  </Fill>
                  <Ionicons
                    name={checked ? "checkmark-circle" : "ellipse-outline"}
                    color={checked ? p.green : p.sub}
                    size={27}
                  />
                </Line>
              </Pressable>
            );
          })}
          {reviewing ? (
            <>
              <Button
                title={busy ? "Saving…" : "Confirm attendance"}
                disabled={busy}
                onPress={() => run(confirm(), close)}
              />
              <Button
                secondary
                title="Change selection"
                disabled={busy}
                onPress={() => review(undefined)}
              />
            </>
          ) : (
            <Button
              title={"Preview attendance (" + picked.length + ")"}
              disabled={busy || !picked.length}
              onPress={() => {
                select(picked);
                review(w);
              }}
            />
          )}
        </>
      )}
    </Card>
  );
}
