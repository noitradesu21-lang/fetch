import { getCurrentWindow } from "@tauri-apps/api/window";

/** Fetch uses a single pastel light theme: apply it once at startup. */
export function initTheme() {
  document.documentElement.dataset.theme = "light";
  try {
    void getCurrentWindow()
      .setTheme("light")
      .catch(() => undefined);
  } catch {
    // Not running inside Tauri (web preview); CSS still applies.
  }
}
