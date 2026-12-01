import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

export type Theme = "system" | "light" | "dark";

const STORAGE_KEY = "fetch-theme";
const THEME_EVENT = "fetch-theme-change";

export function resolveTheme(theme: Theme): "light" | "dark" {
  if (theme === "dark") return "dark";
  if (theme === "light") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function apply(theme: Theme) {
  const resolved = resolveTheme(theme);
  document.documentElement.dataset.theme = resolved;
  try {
    void getCurrentWindow()
      .setTheme(resolved)
      .catch(() => undefined);
  } catch {
    // Not running inside Tauri (web preview); CSS still applies.
  }
}

export function initTheme() {
  let theme: Theme = "system";
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") theme = saved;
  } catch {
    // ignore storage failures
  }
  apply(theme);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    let current: Theme = "system";
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "light" || saved === "dark" || saved === "system") current = saved;
    } catch {
      // ignore
    }
    if (current === "system") apply("system");
  });
}

function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") return saved;
  } catch {
    // ignore
  }
  return "system";
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(readTheme);
  const [resolved, setResolved] = useState<"light" | "dark">(() => resolveTheme(theme));

  // Keep every useTheme() instance in sync (sidebar toggle and Settings).
  useEffect(() => {
    const onExternal = (event: Event) => {
      const next = (event as CustomEvent<Theme>).detail;
      if (next === "light" || next === "dark" || next === "system") {
        setThemeState(next);
      }
    };
    window.addEventListener(THEME_EVENT, onExternal);
    return () => window.removeEventListener(THEME_EVENT, onExternal);
  }, []);

  useEffect(() => {
    apply(theme);
    setResolved(resolveTheme(theme));
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (theme === "system") {
        apply("system");
        setResolved(resolveTheme("system"));
      }
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);

  function setTheme(next: Theme) {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
    setThemeState(next);
    window.dispatchEvent(new CustomEvent<Theme>(THEME_EVENT, { detail: next }));
  }

  return { theme, resolved, setTheme };
}
