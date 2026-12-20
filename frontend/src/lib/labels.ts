import type { Label, Match, Side } from "./api";

export type ShownLabel = Label | "not_covered";

/** Our words and GECA's words for the same idea. */
export const LABELS: Record<ShownLabel, { name: string; geca: string; meaning: string; cls: string; dot: string }> = {
  equivalent: {
    name: "Equivalent",
    geca: "Shared",
    meaning: "Same rule",
    cls: "bg-positive-soft text-positive-fg border-positive-line",
    dot: "bg-positive",
  },
  stricter: {
    name: "Stricter",
    geca: "Tiered",
    meaning: "Same rule, tougher version",
    cls: "bg-caution-soft text-caution-fg border-caution-line",
    dot: "bg-caution",
  },
  conflicting: {
    name: "Conflicting",
    geca: "Inconsistent",
    meaning: "Same topic, different or clashing wording",
    cls: "bg-critical-soft text-critical-fg border-critical-line",
    dot: "bg-critical",
  },
  not_covered: {
    name: "Not covered",
    geca: "Unique",
    meaning: "Only one rulebook has it",
    cls: "bg-neutral-soft text-neutral-fg border-neutral-line",
    dot: "bg-neutral",
  },
  no_match: {
    name: "No match",
    geca: "",
    meaning: "Not the same rule",
    cls: "bg-surface text-fg-muted border-line",
    dot: "bg-line-strong",
  },
};

/** Same as backend store.final_label: a person's correction beats the AI; rejected = no match. */
export function finalLabel(m: Match): Label {
  if (m.status === "rejected") return "no_match";
  return m.human_label || m.label;
}

export function finalSide(m: Match): Side | null {
  if (finalLabel(m) !== "stricter") return null;
  return m.human_stricter_side || m.stricter_side || null;
}

export function pretty(s: string | undefined | null) {
  if (!s) return "";
  return s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** Law sections that define terms or deal with penalties, not things a company has to do. */
export const BACKGROUND_TOPICS = new Set(["definitions_scope", "enforcement_penalties", "regulator_admin"]);
export const isBackground = (topic: string) => BACKGROUND_TOPICS.has(topic);

export const FAMILY_NAMES: Record<string, string> = {
  ecolabel: "GECA ecolabel standards",
  privacy: "Privacy laws",
};

/** What the short rulebook codes stand for. Short names fit beside a badge; full names go in tooltips. */
export const DOC_NAMES: Record<string, { short: string; full: string }> = {
  "FFFM-A": { short: "Furniture & Mattresses, Level A", full: "GECA Furniture, Fittings, Foam & Mattresses (Level A)" },
  "FF-B": { short: "Furniture & Fittings, Level B", full: "GECA Furniture & Fittings (Level B)" },
  IM: { short: "Infant Mattresses", full: "GECA Infant Mattresses" },
  PDPA: { short: "Singapore privacy law", full: "Singapore Personal Data Protection Act 2012" },
  DPDP: { short: "India privacy law", full: "India Digital Personal Data Protection Act 2023" },
};
export const docShort = (d: string) => DOC_NAMES[d]?.short || d;
export const docFull = (d: string) => DOC_NAMES[d]?.full || d;

/** One plain sentence for what a match means, e.g. "FF-B asks for more". */
export function verdict(m: Match): string {
  const l = finalLabel(m);
  const side = finalSide(m);
  if (l === "equivalent") return "Both ask for the same thing";
  if (l === "stricter") return side ? `${side === "a" ? m.doc_a : m.doc_b} asks for more` : "One asks for more than the other";
  if (l === "conflicting") return "They disagree: read both before acting";
  return "Not the same rule after all";
}

/** The AI writes "Rule A" / "Rule B"; say which rulebook it means instead. */
export function plainReason(m: Match): string {
  return (m.reason || "")
    .replace(/\b[Rr]ule A\b/g, m.doc_a)
    .replace(/\b[Rr]ule B\b/g, m.doc_b)
    .replace(/\b(making|so|thus|therefore) A\b/g, `$1 ${m.doc_a}`)
    .replace(/\b(making|so|thus|therefore) B\b/g, `$1 ${m.doc_b}`)
    .replace(/\b(than|while|whereas|and) B\b/g, `$1 ${m.doc_b}`)
    .replace(/\b(than|while|whereas|and) A\b/g, `$1 ${m.doc_a}`)
    .replace(/(^|[.;] )A (requires|has|sets|allows|covers|is|only|permits|demands|asks)\b/g, `$1${m.doc_a} $2`)
    .replace(/(^|[.;] )B (requires|has|sets|allows|covers|is|only|permits|demands|asks)\b/g, `$1${m.doc_b} $2`);
}

/** "WARRANTY" -> "Warranty"; leaves mixed-case titles alone. */
export function titleCase(s: string | undefined | null) {
  if (!s) return "";
  return s === s.toUpperCase() ? s.toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : s;
}
