"use client";

import Link from "next/link";
import { useState } from "react";
import { Printer } from "lucide-react";
import { useApi, type Checklist, type ChecklistItem } from "@/lib/api";
import { useStoredSet } from "@/lib/selection";
import { isBackground, LABELS, pretty, titleCase } from "@/lib/labels";
import { Disclaimer, DocBadge, ErrorBox, Loading } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { GREENNEST } from "@/content/greennest";
import { cn } from "@/lib/utils";

const WHY = {
  tougher: { text: "Tougher than what you do now", cls: "bg-caution-soft text-caution-fg border-caution-line" },
  new: { text: "New for you", cls: "bg-critical-soft text-critical-fg border-critical-line" },
  different: { text: "Works differently: check", cls: "bg-info-soft text-info-fg border-info-line" },
};

export default function GreenNestPage() {
  const moves = GREENNEST.moves.map((m) => `${m.from}:${m.to}`).join(",");
  const cl = useApi<Checklist>(`/checklist?moves=${moves}`);
  const [done, toggle] = useStoredSet("greennest.done");
  const [showBackground, setShowBackground] = useState(false);

  // Definitions and penalty sections aren't to-dos for a company: hidden unless asked.
  const all = cl.data?.items || [];
  const hidden = all.filter((i) => isBackground(i.topic)).length;
  const items = all.filter((i) => showBackground || !isBackground(i.topic));
  const doneCount = items.filter((i) => done.has(i.rule_id)).length;

  return (
    <div className="space-y-8">
      <section className="border-b pb-8">
        <div className="eyebrow mb-2">Demo story</div>
        <h1 className="text-4xl">{GREENNEST.name}</h1>
        <p className="mt-1 text-lg text-muted-foreground">{GREENNEST.tagline}</p>
        <p className="mt-4 max-w-3xl text-[15px] leading-relaxed">{GREENNEST.intro}</p>
        <div className="stagger mt-6 grid gap-3 sm:grid-cols-2">
          {GREENNEST.moves.map((m) => {
            const n = items.filter((i) => i.move === `${m.from} -> ${m.to}`).length;
            return (
              <div key={m.title} className="surface p-3">
                <div className="flex items-center gap-2">
                  <DocBadge doc={m.from} /> → <DocBadge doc={m.to} />
                  <span className="font-heading">{m.title}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{m.why}</p>
                {cl.data && (
                  <p className="mt-2 text-sm">
                    <b className="font-heading text-xl">{n}</b> things to do
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {cl.loading && <Loading what="Building GreenNest's checklist" />}
      {cl.error && <ErrorBox error={cl.error} onRetry={cl.reload} />}

      {cl.data && (
        <>
          <div className="flex flex-wrap items-center gap-4">
            <h2 className="text-2xl">One checklist</h2>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="relative h-2 w-32 overflow-hidden rounded-full bg-sunken">
                <span
                  className="absolute inset-y-0 left-0 bg-primary transition-all duration-500 ease-out"
                  style={{ width: `${items.length ? (100 * doneCount) / items.length : 0}%` }}
                />
              </span>
              {doneCount} of {items.length} done
            </div>
            {hidden > 0 && (
              <button
                onClick={() => setShowBackground(!showBackground)}
                className="text-xs text-muted-foreground underline underline-offset-2 print:hidden"
              >
                {showBackground ? "Hide" : "Show"} {hidden} definition and penalty sections
              </button>
            )}
            <Button variant="outline" size="sm" className="ml-auto print:hidden" onClick={() => window.print()}>
              <Printer /> Print
            </Button>
          </div>

          <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
            <div className="space-y-8">
              {GREENNEST.moves.map((m) => (
                <MoveList
                  key={m.title}
                  title={m.title}
                  items={items.filter((i) => i.move === `${m.from} -> ${m.to}`)}
                  done={done}
                  toggle={toggle}
                />
              ))}
            </div>
            <aside className="space-y-4">
              <ProofPanel cl={cl.data} />
              <div className="surface p-4 text-sm">
                <div className="font-heading text-lg">Not sure where GreenNest stands on PDPA today?</div>
                <p className="mt-1 text-muted-foreground">Answer five yes/no questions and get a gap list with next steps.</p>
                <Link href="/self-check" className="mt-2 inline-block font-medium underline underline-offset-2">
                  Take the PDPA self-check →
                </Link>
              </div>
            </aside>
          </div>

          <p className="text-sm text-muted-foreground">{GREENNEST.outro}</p>
          <Disclaimer>{cl.data.disclaimer}</Disclaimer>
        </>
      )}
    </div>
  );
}

function MoveList({
  title,
  items,
  done,
  toggle,
}: {
  title: string;
  items: ChecklistItem[];
  done: Set<string>;
  toggle: (id: string) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <section>
      <h3 className="mb-3 font-heading text-lg">
        {title} <span className="text-muted-foreground">({items.length})</span>
      </h3>
      <ul className="stagger divide-y surface">
        {items.map((i) => {
          const isDone = done.has(i.rule_id);
          return (
            <li key={i.rule_id} className="flex gap-3 p-4 transition-colors duration-150 hover:bg-muted/30">
              <Checkbox checked={isDone} onCheckedChange={() => toggle(i.rule_id)} className="mt-1" aria-label="done" />
              <div className={cn("min-w-0 flex-1 transition-opacity duration-300", isDone && "opacity-45")}>
                <div className="flex flex-wrap items-center gap-2">
                  <DocBadge doc={i.doc} />
                  <span className="font-mono text-xs">{i.code}</span>
                  <span className={cn("text-sm font-medium", isDone && "line-through")}>{titleCase(i.section)}</span>
                  <span className={cn("rounded-sm border px-1.5 py-0.5 text-[11px] font-medium", WHY[i.why].cls)}>{WHY[i.why].text}</span>
                </div>
                <p className="mt-1 text-sm">{i.todo}</p>
                {i.limits.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {i.limits.map((l, k) => (
                      <span key={k} className="rounded-sm border bg-muted/60 px-2 py-0.5 font-mono text-[11px]">
                        {l}
                      </span>
                    ))}
                  </div>
                )}
                {i.proof_to_keep.length > 0 && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    <b className="font-medium text-foreground">Proof to keep:</b> {i.proof_to_keep.map(pretty).join(", ")}
                  </p>
                )}
                {i.compared_with.length > 0 && (
                  <button
                    onClick={() => setOpenId(openId === i.rule_id ? null : i.rule_id)}
                    className="mt-1.5 text-xs text-muted-foreground underline underline-offset-2 print:hidden"
                  >
                    {openId === i.rule_id ? "Hide" : "Why"}: compared with {i.compared_with.length} rule
                    {i.compared_with.length > 1 && "s"} you already follow
                  </button>
                )}
                {openId === i.rule_id && (
                  <ul className="animate-open mt-2 space-y-1 text-xs">
                    {i.compared_with.map((c) => (
                      <li key={c.rule_id}>
                        <span className="font-mono">{c.rule_id}</span>{" "}
                        <span className="font-medium">({LABELS[c.label].name.toLowerCase()})</span>: {c.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "Map once, comply many": one piece of proof, many rules. */
function ProofPanel({ cl }: { cl: Checklist }) {
  const top = cl.proof.slice(0, 8);
  const max = Math.max(1, ...top.map((p) => p.rules));
  return (
    <div className="surface p-4">
      <div className="font-heading text-lg">Proof to prepare</div>
      <p className="mt-0.5 mb-3 text-xs text-muted-foreground">
        One document can serve many rules across several rulebooks. Map once, comply many.
      </p>
      <ul className="space-y-2.5">
        {top.map((p) => (
          <li key={p.evidence_type}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span>{pretty(p.evidence_type)}</span>
              <span className="text-xs whitespace-nowrap text-muted-foreground">
                {p.rules} rules · {p.documents} docs
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-sunken">
              <div className="animate-grow h-full rounded-full bg-primary/80" style={{ width: `${(100 * p.rules) / max}%` }} />
            </div>
            <div className="mt-1 flex gap-1">
              {Object.keys(p.by_document).map((d) => (
                <DocBadge key={d} doc={d} className="text-[10px]" />
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
