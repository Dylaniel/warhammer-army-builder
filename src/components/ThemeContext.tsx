'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { getBrowserStorage } from '../utils/browserStorage';

export type Theme = 'dark' | 'light';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const [theme, setTheme] = useState<Theme>('dark');

  useEffect(() => {
    // Blocked storage (reading `localStorage` throws): keep the default theme.
    const storage = typeof window !== 'undefined' ? getBrowserStorage(window) : null;
    let stored: string | null = null;
    try {
      stored = storage?.getItem('theme') ?? null;
    } catch {
      stored = null;
    }
    if (stored === 'light' || stored === 'dark') {
      setTheme(stored);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        getBrowserStorage(window)?.setItem('theme', theme);
      } catch {
        // Storage refused the write: the theme still applies for this visit.
      }
      document.documentElement.classList.remove('light', 'dark');
      document.documentElement.classList.add(theme);
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
};
