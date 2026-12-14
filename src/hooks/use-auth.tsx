import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

type AuthState = { session: Session | null; loading: boolean; isAdmin: boolean; roles: string[] };
const Ctx = createContext<AuthState>({ session: null, loading: true, isAdmin: false, roles: [] });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<string[]>([]);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      setLoading(false);
    });
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const uid = session?.user.id;
    if (!uid) { setRoles([]); return; }
    void supabase.from("user_roles").select("role").eq("user_id", uid).then(({ data }) => {
      setRoles((data ?? []).map((r) => r.role));
    });
  }, [session?.user.id]);

  return <Ctx.Provider value={{ session, loading, roles, isAdmin: roles.includes("admin") }}>{children}</Ctx.Provider>;
}
export function useAuth() {
  return useContext(Ctx);
}
