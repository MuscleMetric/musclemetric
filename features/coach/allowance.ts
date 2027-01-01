import {
  date,
  uid,
  type Client,
  type Slot,
  type Workspace,
  type SessionEntry,
} from "./model";

export type AllowanceChoice = "owed" | "complimentary";
export type Outcome = "attended" | "no-show" | "undo";

export function pendingBooking(s: Slot) {
  return (
    s.state === "Booked" &&
    !s.cancelled &&
    s.attendedAt == null &&
    s.noShowAt == null
  );
}

function total(c: Client) {
  return c.sessionLedger?.reduce((n, item) => n + item.delta, 0) ?? 0;
}

// Derive holds from bookings, so moving or cancelling a series never needs
// a second write. Past appointments stay reserved until explicitly resolved.
export function balance(w: Workspace, c: Client) {
  const remaining = total(c);
  const reserved = w.slots.filter(
    (s) => s.client === c.id && pendingBooking(s),
  ).length;
  return {
    tracked: !!c.sessionLedger?.length,
    remaining,
    reserved,
    available: remaining - reserved,
  };
}

function append(c: Client, item: Omit<SessionEntry, "id">): Client {
  return {
    ...c,
    sessionLedger: [{ ...item, id: uid() }, ...(c.sessionLedger ?? [])],
  };
}

export function adjust(c: Client, delta: number, reason: string) {
  if (c.status !== "Active") throw Error("Choose an active client.");
  if (!Number.isInteger(delta) || !delta || Math.abs(delta) > 999)
    throw Error("Enter a whole number from 1 to 999.");
  if (delta < 0) {
    if (!reason.trim()) throw Error("Add a reason for removing sessions.");
    if (total(c) + delta < 0)
      throw Error("You can only remove remaining sessions.");
  }
  return append(c, {
    at: Date.now(),
    delta,
    reason: reason.trim() || "Sessions added",
  });
}

// Only start deducting after the coach has assigned the first allowance.
// Legacy attendance, independent workouts and Personal links stay untouched.
export function recordVisit(
  c: Client,
  ref: string,
  at: number,
  choice?: AllowanceChoice,
): Client {
  if (!c.sessionLedger?.length) return c;
  if (total(c) <= 0 && choice !== "owed" && choice !== "complimentary")
    throw Error(
      "No sessions remaining. Add sessions, record one owed or mark this visit complimentary.",
    );
  const free = choice === "complimentary";
  return append(c, {
    ref,
    at,
    delta: free ? 0 : -1,
    reason: free
      ? "Complimentary session"
      : total(c) <= 0
        ? "Session owed"
        : "Session attended",
  });
}

export function markAttendance(
  w: Workspace,
  slotId: string,
  outcome: Outcome,
  choice?: AllowanceChoice,
): Workspace {
  const s = w.slots.find((x) => x.id === slotId);
  const c = w.clients.find((x) => x.id === s?.client);
  if (!s || !c || s.cancelled || s.state !== "Booked" || c.status !== "Active")
    throw Error("This appointment is unavailable.");
  const now = Date.now();
  if (s.when > now && !s.sessionId)
    throw Error("Wait until the session starts.");
  const undo = outcome === "undo";
  if (undo === pendingBooking(s))
    throw Error("Attendance has already changed.");
  const attended = outcome === "attended";
  const ref = "booking:" + s.id;
  let client = c;
  if (attended) client = recordVisit(c, ref, now, choice);
  if (undo && s.attendedAt != null) {
    // A legacy visit may predate tracking. Reverse only its own recorded use.
    const last = c.sessionLedger?.find((e) => e.ref === ref);
    if (last && last.delta <= 0)
      client = append(c, {
        at: now,
        ref,
        delta: last.delta === -1 ? 1 : 0,
        reason: "Attendance reversed",
      });
  }
  const message = undo ? "Attendance reset" : attended ? "Attended" : "No-show";
  const updated: Slot = {
    ...s,
    attendedAt: attended ? now : undefined,
    noShowAt: outcome === "no-show" ? now : undefined,
    audit: [date(now, true) + " · " + message, ...(s.audit ?? [])],
  };
  return {
    ...w,
    slots: w.slots.map((x) => (x === s ? updated : x)),
    clients: w.clients.map((x) => (x === c ? client : x)),
  };
}
