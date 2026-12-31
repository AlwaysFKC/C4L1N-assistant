import type { SupabaseClient, Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { C4Db } from "../core/db";
import type { Store } from "../core/store";
import type { SyncEngine, SyncState } from "../sync/engine";

export interface AppServices {
  db: C4Db;
  store: Store;
  engine: SyncEngine;
  /** Null when Supabase is not configured: the app is local-only. */
  supabase: SupabaseClient | null;
}

const Ctx = createContext<AppServices | null>(null);

export function AppProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  return <Ctx.Provider value={services}>{children}</Ctx.Provider>;
}

export function useApp(): AppServices {
  const v = useContext(Ctx);
  if (!v) throw new Error("AppProvider is missing");
  return v;
}

export function useSyncState(): SyncState {
  const { engine } = useApp();
  const [state, setState] = useState(engine.state);
  useEffect(() => engine.subscribe(setState), [engine]);
  return state;
}

/** The signed-in session, or null. Always null when Supabase is not configured. */
export function useSession(): { session: Session | null; ready: boolean } {
  const { supabase } = useApp();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [supabase]);
  return { session, ready };
}
