import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

const key = "oyster.theme";
const eventName = "oyster-theme-change";
const isDark = () => document.documentElement.classList.contains("dark");

// Apply a saved choice before the first paint, including pages rendered on the server.
export const themeBootstrap = `try{if(localStorage.getItem('${key}')==='dark'){document.documentElement.classList.add('dark');document.querySelector('meta[name=theme-color]')?.setAttribute('content','#102630')}}catch{}`;

function apply(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#102630" : "#f1f8f6");
  window.dispatchEvent(new Event(eventName));
}

function subscribe(notify: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === key || event.key === null) apply(event.newValue === "dark");
  }
  window.addEventListener(eventName, notify);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(eventName, notify);
    window.removeEventListener("storage", onStorage);
  };
}

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  return <button type="button" className="theme-toggle" aria-label="Dark mode" aria-pressed={dark}
    title={dark ? "Switch to Lagoon light theme" : "Switch to Night Shift dark theme"}
    onClick={() => {
      const next = !isDark();
      try { localStorage.setItem(key, next ? "dark" : "light"); } catch { /* In-session toggling still works. */ }
      apply(next);
    }}>
    {dark ? <Sun aria-hidden="true" size={19} /> : <Moon aria-hidden="true" size={19} />}
  </button>;
}
