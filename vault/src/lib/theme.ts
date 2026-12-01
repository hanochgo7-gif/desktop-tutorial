"use client";
import { useSyncExternalStore } from "react";

// Theme without a client-rendered <script>: the root layout's head script applies the stored choice before paint
// (dark unless the user chose light); this hook reads and changes it.
export type Theme = "dark" | "light";
const EVENT = "vault-theme";
const read = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");
const subscribe = (cb: () => void) => { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); };

export function setTheme(t: Theme) {
  document.documentElement.classList.toggle("dark", t === "dark");
  document.documentElement.style.colorScheme = t;
  try { localStorage.setItem("theme", t); } catch { /* private mode: the choice lasts for this page */ }
  window.dispatchEvent(new Event(EVENT));
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, read, () => "dark" as Theme);
  return { theme, setTheme };
}

export const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");var d=t!=="light";var e=document.documentElement;e.classList.toggle("dark",d);e.style.colorScheme=d?"dark":"light"}catch(_){}`;
