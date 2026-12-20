"use client";

// The three small looping demos on the home page. Each one acts out what CrossMap does, with real data
// (src/content/home-snapshot.ts), so it reads without explanation:
//   1. a PDF page is scanned and its rules come out, one by one, with a count
//   2. two rules from different books are joined and the AI judge's verdict lands, with its reason
//   3. a review queue: a flagged match, a person presses Accept or Reject, the count goes down
// Loops only run while the card is on screen, restart from the beginning when it comes back into view,
// and stay still (first frame) for people who ask for reduced motion.
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, TriangleAlert, X } from "lucide-react";
import { SNAPSHOT, type PreviewMatch } from "@/content/home-snapshot";
import { LABELS, titleCase } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** whether the element is on screen, and how many times it has come into view (to restart loops) */
function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [state, setState] = useState({ inView: false, entries: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => setState((s) => (e.isIntersecting === s.inView ? s : { inView: e.isIntersecting, entries: s.entries + (e.isIntersecting ? 1 : 0) })),
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, state.inView, state.entries] as const;
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** index 0..count-1, advancing every `ms` while `run` is true */
function useLoop(count: number, ms: number, run: boolean) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!run || count < 2 || reducedMotion()) return;
    const t = setInterval(() => setI((x) => (x + 1) % count), ms);
    return () => clearInterval(t);
  }, [count, ms, run]);
  return i;
}

const delay = (ms: number) => ({ animationDelay: `${ms}ms` });

/* ------------------------------------------------------------- 1. PDF -> rules --- */

const BARS = [92, 78, 85, 40, 88, 70, 82, 55, 90, 64];

export function SplitPreview() {
  const [ref, inView, entries] = useInView<HTMLDivElement>();
  const docs = SNAPSHOT.docs.filter((d) => SNAPSHOT.samples[d.doc]?.length);
  const i = useLoop(docs.length, 4800, inView);
  const d = docs[i];
  const rows = SNAPSHOT.samples[d.doc].slice(0, 4);
  const key = `${d.doc}-${entries}`; // replay the sequence for each rulebook, and on coming back into view

  return (
    <div ref={ref} className="absolute inset-0 grid grid-cols-[42%_1fr] items-start gap-3 px-5 pt-6">
      {/* the PDF */}
      <div>
        <div className="mb-1.5 font-mono text-[10px] text-fg-muted">{d.doc.toLowerCase()}.pdf</div>
        <div key={key} className="relative overflow-hidden rounded-md border bg-canvas p-3">
          <div className="mb-2 h-1.5 w-1/2 rounded-full bg-fg/40" />
          <div className="space-y-1.5">
            {BARS.map((w, n) => (
              <div key={n} className={cn("h-1 rounded-full", n === 3 || n === 7 ? "mt-2.5 bg-fg/30" : "bg-fg/12")} style={{ width: `${w}%` }} />
            ))}
          </div>
          {/* scan line reading the page */}
          <div className="animate-scan absolute inset-x-0 top-0 [--scan-to:170px]">
            <div className="h-5 bg-gradient-to-b from-transparent to-primary/25" />
            <div className="h-px bg-primary" />
          </div>
        </div>
      </div>

      {/* the rules that come out of it */}
      <div key={key} className="min-w-0">
        <div className="mb-1.5 flex items-center gap-1 text-[10px] text-fg-muted">
          <ArrowRight className="size-3" /> rules found
        </div>
        <ul className="space-y-1.5">
          {rows.map((r, n) => (
            <li
              key={r.code}
              className="animate-rise flex items-center gap-2 rounded-md border bg-surface px-2 py-1.5 text-[11px]"
              style={delay(350 + n * 280)}
            >
              <span className="chip-code shrink-0">{r.code}</span>
              <span className="truncate">{titleCase(r.section)}</span>
            </li>
          ))}
        </ul>
        <div className="animate-fade mt-2.5 text-[11px] text-fg-muted" style={delay(350 + rows.length * 280)}>
          <span className="font-mono text-fg">{d.rules}</span> rules in {d.doc}, each with the same columns
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------- 2. two rules -> a verdict --- */

const VERDICT: Record<string, (m: PreviewMatch) => string> = {
  equivalent: () => "they ask for the same thing",
  stricter: (m) => `${m.side === "b" ? m.b.doc : m.a.doc} asks for more`,
  conflicting: () => "they disagree",
};

export function MatchPreview() {
  const [ref, inView, entries] = useInView<HTMLDivElement>();
  const list = SNAPSHOT.examples;
  const i = useLoop(list.length, 5600, inView);
  const m = list[i];
  const key = `${i}-${entries}`;
  const label = LABELS[m.label as keyof typeof LABELS] ?? LABELS.equivalent;

  return (
    <div ref={ref} className="absolute inset-0 flex flex-col px-5 pt-5">
      <div key={key} className="grid grid-cols-2 gap-2.5">
        {[m.a, m.b].map((r, n) => (
          <div
            key={n}
            className={cn(
              "animate-rise rounded-md border bg-canvas p-2.5 transition-colors duration-500",
              m.label === "stricter" && (m.side === "b" ? n === 1 : n === 0) && "border-caution-line",
            )}
            style={delay(n * 150)}
          >
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-fg-muted">
              <span className="text-fg">{r.doc}</span> {r.code}
            </div>
            <div className="mt-1 truncate text-[12px] font-medium">{titleCase(r.section)}</div>
            <p className="mt-1 line-clamp-3 text-[11px] leading-snug text-fg-muted">{r.summary}</p>
          </div>
        ))}
      </div>

      {/* connector: both rules lead to one verdict */}
      <svg key={`l-${key}`} viewBox="0 0 100 24" preserveAspectRatio="none" className="h-6 w-full text-line-strong" aria-hidden>
        <path d="M25 0 C25 14 50 10 50 24" fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke"
          className="animate-draw [--len:40]" style={delay(450)} />
        <path d="M75 0 C75 14 50 10 50 24" fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke"
          className="animate-draw [--len:40]" style={delay(450)} />
      </svg>

      <div key={`v-${key}`} className="flex flex-col items-center text-center">
        <span className={cn("animate-pop inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[12px] font-medium", label.cls)} style={delay(1050)}>
          <span className={cn("size-1.5 rounded-full", label.dot)} />
          {label.name}: {VERDICT[m.label]?.(m) ?? ""}
        </span>
        <p className="animate-fade mt-2 line-clamp-2 max-w-[95%] text-[11px] leading-snug text-fg-muted" style={delay(1500)}>
          <span className="text-highlight">AI judge:</span> {m.reason}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- 3. a person decides --- */

export function ReviewPreview() {
  const [ref, inView, entries] = useInView<HTMLDivElement>();
  return (
    <div ref={ref} className="absolute inset-0">
      <ReviewLoop key={entries} run={inView} />
    </div>
  );
}

/** One run of the queue; remounted (so it starts over) each time the card comes back into view. */
function ReviewLoop({ run }: { run: boolean }) {
  const inView = run;
  const items = SNAPSHOT.queue;
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState(0); // 0 shown, 1 button pressed, 2 decided, 3 leaving
  const [handled, setHandled] = useState(0);

  useEffect(() => {
    if (!inView || reducedMotion()) return;
    const timers = [
      setTimeout(() => setPhase(1), 2100),
      setTimeout(() => setPhase(2), 2500),
      setTimeout(() => setPhase(3), 3500),
      setTimeout(() => {
        setPhase(0);
        setHandled((h) => (h + 1) % 3);
        setI((x) => (x + 1) % items.length);
      }, 3900),
    ];
    return () => timers.forEach(clearTimeout);
  }, [i, inView, items.length]);

  const m = items[i];
  const accept = i % 2 === 0; // alternate, so both decisions are shown
  const label = LABELS[m.label as keyof typeof LABELS] ?? LABELS.equivalent;
  const waiting = SNAPSHOT.pending - handled;

  return (
    <div className="absolute inset-0 flex flex-col px-5 pt-5">
      <div className="flex items-center justify-between text-[11px] text-fg-muted">
        <span>Review queue: waiting</span>
        <span key={waiting} className="animate-pop rounded-sm bg-caution-soft px-1.5 font-mono text-caution-fg tabular-nums">
          {waiting}
        </span>
      </div>

      <div className="relative mt-2.5">
        <div
          key={i}
          className={cn(
            "animate-slide relative rounded-lg border bg-canvas p-3 transition-[transform,opacity] duration-400 ease-in",
            phase === 3 && "-translate-x-8 opacity-0",
          )}
        >
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-fg-muted">
            <span className="text-fg">{m.a.doc}</span> {m.a.code} <span aria-hidden>↔</span> <span className="text-fg">{m.b.doc}</span> {m.b.code}
          </div>
          <div className="mt-1 truncate text-[12px] font-medium">{titleCase(m.a.section)}</div>
          <div className="mt-2 flex items-center gap-2 text-[11px]">
            <span className={cn("inline-flex items-center gap-1 rounded border px-1.5", label.cls)}>
              <span className={cn("size-1.5 rounded-full", label.dot)} />
              {label.name}
            </span>
            <span className="font-mono text-fg-muted">AI {Math.round(m.confidence * 100)}% sure</span>
          </div>
          <div className="mt-2 flex items-start gap-1.5 text-[11px] text-caution-fg">
            <TriangleAlert className="mt-px size-3 shrink-0" />
            <span className="line-clamp-2 first-letter:uppercase">Flagged: {m.why}</span>
          </div>

          <div className="mt-3 flex gap-2">
            {[true, false].map((isAccept) => {
              const chosen = accept === isAccept;
              return (
                <span
                  key={String(isAccept)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-all duration-150",
                    isAccept ? "border-transparent bg-primary text-on-primary" : "border-line-strong",
                    chosen && phase === 1 && "scale-95 ring-3 ring-focus/40",
                    !chosen && phase >= 2 && "opacity-40",
                  )}
                >
                  {isAccept ? <Check className="size-3" /> : <X className="size-3" />}
                  {isAccept ? "Accept" : "Reject"}
                </span>
              );
            })}
          </div>

          {/* the decision, stamped on the card */}
          {phase >= 2 && (
            <div className="animate-pop absolute inset-0 grid place-items-center rounded-lg bg-canvas/80">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12px] font-medium",
                  accept ? "border-positive-line bg-positive-soft text-positive-fg" : "border-critical-line bg-critical-soft text-critical-fg",
                )}
              >
                {accept ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                {accept ? "Accepted by a reviewer" : "Rejected by a reviewer"}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
