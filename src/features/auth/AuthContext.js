import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { guessTimeZone, localDay } from "../../lib/day";
import { api, readToken, writeToken } from "./api";

function withZone(payload = {}) {
  return { ...payload, timeZone: guessTimeZone() };
}

function mePath() {
  return `/me?timeZone=${encodeURIComponent(guessTimeZone())}`;
}

const AuthContext = createContext(null);

function applySocial(data, setUser) {
  if (data?.user) {
    setUser(data.user);
  }
  return {
    friends: data?.friends || [],
    incoming: data?.incoming || [],
    outgoing: data?.outgoing || [],
    status: data?.status || "",
  };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState("");
  const [booting, setBooting] = useState(true);
  const [emailCode, setEmailCode] = useState("");

  useEffect(() => {
    let alive = true;
    readToken()
      .then((saved) => {
        if (!alive) {
          return null;
        }
        if (!saved) {
          setBooting(false);
          return null;
        }
        return api(mePath(), { token: saved }).then((data) => {
          if (!alive) {
            return;
          }
          setToken(saved);
          setUser(data.user);
        });
      })
      .catch((err) => {
        // Стираем токен только если сервер точно его отверг.
        // При холодном старте Render или пропаже сети сессия должна выжить.
        if (err?.status === 401 || err?.status === 403) {
          writeToken("");
        }
      })
      .finally(() => {
        if (alive) {
          setBooting(false);
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!token) {
      return undefined;
    }
    let day = localDay(guessTimeZone());
    const id = setInterval(() => {
      const next = localDay(guessTimeZone());
      if (next === day) {
        return;
      }
      day = next;
      api(mePath(), { token })
        .then((data) => setUser(data.user))
        .catch(() => {});
    }, 15000);
    return () => clearInterval(id);
  }, [token]);

  const register = useCallback(async (payload) => {
    const data = await api("/register", { method: "POST", body: withZone(payload) });
    await writeToken(data.token);
    setToken(data.token);
    setUser(data.user);
    setEmailCode(data.code || "");
    return data.user;
  }, []);

  const login = useCallback(async (payload) => {
    const data = await api("/login", { method: "POST", body: withZone(payload) });
    await writeToken(data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const requestPasswordReset = useCallback(
    async (email) => api("/password/forgot", { method: "POST", body: { email } }),
    []
  );

  const resetPassword = useCallback(async (payload) => {
    const data = await api("/password/reset", { method: "POST", body: payload });
    await writeToken(data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const verifyEmail = useCallback(
    async (code) => {
      const data = await api("/email/verify", { method: "POST", token, body: { token, code } });
      setUser(data.user);
      setEmailCode("");
      return data.user;
    },
    [token]
  );

  const resendEmailCode = useCallback(async () => {
    const data = await api("/email/resend", { method: "POST", token, body: { token } });
    setEmailCode(data.code || "");
    return data;
  }, [token]);

  const logout = useCallback(async () => {
    try {
      await api("/logout", { method: "POST", token, body: { token } });
    } catch {
      // Выходим даже если сеть моргнула.
    }
    await writeToken("");
    setToken("");
    setUser(null);
    setEmailCode("");
  }, [token]);

  const completeOnboarding = useCallback(
    async (payload) => {
      const data = await api("/me", {
        method: "PATCH",
        token,
        body: withZone({ ...payload, token, onboardingDone: true }),
      });
      setUser(data.user);
      return data.user;
    },
    [token]
  );

  const patch = useCallback(
    async (payload) => {
      const data = await api("/me", { method: "PATCH", token, body: withZone({ ...payload, token }) });
      setUser(data.user);
      return data.user;
    },
    [token]
  );

  const refresh = useCallback(async () => {
    if (!token) {
      return null;
    }
    const data = await api(mePath(), { token });
    setUser(data.user);
    return data.user;
  }, [token]);

  const searchPeople = useCallback(
    async (query) => {
      const data = await api(`/people?q=${encodeURIComponent(query)}`, { token });
      return data.people || [];
    },
    [token]
  );

  const getPerson = useCallback(
    async (id) => {
      const data = await api(`/people/${id}`, { token });
      return data.person || null;
    },
    [token]
  );

  const listFriends = useCallback(async () => {
    const data = await api("/friends", { token });
    return {
      friends: data.friends || [],
      incoming: data.incoming || [],
      outgoing: data.outgoing || [],
      status: data.status || "",
    };
  }, [token]);

  const requestFriend = useCallback(
    async (id) => {
      const data = await api("/friends", { method: "POST", token, body: { token, id } });
      return applySocial(data, setUser);
    },
    [token]
  );

  const acceptFriend = useCallback(
    async (id) => {
      const data = await api(`/friends/${id}/accept`, { method: "POST", token, body: { token } });
      return applySocial(data, setUser);
    },
    [token]
  );

  const declineFriend = useCallback(
    async (id) => {
      const data = await api(`/friends/${id}/decline`, { method: "POST", token, body: { token } });
      return applySocial(data, setUser);
    },
    [token]
  );

  const removeFriend = useCallback(
    async (id) => {
      const data = await api(`/friends/${id}`, { method: "DELETE", token, body: { token } });
      return applySocial(data, setUser);
    },
    [token]
  );

  const nudgeFriend = useCallback(
    async (id) => {
      await api(`/friends/${id}/nudge`, { method: "POST", token, body: { token } });
    },
    [token]
  );

  const ackNudges = useCallback(async () => {
    const data = await api("/me", { method: "PATCH", token, body: withZone({ token, nudgeSeen: true }) });
    setUser(data.user);
    return data.user;
  }, [token]);

  const value = useMemo(
    () => ({
      user,
      token,
      booting,
      emailCode,
      register,
      login,
      requestPasswordReset,
      resetPassword,
      verifyEmail,
      resendEmailCode,
      logout,
      completeOnboarding,
      patch,
      refresh,
      searchPeople,
      getPerson,
      listFriends,
      requestFriend,
      acceptFriend,
      declineFriend,
      removeFriend,
      nudgeFriend,
      ackNudges,
    }),
    [
      user,
      token,
      booting,
      emailCode,
      register,
      login,
      requestPasswordReset,
      resetPassword,
      verifyEmail,
      resendEmailCode,
      logout,
      completeOnboarding,
      patch,
      refresh,
      searchPeople,
      getPerson,
      listFriends,
      requestFriend,
      acceptFriend,
      declineFriend,
      removeFriend,
      nudgeFriend,
      ackNudges,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth только внутри AuthProvider");
  }
  return ctx;
}
