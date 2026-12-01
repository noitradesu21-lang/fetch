import { getCurrentWindow } from "@tauri-apps/api/window";

/** Fetch is dark-only: apply the dark theme once at startup. */
export function initTheme() {
  document.documentElement.dataset.theme = "dark";
  try {
    void getCurrentWindow()
      .setTheme("dark")
      .catch(() => undefined);
  } catch {
    // Not running inside Tauri (web preview); CSS still applies.
  }
}
