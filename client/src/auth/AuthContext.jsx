import { createContext, useContext, useEffect, useState } from "react";
import { clearStoredToken, getStoredToken, request, TOKEN_KEY } from "../api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getStoredToken()) {
      setLoading(false);
      return;
    }

    request("/auth/me")
      .then((result) => setUser(result.user))
      .catch(() => clearStoredToken())
      .finally(() => setLoading(false));
  }, []);

  const authenticate = (result, remember = true) => {
    clearStoredToken();
    const storage = remember ? localStorage : sessionStorage;
    storage.setItem(TOKEN_KEY, result.token);
    setUser(result.user);
  };

  const logout = () => {
    clearStoredToken();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, authenticate, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
