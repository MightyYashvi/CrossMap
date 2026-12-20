"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { useApi, type LadderCluster } from "@/lib/api";
import { pretty, titleCase } from "@/lib/labels";
import { DocBadge, Empty, ErrorBox, LabelBadge, Loading, PageHeader } from "@/components/bits";
import { cn } from "@/lib/utils";

export default function LadderPage() {
  const all = useApi<LadderCluster[]>("/ladder");
  const [topic, setTopic] = useState("");
  const [onlyDiff, setOnlyDiff] = useState(true);

  const clusters = all.data || [];
  const topics = [...new Set(clusters.map((c) => c.topic))].sort();
  const shown = clusters.filter((c) => (!topic || c.topic === topic) && (!onlyDiff || c.has_differences));

  return (
    <div>
      <PageHeader eyebrow="Compare · GECA standards" title="Strictness ladder">
        The same criterion across GECA&apos;s three standards (FFFM-A Level A, FF-B Level B, IM Infant Mattresses), lined up
        from strictest to most relaxed. Pick a topic.
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Chip on={!topic} onClick={() => setTopic("")}>
          All topics
        </Chip>
        {topics.map((t) => (
          <Chip key={t} on={topic === t} onClick={() => setTopic(t)}>
            {pretty(t)} <span className="opacity-50">{clusters.filter((c) => c.topic === t).length}</span>
          </Chip>
        ))}
        <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
          Only criteria that differ
        </label>
      </div>

      {all.loading && <Loading what="Building the ladder" />}
      {all.error && <ErrorBox error={all.error} onRetry={all.reload} />}
      {all.data && !shown.length && <Empty>No criteria for this topic.</Empty>}
      <div className="stagger space-y-4">
        {shown.map((c, i) => (
          <Rung key={c.title + i} c={c} />
        ))}
      </div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-md border px-3 py-1 text-sm transition-all duration-150",
        on ? "border-primary bg-primary text-primary-foreground" : "bg-transparent hover:border-foreground/30 hover:bg-muted/60",
      )}
    >
      {children}
    </button>
  );
}

function Rung({ c }: { c: LadderCluster }) {
  const [open, setOpen] = useState(false);
  const maxRank = Math.max(...c.steps.map((s) => s.rank));
  const tiers = c.has_differences && maxRank > 1;
  return (
    <section className="surface">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h2 className="text-lg">{c.title}</h2>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{pretty(c.topic)}</span>
        {!c.has_differences && <LabelBadge label="equivalent" family="ecolabel" />}
        {c.missing_in.length > 0 && (
          <span className="ml-auto text-xs text-muted-foreground">
            Not in {c.missing_in.join(", ")} <span className="opacity-60">(Unique to the others)</span>
          </span>
        )}
      </div>
      <div className="flex items-start gap-3 overflow-x-auto p-4">
        {c.steps.map((s) => (
          <div
            key={s.rule_id}
            className={cn(
              "flex w-72 shrink-0 flex-col rounded-md border p-3 transition-colors duration-200 hover:border-foreground/25",
              tiers && s.rank === 1 && "border-caution-line bg-caution-soft/60",
            )}
          >
            <div className="mb-2 flex items-center gap-2">
              <DocBadge doc={s.doc} />
              <span className="font-mono text-xs">{s.code}</span>
              <span className="ml-auto text-[11px] font-medium text-muted-foreground">
                {!tiers ? "Same level" : s.rank === 1 ? "Strictest" : s.rank === maxRank ? "Most relaxed" : `Level ${s.rank}`}
              </span>
            </div>
            <div className="mb-1 text-xs font-medium">{titleCase(s.section)}</div>
            {s.limits.length > 0 && (
              <ul className="mb-2 space-y-1">
                {s.limits.map((l, i) => (
                  <li key={i} className="rounded-sm border bg-muted/60 px-2 py-1 font-mono text-[11px]">
                    {l}
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">{s.summary}</p>
          </div>
        ))}
      </div>
      {c.matches.length > 0 && (
        <div className="border-t px-4 py-2">
          <button onClick={() => setOpen(!open)} className="flex items-center gap-1 text-xs text-muted-foreground">
            <ChevronRight className={cn("size-3.5 transition-transform duration-200", open && "rotate-90")} />
            Why: {c.matches.length} match{c.matches.length > 1 ? "es" : ""} from the AI judge
          </button>
          {open && (
            <ul className="animate-open mt-2 space-y-2 pb-2">
              {c.matches.map((m) => (
                <li key={m.match_id} className="flex flex-wrap items-start gap-2 text-xs">
                  <LabelBadge label={m.label} family="ecolabel" />
                  <Link href={`/matches/${encodeURIComponent(m.match_id)}`} className="font-mono underline underline-offset-2">
                    {m.rule_a} ↔ {m.rule_b}
                  </Link>
                  <span className="flex-1 text-muted-foreground">{m.reason}</span>
                  {m.needs_human && <span className="text-caution-fg">needs review</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
