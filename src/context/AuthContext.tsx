import { Session, User } from "@supabase/supabase-js";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { UserProfile, UserRole } from "../constants/types";
import { supabase } from "../lib/supabase";

export type { UserProfile, UserRole };

interface AuthContextType {
  user: User | null;
  userProfile: UserProfile | null;
  session: Session | null;
  role: UserRole;
  isAdmin: boolean;
  isLoading: boolean;
  isRoleLoading: boolean;
  refreshServerProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

/**
 * Menentukan peran hanya dari sumber yang dikelola server:
 * 1) baris `public.app_users` di database, atau
 * 2) `user.app_metadata.role` (hanya dapat diubah oleh service_role Supabase).
 * Tidak pernah mempercayai `user_metadata.role` atau pola alamat email.
 */
export function resolveServerUserRole(
  serverRole: unknown,
  appMetadataRole?: unknown
): UserRole {
  if (serverRole === "admin" || appMetadataRole === "admin") {
    return "admin";
  }
  return "user";
}

function buildFallbackProfile(user: User | null): UserProfile | null {
  if (!user) return null;
  const email = (user.email ?? "").trim().toLowerCase();
  const fullName =
    typeof user.user_metadata?.full_name === "string" &&
    user.user_metadata.full_name.trim().length > 0
      ? user.user_metadata.full_name.trim()
      : email.split("@")[0] || "Pengguna";

  return {
    id: user.id,
    name: fullName,
    email,
    role: resolveServerUserRole(undefined, user.app_metadata?.role),
    is_blocked: false,
    warning_count: 0,
  };
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  userProfile: null,
  session: null,
  role: "user",
  isAdmin: false,
  isLoading: true,
  isRoleLoading: true,
  refreshServerProfile: async () => {},
  signOut: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [serverProfile, setServerProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRoleLoading, setIsRoleLoading] = useState(true);

  const loadServerProfile = useCallback(async (authUser: User | null) => {
    if (!authUser) {
      setServerProfile(null);
      setIsRoleLoading(false);
      return;
    }

    setIsRoleLoading(true);
    const cleanEmail = (authUser.email ?? "").trim().toLowerCase();
    const fallback = buildFallbackProfile(authUser);

    try {
      const { data: byAuthId, error: authErr } = await supabase
        .from("app_users")
        .select(
          "id, auth_id, email, name, role, is_blocked, warning_count, last_warning_reason, last_login_at"
        )
        .eq("auth_id", authUser.id)
        .maybeSingle();

      let row = !authErr && byAuthId ? byAuthId : null;

      if (!row && cleanEmail) {
        const { data: byEmail, error: emailErr } = await supabase
          .from("app_users")
          .select(
            "id, auth_id, email, name, role, is_blocked, warning_count, last_warning_reason, last_login_at"
          )
          .eq("email", cleanEmail)
          .maybeSingle();

        if (!emailErr && byEmail) {
          row = byEmail;
        }
      }

      if (row) {
        setServerProfile({
          id: authUser.id,
          name:
            typeof row.name === "string" && row.name.trim().length > 0
              ? row.name.trim()
              : fallback?.name ?? "Pengguna",
          email: cleanEmail || String(row.email || "").trim().toLowerCase(),
          role: resolveServerUserRole(row.role, authUser.app_metadata?.role),
          is_blocked: Boolean(row.is_blocked),
          warning_count:
            typeof row.warning_count === "number" ? row.warning_count : 0,
          last_warning_reason:
            typeof row.last_warning_reason === "string"
              ? row.last_warning_reason
              : undefined,
          last_login_at:
            typeof row.last_login_at === "string"
              ? row.last_login_at
              : undefined,
        });
      } else {
        setServerProfile(fallback);
      }
    } catch (err) {
      console.warn("Gagal memuat peran server dari app_users:", err);
      setServerProfile(fallback);
    } finally {
      setIsRoleLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data: { session: activeSession } }) => {
        if (!active) return;
        const nextUser = activeSession?.user ?? null;
        setSession(activeSession);
        setUser(nextUser);
        setIsLoading(false);
        void loadServerProfile(nextUser);
      })
      .catch((err: unknown) => {
        console.warn("Gagal memeriksa sesi auth:", err);
        if (active) {
          setIsLoading(false);
          setIsRoleLoading(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      const nextUser = nextSession?.user ?? null;
      setSession(nextSession);
      setUser(nextUser);
      setIsLoading(false);
      void loadServerProfile(nextUser);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadServerProfile]);

  const refreshServerProfile = useCallback(async () => {
    await loadServerProfile(user);
  }, [loadServerProfile, user]);

  const signOut = async () => {
    setIsLoading(true);
    try {
      await supabase.auth.signOut();
    } finally {
      setUser(null);
      setSession(null);
      setServerProfile(null);
      setIsRoleLoading(false);
      setIsLoading(false);
    }
  };

  const userProfile = useMemo(() => {
    if (!user) return null;
    return serverProfile ?? buildFallbackProfile(user);
  }, [user, serverProfile]);

  // Bila peran belum termuat dari server, jangan beri akses admin
  const role: UserRole =
    isRoleLoading || !userProfile ? "user" : userProfile.role;
  const isAdmin = !isRoleLoading && role === "admin";

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        session,
        role,
        isAdmin,
        isLoading,
        isRoleLoading,
        refreshServerProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
