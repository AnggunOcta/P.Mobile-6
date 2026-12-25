import { Session, User } from "@supabase/supabase-js";
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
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
  signOut: () => Promise<void>;
}

function resolveUserRole(user: User | null): UserRole {
  const metaRole = user?.user_metadata?.role;
  if (metaRole === "admin") return "admin";
  if (metaRole === "user") return "user";
  const email = user?.email?.toLowerCase() ?? "";
  if (email.startsWith("admin@") || email.includes(".admin@")) {
    return "admin";
  }
  return "user";
}

function buildUserProfile(user: User | null): UserProfile | null {
  if (!user) return null;
  const email = user.email ?? "";
  const fullName =
    typeof user.user_metadata?.full_name === "string" &&
    user.user_metadata.full_name.trim().length > 0
      ? user.user_metadata.full_name.trim()
      : email.split("@")[0] || "Pengguna";

  const warningCount =
    typeof user.user_metadata?.warning_count === "number"
      ? user.user_metadata.warning_count
      : 0;

  return {
    id: user.id,
    name: fullName,
    email,
    role: resolveUserRole(user),
    is_blocked: Boolean(user.user_metadata?.is_blocked),
    warning_count: warningCount,
  };
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  userProfile: null,
  session: null,
  role: "user",
  isAdmin: false,
  isLoading: true,
  signOut: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data: { session: activeSession } }) => {
        if (!active) return;
        setSession(activeSession);
        setUser(activeSession?.user ?? null);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        console.warn("Gagal memeriksa sesi auth:", err);
        if (active) setIsLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      setIsLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    setIsLoading(true);
    try {
      await supabase.auth.signOut();
    } finally {
      setUser(null);
      setSession(null);
      setIsLoading(false);
    }
  };

  const userProfile = useMemo(() => buildUserProfile(user), [user]);
  const role: UserRole = userProfile?.role ?? "user";
  const isAdmin = role === "admin";

  return (
    <AuthContext.Provider
      value={{ user, userProfile, session, role, isAdmin, isLoading, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
