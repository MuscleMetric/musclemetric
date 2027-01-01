import { createContext, useContext } from "react";
import { supabase } from "@/lib/supabase";
import { validateWorkspace } from "./validate";
import { createWorkspace } from "./workspace";
import { Workspace, Client, uid } from "./model";
import type { Dialog } from "./ui";

export type Page = {
  screen:
    | "Insights"
    | "Today"
    | "Live"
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
  ownerId?: string;
  liveSlotId?: string;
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
  ) {
    // Only initialise an explicitly granted, empty workspace. Profile edits
    // must never rename an existing client or grant access to Coach.
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("name,username")
      .eq("id", id)
      .maybeSingle();
    const name = profile?.name?.trim() || profile?.username?.trim();
    if (profileError || !name)
      throw Error(
        "Unable to load your profile. Check your Personal profile and retry.",
      );
    return persist(id, data.revision, createWorkspace(name));
  }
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
