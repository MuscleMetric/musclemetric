// lib/supabase.ts
import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";

const SUPABASE_URL = "https://cpzgnhchdpkxnebjsyyi.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNwemduaGNoZHBreG5lYmpzeXlpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjAwMzU1NTYsImV4cCI6MjA3NTYxMTU1Nn0.hmDtqnRzofHJ2Zg2AMyF1jY1Et6MPocJehZAfJYHzK8";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  ...(__DEV__ && process.env.EXPO_PUBLIC_PREVIEW_LOADING === "1" ? {
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : "url" in input ? input.url : input.href;
        const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
        const path = new URL(url).pathname;
        const read = path.startsWith("/rest/v1/") && (method === "GET" || method === "HEAD" ||
          (method === "POST" && path.startsWith("/rest/v1/rpc/get_")));
        if (read) await new Promise(resolve => setTimeout(resolve, 3000));
        return fetch(input, init);
      },
    },
  } : {}),
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: "pkce",
  },
});
