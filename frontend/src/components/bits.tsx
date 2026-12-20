"use client";

import Link from "next/link";
import { ArrowRight, TriangleAlert } from "lucide-react";
import { useSelectedDocs } from "@/lib/selection";
import { cn } from "@/lib/utils";
import { docFull, docShort, LABELS, type ShownLabel } from "@/lib/labels";

export function LabelBadge({
  label,
  family,
  className,
}: {
  label: ShownLabel;
  family?: string;
  className?: string;
}) {
  const l = LABELS[label];
  const geca = family === "ecolabel" && l.geca ? ` (GECA calls this "${l.geca}")` : "";
  return (
    <span
      title={l.meaning + geca}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap transition-colors",
        l.cls,
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", l.dot)} />
      {l.name}
    </span>
  );
}

// Muted, ink-like colours: one per rulebook, so the eye can follow a document across screens.
const DOC_COLORS: Record<string, string> = {
  "FFFM-A": "bg-doc-1 text-on-doc",
  "FF-B": "bg-doc-2 text-on-doc",
  IM: "bg-doc-3 text-on-doc",
  PDPA: "bg-doc-4 text-on-doc",
  DPDP: "bg-doc-5 text-on-doc",
};

export function DocBadge({ doc, className }: { doc: string; className?: string }) {
  return (
    <span
      title={docFull(doc)}
      className={cn(
        "inline-flex items-center rounded-[3px] px-1.5 py-px font-mono text-[11px] font-medium tracking-tight",
        DOC_COLORS[doc] || "bg-neutral text-on-doc",
        className,
      )}
    >
      {doc}
    </span>
  );
}

export function PageHeader({
  title,
  eyebrow,
  children,
  aside,
}: {
  title: string;
  eyebrow?: string;
  children?: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b pb-6">
      <div className="max-w-3xl">
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h1 className="text-3xl leading-tight">{title}</h1>
        {children && <div className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{children}</div>}
      </div>
      {aside}
    </div>
  );
}

/** Placeholder rows while data loads: calmer than a spinner. */
export function Loading({ what = "Loading", rows = 4 }: { what?: string; rows?: number }) {
  return (
    <div role="status" aria-label={what} className="space-y-3 py-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="surface animate-pulse p-4" style={{ animationDelay: `${i * 120}ms` }}>
          <div className="h-3 w-1/4 rounded-sm bg-muted" />
          <div className="mt-3 h-3 w-3/4 rounded-sm bg-muted" />
          <div className="mt-2 h-3 w-1/2 rounded-sm bg-muted" />
        </div>
      ))}
      <span className="sr-only">{what}…</span>
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="animate-open flex items-start gap-3 rounded-md border border-critical-line bg-critical-soft p-4 text-sm text-critical-fg">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <div className="flex-1">{error}</div>
      {onRetry && (
        <button onClick={onRetry} className="font-medium underline underline-offset-2">
          Retry
        </button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="animate-fade rounded-md border border-dashed p-10 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

/** Plain styled <select>: simple, accessible, works everywhere. */
export function NativeSelect({
  value,
  onChange,
  children,
  className,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      {label && <span className="eyebrow">{label}</span>}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "h-9 rounded-md border border-input bg-surface px-2.5 text-sm text-foreground transition-colors outline-none hover:border-foreground/30 focus-visible:ring-3 focus-visible:ring-ring/40",
          className,
        )}
      >
        {children}
      </select>
    </label>
  );
}

export function Confidence({ value }: { value: number | null | undefined }) {
  if (value == null) return null;
  const pct = Math.round(value * 100);
  return (
    <span className="inline-flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground" title="AI judge confidence">
      <span className="relative h-1 w-10 overflow-hidden rounded-full bg-muted">
        <span
          className={cn("animate-grow absolute inset-y-0 left-0", pct >= 70 ? "bg-foreground/70" : "bg-caution")}
          style={{ width: `${pct}%` }}
        />
      </span>
      {pct}% sure
    </span>
  );
}

/** Code badge plus a plain name, so nobody has to guess what "FF-B" is. */
export function DocName({ doc, className }: { doc: string; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5", className)}>
      <DocBadge doc={doc} />
      <span className="truncate text-xs text-fg-muted">{docShort(doc)}</span>
    </span>
  );
}

/** "Showing your rulebooks: FFFM-A FF-B IM · Change": pages that depend on the home-page choice say so. */
export function SelectionNote({ what = "Showing" }: { what?: string }) {
  const docs = useSelectedDocs();
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
      <span>{what} your {docs.length} rulebooks:</span>
      {docs.map((d) => (
        <DocName key={d} doc={d} className="rounded-md border px-1.5 py-1" />
      ))}
      <Link href="/#choose" className="text-primary underline-offset-4 hover:underline">
        Change
      </Link>
    </div>
  );
}

/** The way forward at the bottom of each step of the main flow. */
export function NextStep({ href, step, title, text }: { href: string; step: string; title: string; text: string }) {
  return (
    <Link href={href} className="surface lift group mt-10 flex items-center gap-4 p-5">
      <div className="min-w-0 flex-1">
        <div className="eyebrow">Next · {step}</div>
        <div className="mt-1 text-lg font-medium">{title}</div>
        <div className="mt-0.5 text-sm text-fg-muted">{text}</div>
      </div>
      <ArrowRight className="size-5 shrink-0 text-fg-muted transition-transform duration-200 group-hover:translate-x-1 group-hover:text-fg" />
    </Link>
  );
}

export function Disclaimer({ children }: { children?: React.ReactNode }) {
  return (
    <p className="border-l-2 border-caution bg-caution-soft px-4 py-3 text-xs leading-relaxed text-caution-fg">
      {children || "A starting point to discuss with your advisers, not legal advice."}
    </p>
  );
}
