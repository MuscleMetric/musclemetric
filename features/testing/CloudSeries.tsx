import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Text } from "react-native";
import { modelName } from "expo-device";
import { supabase } from "@/lib/supabase";
import { useAppTheme } from "@/lib/useAppTheme";
import { type Trial, uploadTrial } from "./validationStats";

export function CloudSeries({ trials, stop }: { trials: Trial[]; stop: () => void }) {
  const { colors } = useAppTheme();
  const [status, setStatus] = useState("Uploading…");
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const id = trials[0].time;
  useEffect(() => {
    let active = true;
    async function upload() {
      setPending(true);
      setStatus("Uploading…");
      try {
        const { error } = await supabase.rpc("sync_lidar_series", {
          series: id, model: modelName, trials: trials.map(uploadTrial),
        });
        if (error) throw error;
        if (active) setStatus(trials.length + (trials.length === 1 ? " scan" : " scans") + " synced to Supabase");
      } catch {
        if (!active) return;
        setStatus("Saved locally. Upload failed. Retrying in 30 seconds.");
        timer.current = setTimeout(upload, 30000);
      } finally {
        if (active) setPending(false);
      }
    }
    void upload();
    return () => { active = false; clearTimeout(timer.current); };
  }, [trials, id, retry]);

  async function remove() {
    clearTimeout(timer.current);
    setPending(true);
    const { error } = await supabase.from("lidar_test_sessions").delete().eq("id", id);
    if (error) setStatus("Could not delete the cloud series.");
    else stop();
    setPending(false);
  }
  return <>
    <Text style={{ color: colors.text }}>{status}</Text>
    <Button disabled={pending} title="Sync now" onPress={() => setRetry(n => n + 1)} />
    <Button disabled={pending} title="Delete this cloud series" onPress={() =>
      Alert.alert("Delete this series from Supabase?", "Local scans will remain. Sync will stop.", [
        { text: "Cancel" }, { text: "Delete", style: "destructive", onPress: remove },
      ])} />
  </>;
}
