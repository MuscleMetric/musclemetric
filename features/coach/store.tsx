import React, { useEffect, useState, createContext, useContext } from "react";
import { useRouter } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/authContext";
import { validateWorkspace } from "./validate";
import { createWorkspace } from "./workspace";
import { Workspace, Client, uid } from "./model";
import { Button, Dialog } from "./ui";

export type Page = {
  screen:
    | "Today"
    | "Clients"
    | "Calendar"
    | "Library"
    | "Client"
    | "Workout"
    | "History"
    | "Booking"
    | "Programme"
    | "Form"
    | "Check-in"
    | "Intake";
  id?: string;
  client?: string;
  preview?: boolean;
  assignment?: string;
  section?: string;
  query?: string;
};
export type Store = {
  w: Workspace;
  page: Page;
  open: (page: Page) => void;
  back: () => void;
  remember: (values: Pick<Page, "section" | "query">) => void;
  edit: (d: Dialog) => void;
  save: (next: Workspace) => Promise<void>;
  update: (c: Client) => Promise<void>;
  run: (p: Promise<void>, after?: () => void) => void;
  busy: boolean;
};
export const Context = createContext<Store | null>(null);
export function useCoach() {
  const store = useContext(Context);
  if (!store) throw Error("Missing workspace");
  return store;
}
export function useClient() {
  const { w, page } = useCoach();
  return w.clients.find((c) => c.id === page.client)!;
}

export function CoachSwitch() {
  const { session } = useAuth(),
    id = session?.user.id,
    router = useRouter();
  const [allowed, set] = useState<string>();
  useEffect(() => {
    let active = true;
    set(undefined);
    if (id)
      void supabase
        .from("coach_workspaces")
        .select("owner_id")
        .eq("owner_id", id)
        .maybeSingle()
        .then(
          ({ data, error }) => {
            if (active && !error) set(data?.owner_id);
          },
          () => {
            if (active) set(undefined);
          },
        );
    return () => {
      active = false;
    };
  }, [id]);
  return id && allowed === id ? (
    <Button
      icon="swap-horizontal"
      title="Switch to Coach"
      onPress={() => router.push("/coach")}
    />
  ) : null;
}
export type Snapshot = { workspace: Workspace; revision: number };
export async function loadWorkspace(id: string): Promise<Snapshot | null> {
  const { data, error } = await supabase
    .from("coach_workspaces")
    .select("revision,workspace")
    .eq("owner_id", id)
    .maybeSingle();
  if (error) throw Error("Unable to connect to Coach. Check your connection.");
  if (!data) return null;
  if (
    data.revision === 0 &&
    data.workspace &&
    !Array.isArray(data.workspace) &&
    !Object.keys(data.workspace).length
  )
    return persist(id, data.revision, createWorkspace());
  if (data.workspace?.version !== 2)
    throw Error("Update MuscleMetric to open this workspace.");
  validateWorkspace(data.workspace);
  return data;
}
export async function persist(
  id: string,
  revision: number,
  workspace: Workspace,
) {
  // Correlate an uncertain response with the exact write, even when another
  // device attempted to advance the same revision.
  const writeId = uid();
  const document = { ...workspace, writeId };
  const { data, error } = await supabase
    .from("coach_workspaces")
    .update({ workspace: document, revision: revision + 1 })
    .eq("owner_id", id)
    .eq("revision", revision)
    .select("revision")
    .maybeSingle();
  if (error) {
    const verified = await Promise.resolve(
      supabase
        .from("coach_workspaces")
        .select("revision")
        .eq("owner_id", id)
        .eq("revision", revision + 1)
        .eq("workspace->>writeId", writeId)
        .maybeSingle(),
    ).catch(() => null);
    if (verified?.data && !verified.error)
      return { workspace: document, revision: revision + 1 };
    throw Error("Save failed. Check your connection and try again.");
  }
  if (!data)
    throw Error("Workspace changed or access expired. Reopen Coach to reload.");
  return { workspace: document, revision: data.revision as number };
}
