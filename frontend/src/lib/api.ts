"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { API_URL } from "./config";

// ---------------------------------------------------------------- types ---
// Mirror backend/crossmap/schemas.py and backend/crossmap/views.py.

export type Label = "equivalent" | "stricter" | "conflicting" | "no_match";
export type Status = "pending" | "accepted" | "rejected";
export type Side = "a" | "b";

export interface Limit {
  item: string;
  comparator: string;
  value: string;
  unit?: string | null;
  value_number?: number | null;
}

export interface Extra {
  summary: string;
  topic: string;
  requirement_type: string;
  limits: Limit[];
  banned_items: string[];
  applies_to: string[];
  evidence_types: string[];
  confidence: number;
  [key: string]: unknown; // AI-suggested extra columns land here too
}

export interface Rule {
  rule_id: string;
  source_doc: string;
  code: string;
  section: string;
  page?: number | null;
  requirement_text: string;
  original_text: string;
  evidence: { id: string; text: string }[];
  extra: Extra;
  flags: string[];
  needs_review: boolean;
}

export interface Match {
  match_id: string;
  rule_a: string;
  rule_b: string;
  doc_a: string;
  doc_b: string;
  family: string;
  label: Label;
  stricter_side?: Side | null;
  reason: string;
  confidence: number;
  similarity: number;
  needs_human: boolean;
  why_human: string[];
  status: Status;
  human_label?: Label | null;
  human_stricter_side?: Side | null;
  note: string;
  judge: string;
}

export interface MatchDetail {
  match: Match;
  rule_a: Rule | null;
  rule_b: Rule | null;
}

export interface Doc {
  doc: string;
  name: string;
  family: string;
  region: string;
  rules: number;
  rules_needing_review: number;
}

export interface Stats {
  rules: number;
  pairs_judged: number;
  matches: number;
  labels: Record<string, number>;
  needs_human: number;
  reviewed: Record<string, number>;
  judges: Record<string, number>;
}

export interface Columns {
  base: { name: string; label: string }[];
  suggested: {
    documents: string[];
    document_type?: string;
    columns: { name: string; label: string; description?: string }[];
  }[];
}

/** Short rule shape used by the views (views._brief). */
export interface Brief {
  rule_id: string;
  doc: string;
  code: string;
  section: string;
  summary: string;
  topic: string;
  limits: string[];
  evidence_types: string[];
  page?: number | null;
}

export interface Link {
  match_id: string;
  other_rule: string;
  other_doc?: string;
  label: Label;
  stricter: "this" | "other" | null;
  reason: string;
  confidence: number | null;
  needs_human: boolean;
  status: Status;
  other?: Brief;
}

export type ExpansionGroup = "new" | "tougher" | "different" | "already_covered";
export type Expansion = {
  from: string;
  to: string;
  counts: Record<ExpansionGroup, number>;
} & Record<ExpansionGroup, (Brief & { matches: Link[] })[]>;

export interface LadderCluster {
  title: string;
  topic: string;
  has_differences: boolean;
  missing_in: string[];
  steps: (Brief & { rank: number; strictness_score: number })[];
  matches: {
    match_id: string;
    rule_a: string;
    rule_b: string;
    label: Label;
    stricter_side: Side | null;
    reason: string;
    needs_human: boolean;
  }[];
}

export interface ProofItem {
  evidence_type: string;
  documents: number;
  rules: number;
  by_document: Record<string, { rule_id: string; code: string; section: string }[]>;
}

export interface ChecklistItem {
  move: string;
  why: "new" | "tougher" | "different";
  rule_id: string;
  doc: string;
  code: string;
  section: string;
  todo: string;
  topic: string;
  limits: string[];
  proof_to_keep: string[];
  compared_with: { rule_id: string; label: Label; reason: string }[];
}

export interface Checklist {
  moves: string[];
  count: number;
  items: ChecklistItem[];
  proof: ProofItem[];
  disclaimer: string;
}

// ---------------------------------------------------------------- fetch ---

export class ApiError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

// Shown to visitors; the address itself goes to the console, for the team.
const UNREACHABLE = "Live data isn't available right now: the CrossMap API isn't answering. Try again in a minute.";

// The API runs on Render's free plan, which sleeps after ~15 idle minutes and answers 502/503 (or not at all)
// for up to a minute while it wakes. Retry through that instead of showing an error: about 60 s in all.
const WAKE_RETRIES_MS = [2000, 3000, 5000, 8000, 12000, 15000, 15000];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchWaking(url: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, init);
      if (![502, 503, 504].includes(res.status) || attempt >= WAKE_RETRIES_MS.length) return res;
    } catch (e) {
      if (attempt >= WAKE_RETRIES_MS.length) throw e;
    }
    await sleep(WAKE_RETRIES_MS[attempt]);
  }
}

export async function apiGet<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetchWaking(API_URL + path, { cache: "no-store" });
  } catch {
    console.warn(`CrossMap API not reachable at ${API_URL} (set NEXT_PUBLIC_API_URL if its address changed)`);
    throw new ApiError(UNREACHABLE);
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {}
    throw new ApiError(detail || `HTTP ${res.status}`, res.status);
  }
  return res.json() as Promise<T>;
}

export async function postReview(
  matchId: string,
  body: { decision: Status; label?: Label | null; stricter_side?: Side | null; note?: string },
): Promise<MatchDetail> {
  let res: Response;
  try {
    res = await fetchWaking(`${API_URL}/matches/${encodeURIComponent(matchId)}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note: "", ...body }),
    });
  } catch {
    console.warn(`CrossMap API not reachable at ${API_URL}`);
    throw new ApiError("Your review wasn't saved: the CrossMap API isn't answering right now. Try again in a minute.");
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const b = await res.json();
      detail = typeof b.detail === "string" ? b.detail : JSON.stringify(b.detail);
    } catch {}
    throw new ApiError(detail, res.status);
  }
  invalidate(["/matches", "/review-queue", "/stats", "/checklist", "/expansion", "/ladder", "/coverage"]);
  return res.json();
}

export function exportUrl(format: "csv" | "xlsx", docs?: string[]) {
  const q = new URLSearchParams({ format });
  if (docs && docs.length) q.set("docs", docs.join(","));
  return `${API_URL}/export?${q}`;
}

// ----------------------------------------------------------- cache ---
// One shared cache for the whole session: a path is downloaded once, then reused by every page
// (GET /rules is ~150 KB gzipped and was fetched by three pages on every visit).
// Identical requests in flight share one promise; entries older than STALE_MS refresh in the background.

const STALE_MS = 60_000;
type Entry = { data?: unknown; at: number; promise?: Promise<unknown> };
const cache = new Map<string, Entry>();
const subscribers = new Set<() => void>();

function load(path: string, force = false): Promise<unknown> {
  const hit = cache.get(path);
  if (hit?.promise) return hit.promise;
  if (hit && hit.data !== undefined && !force && Date.now() - hit.at < STALE_MS) return Promise.resolve(hit.data);
  const promise = apiGet<unknown>(path).then(
    (data) => {
      cache.set(path, { data, at: Date.now() });
      return data;
    },
    (e) => {
      cache.set(path, { data: hit?.data, at: hit?.at ?? 0 });
      throw e;
    },
  );
  cache.set(path, { ...hit, at: hit?.at ?? 0, promise });
  return promise;
}

/** Drop cached responses after a change (e.g. a review), so lists don't show old labels. */
export function invalidate(prefixes: string[]) {
  for (const k of [...cache.keys()]) if (prefixes.some((p) => k.startsWith(p))) cache.delete(k);
  subscribers.forEach((f) => f());
}

/** Fetch a path on mount and whenever it changes. Pass null to skip. Cached data shows instantly. */
export function useApi<T>(path: string | null) {
  const cached = path ? (cache.get(path)?.data as T | undefined) : undefined;
  const [state, setState] = useState<{ data?: T; error?: string; path: string | null }>({ data: cached, path });
  const [tick, setTick] = useState(0);
  const force = useRef(false);
  const reload = useCallback(() => {
    force.current = true; // Retry / reload always goes to the network
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const f = () => setTick((t) => t + 1); // after invalidate(): refetch only what was dropped
    subscribers.add(f);
    return () => void subscribers.delete(f);
  }, []);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    const forced = force.current;
    force.current = false;
    load(path, forced).then(
      (data) => alive && setState({ data: data as T, path }),
      (e: Error) => alive && setState((s) => ({ data: s.path === path ? s.data : undefined, error: e.message, path })),
    );
    return () => {
      alive = false;
    };
  }, [path, tick]);

  const data = state.path === path ? state.data ?? cached : cached;
  const error = state.path === path ? state.error : undefined;
  return { data, error, loading: !!path && data === undefined && !error, reload };
}
