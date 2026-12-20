"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

// Light/dark is decided by CSS alone (color-scheme + light-dark() in src/styles/themes.css):
// with no class on <html> the page is dark, so the first paint needs no JavaScript.
// This toggle only adds an override class (mode-light / mode-system) and remembers it.
type Mode = "dark" | "light" | "system";
const KEY = "crossmap.mode";
const listeners = new Set<() => void>();

function read(): Mode {
  const v = localStorage.getItem(KEY);
  return v === "light" || v === "system" ? v : "dark";
}

function apply(mode: Mode) {
  const root = document.documentElement;
  root.classList.remove("mode-light", "mode-system", "mode-dark");
  if (mode !== "dark") root.classList.add(`mode-${mode}`);
}

function setMode(mode: Mode) {
  if (mode === "dark") localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, mode);
  apply(mode);
  listeners.forEach((l) => l());
}

const OPTIONS: { mode: Mode; label: string; Icon: typeof Sun }[] = [
  { mode: "dark", label: "Dark", Icon: Moon },
  { mode: "light", label: "Light", Icon: Sun },
  { mode: "system", label: "Match my device", Icon: Monitor },
];

export function ModeToggle() {
  const mode = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => "dark" as Mode,
  );

  // Re-apply a saved override after hydration (the server HTML can't know it).
  useEffect(() => apply(read()), []);

  return (
    <div role="radiogroup" aria-label="Colour mode" className="flex shrink-0 rounded-lg border p-0.5">
      {OPTIONS.map(({ mode: m, label, Icon }) => (
        <button
          key={m}
          role="radio"
          aria-checked={mode === m}
          title={label}
          onClick={() => setMode(m)}
          className={cn(
            "grid size-7 place-items-center rounded-md text-fg-muted transition-colors duration-150 hover:text-fg",
            mode === m && "bg-sunken text-fg",
          )}
        >
          <Icon className="size-3.5" aria-hidden />
          <span className="sr-only">{label}</span>
        </button>
      ))}
    </div>
  );
}
