import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { AppState } from "react-native";
import { useAuth } from "@/lib/authContext";
import { supabase } from "@/lib/supabase";

export type Sharing = {
  strength: boolean;
  cardio: boolean;
  history: "connection" | "four_weeks" | "three_months" | "all";
};

export type Connection = {
  id: string;
  revision: number;
  coach: string;
  expiresAt: string;
  status: "pending" | "active";
  sharing: Sharing;
  bookings: {
    when: number;
    minutes: number;
    location: string;
    service: string;
    state: string;
  }[];
  assignments: { when: number; title: string }[];
};

type Action = "accept" | "decline" | "update" | "disconnect";

// The route and tab entry points are keyed by the authenticated account.
export function useMyCoach() {
  const userId = useAuth().session?.user.id;
  const [data, setData] = useState<Connection | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef(0);
  const writing = useRef(false);
  const focused = useRef(false);

  const refresh = useCallback(async () => {
    if (!userId || writing.current || !focused.current) return;
    const token = ++request.current;
    setLoading(true);
    setError(false);
    try {
      const result = await supabase.rpc("my_coach_v1", { p_user_id: userId });
      if (result.error) throw result.error;
      if (request.current === token) setData(result.data);
    } catch {
      if (request.current === token) {
        // Leave a same-account editor mounted across a network interruption.
        setError(true);
      }
    } finally {
      if (request.current === token) setLoading(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      void refresh();
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") void refresh();
      });
      return () => {
        focused.current = false;
        request.current++;
        subscription?.remove();
      };
    }, [refresh]),
  );

  useEffect(() => {
    if (data?.status !== "pending") return;
    const remaining = Date.parse(data.expiresAt) - Date.now();
    if (remaining <= 0) return;
    const timer = setTimeout(refresh, remaining + 100);
    return () => clearTimeout(timer);
  }, [data, refresh]);

  async function submit(action: Action, sharing: Sharing) {
    if (!focused.current || !userId || !data || loading || writing.current)
      return false;
    writing.current = true;
    setSaving(true);
    setError(false);
    try {
      const result = await supabase.rpc("respond_to_coach_v1", {
        p_user_id: userId,
        p_id: data.id,
        p_revision: data.revision,
        p_action: action,
        p_strength: sharing.strength,
        p_cardio: sharing.cardio,
        p_history: sharing.history,
      });
      if (result.error) throw result.error;
    } catch {
      // Keep the consent draft intact. A retry can never overwrite a newer revision.
      setError(true);
      return false;
    } finally {
      writing.current = false;
      setSaving(false);
    }
    await refresh();
    return true;
  }

  return { data, loading, saving, error, refresh, submit };
}
