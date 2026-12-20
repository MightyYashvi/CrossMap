"use client";

import { useSyncExternalStore } from "react";

// Which rulebooks the user picked on the first screen. Kept in localStorage (no logins).
const KEY = "crossmap.docs";
const DEFAULT = ["FFFM-A", "FF-B", "IM"];
const listeners = new Set<() => void>();
let cache: string[] | null = null;

function read(): string[] {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    cache = Array.isArray(v) && v.length ? v : DEFAULT;
  } catch {
    cache = DEFAULT;
  }
  return cache!;
}

export function setSelectedDocs(docs: string[]) {
  cache = docs;
  localStorage.setItem(KEY, JSON.stringify(docs));
  listeners.forEach((l) => l());
}

export function useSelectedDocs(): string[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => DEFAULT,
  );
}

/** Small persistent set (e.g. ticked checklist items). */
export function useStoredSet(key: string) {
  const k = "crossmap." + key;
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(k) || "[]", () => "[]");
  const set = new Set<string>(JSON.parse(raw));
  const toggle = (id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    localStorage.setItem(k, JSON.stringify([...next]));
    listeners.forEach((l) => l());
  };
  return [set, toggle] as const;
}
