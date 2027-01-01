import React, { useCallback, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { supabase } from "@/lib/supabase";
import type { Sharing } from "@/features/myCoach/connection";
import { date } from "./model";
import { Button, Card, T } from "./ui";

type Grant = {
  status: "pending" | "active";
  sharing: Sharing;
  workouts: {
    when: number;
    title: string;
    sets: number | null;
    distance: number | null;
  }[];
};

const periods = {
  connection: "Since connecting",
  four_weeks: "Last 4 weeks",
  three_months: "Last 3 months",
  all: "All time",
};

export function ClientConnection({
  ownerId,
  clientId,
}: {
  ownerId: string;
  clientId: string;
}) {
  const [grant, setGrant] = useState<Grant | null>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [expanded, expand] = useState(false);

  // No shared summaries in workspace state, drafts or the Personal history cache.
  // Clear the view on blur, loss of connectivity or an unresponsive refresh.
  useFocusEffect(
    useCallback(() => {
      let version = 0;
      let timer: ReturnType<typeof setTimeout>;
      let timeout: ReturnType<typeof setTimeout>;
      function clear() {
        version++;
        clearTimeout(timer);
        clearTimeout(timeout);
        setGrant(undefined);
      }
      async function read() {
        const token = ++version;
        timeout = setTimeout(() => {
          clear();
          setFailed(true);
        }, 8000);
        try {
          const { data, error } = await supabase.rpc(
            "coach_client_connection_v1",
            {
              p_user_id: ownerId,
              p_client_id: clientId,
            },
          );
          if (token !== version) return;
          clearTimeout(timeout);
          if (error) throw error;
          setGrant(data);
          if (data)
            timer = setTimeout(read, data.status === "active" ? 5000 : 30000);
        } catch {
          if (token !== version) return;
          clear();
          setFailed(true);
        }
      }
      function resume() {
        clear();
        setFailed(false);
        void read();
      }
      resume();
      const sub = AppState.addEventListener("change", (state) => {
        if (state === "active") resume();
        else clear();
      });
      return () => {
        sub?.remove();
        clear();
      };
    }, [ownerId, clientId, attempt]),
  );

  if (failed)
    return (
      <Card>
        <T muted>Couldn’t check Personal sharing.</T>
        <Button
          title="Try again"
          secondary
          onPress={() => retry((n) => n + 1)}
        />
      </Card>
    );
  if (grant === undefined) return <T muted>Checking Personal sharing…</T>;
  if (!grant) return <T muted>No Personal account connected.</T>;
  if (grant.status === "pending")
    return (
      <Card>
        <T strong>Invitation pending</T>
        <T muted>
          {clientId === "self"
            ? "Open Today, tap Personal mode, then open My Coach to respond."
            : "This client can respond in My Coach. Personal workouts stay private until shared."}
        </T>
      </Card>
    );
  const { strength, cardio, history } = grant.sharing;
  const categories = [strength && "Strength", cardio && "Cardio"].filter(
    Boolean,
  );
  return (
    <Card>
      <T strong>Personal account connected</T>
      <T muted>
        {categories.length
          ? categories.join(" and ") + " · " + periods[history]
          : "Workout sharing is off."}
      </T>
      {!!categories.length && !grant.workouts.length && (
        <T muted>No shared workouts yet.</T>
      )}
      {grant.workouts.slice(0, expanded ? undefined : 3).map((workout, i) => (
        <React.Fragment key={i}>
          <T strong>{workout.title}</T>
          <T muted size={15}>
            {[
              date(workout.when, true),
              strength &&
                workout.sets != null &&
                workout.sets + (workout.sets === 1 ? " set" : " sets"),
              cardio && workout.distance != null && workout.distance + " km",
            ]
              .filter(Boolean)
              .join(" · ")}
          </T>
        </React.Fragment>
      ))}
      {grant.workouts.length > 3 && (
        <Button
          secondary
          title={expanded ? "Show fewer workouts" : "Show all shared workouts"}
          onPress={() => expand(!expanded)}
        />
      )}
    </Card>
  );
}
