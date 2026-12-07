import { createContext, useContext, useEffect, useState } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('ai_study_token');
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get('/auth/me')
      .then((res) => setUser(res.data.user))
      .catch(() => localStorage.removeItem('ai_study_token'))
      .finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const res = await api.post('/auth/login', { email, password });
    localStorage.setItem('ai_study_token', res.data.token);
    setUser(res.data.user);
    return res.data.user;
  }

  async function register(payload) {
    const res = await api.post('/auth/register', payload);
    localStorage.setItem('ai_study_token', res.data.token);
    setUser(res.data.user);
    return res.data.user;
  }

  async function updateCourses(year, courseIds) {
    const res = await api.put('/auth/courses', { year, courseIds });
    setUser((prev) =>
      prev ? { ...prev, year: res.data.year, enrolledCourses: res.data.enrolledCourses } : prev
    );
    return res.data;
  }

  function logout() {
    localStorage.removeItem('ai_study_token');
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, updateCourses, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
