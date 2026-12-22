import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { isAxiosError } from "axios";
import toast from "react-hot-toast";
import { api } from "../services/api";

export interface AuthUser {
  id: number;
  cycle_day?: number;
  name?: string;
  email: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  signed: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => void;
  updateUser: (user: AuthUser) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Other tabs share the token. Revalidate before showing a different session.
    function syncSession(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === "fintrack_token" || event.key === null)) {
        window.location.reload();
      }
    }
    window.addEventListener("storage", syncSession);
    return () => window.removeEventListener("storage", syncSession);
  }, []);

  useEffect(() => {
    if (!localStorage.getItem("fintrack_token")) {
      Promise.resolve().then(() => setLoading(false));
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    api.get<AuthUser>("/auth/me", { signal })
      .then((response) => { if (!signal.aborted) setUser(response.data); })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        if (isAxiosError(error) && error.response?.status === 401) {
          localStorage.removeItem("fintrack_token");
          setUser(null);
        } else {
          console.error("Não foi possível validar a sessão com o servidor no momento.", error);
        }
      })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  async function signIn(email: string, password: string) {
    const response = await api.post<{ token: string; user: AuthUser }>("/auth/login", { email, password });
    toast.remove();
    localStorage.setItem("fintrack_token", response.data.token);
    if(localStorage.getItem("offline-owner")!==String(response.data.user.id))localStorage.removeItem("offline-owner");
    setUser(response.data.user);
  }

  function signOut() {
    localStorage.removeItem("offline-owner");
    toast.remove();
    localStorage.removeItem("fintrack_token");
    setUser(null);
  }

  function updateUser(updated: AuthUser) {
    setUser(current => current?.id === updated.id ? updated : current);
  }

  const value = useMemo(
    () => ({ user, loading, signed: Boolean(user), signIn, signOut, updateUser }),
    [user, loading],
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fbf9f4] p-6">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#c8e2d2] border-t-[#236344]" />
          <p className="mt-4 text-sm font-medium text-[#64756a]">
            Conectando ao servidor e validando sessão...
          </p>
        </div>
      </div>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth deve ser usado dentro de AuthProvider.");
  return context;
}
