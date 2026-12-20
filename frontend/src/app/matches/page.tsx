"use client";

import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeftRight, ArrowRight, Download, UserRound } from "lucide-react";
import { exportUrl, useApi, type Doc, type Match, type Rule } from "@/lib/api";
import { useSelectedDocs } from "@/lib/selection";
import { docShort, finalLabel, finalSide, LABELS, plainReason, titleCase, verdict } from "@/lib/labels";
import { Confidence, DocName, Empty, ErrorBox, LabelBadge, Loading, NativeSelect, NextStep, PageHeader, SelectionNote } from "@/components/bits";
import { StatusPill } from "@/components/review";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function MatchesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Matches />
    </Suspense>
  );
}

function Matches() {
  const params = useSearchParams();
  const ruleId = params.get("rule_id") || "";
  const selected = useSelectedDocs();
  const docs = useApi<Doc[]>("/documents");
  const rules = useApi<Rule[]>("/rules");
  const matches = useApi<Match[]>(ruleId ? `/matches?rule_id=${encodeURIComponent(ruleId)}` : "/matches");

  const [pair, setPair] = useState("");
  const [label, setLabel] = useState("");
  const [show, setShow] = useState("");

  const byId = useMemo(() => new Map((rules.data || []).map((r) => [r.rule_id, r])), [rules.data]);

  // document pairs inside the selection, same family only
  const pairs = useMemo(() => {
    const fam = (d: string) => docs.data?.find((x) => x.doc === d)?.family;
    const out: string[] = [];
    selected.forEach((a, i) => selected.slice(i + 1).forEach((b) => fam(a) === fam(b) && out.push(`${a}|${b}`)));
    return out;
  }, [selected, docs.data]);

  const base = (matches.data || []).filter((m) => {
    if (!ruleId && !(selected.includes(m.doc_a) && selected.includes(m.doc_b))) return false;
    if (pair) {
      const [a, b] = pair.split("|");
      if (!(new Set([m.doc_a, m.doc_b]).has(a) && new Set([m.doc_a, m.doc_b]).has(b))) return false;
    }
    if (show === "waiting" && !(m.needs_human && m.status === "pending")) return false;
    if ((show === "accepted" || show === "rejected") && m.status !== show) return false;
    return finalLabel(m) !== "no_match" || !!m.human_label;
  });
  const counts = (l: string) => base.filter((m) => finalLabel(m) === l).length;
  const rows = label ? base.filter((m) => finalLabel(m) === label) : base;

  return (
    <div>
      <PageHeader eyebrow="Step 3 of 4" title={ruleId ? `Matches for ${ruleId}` : "Matches"}>
        Each card pairs a rule from one rulebook with a similar rule from another, and says how they compare. Click a card to
        read both original texts side by side.
      </PageHeader>
      {ruleId && (
        <Link href="/matches" className="mb-4 inline-block text-sm underline underline-offset-2">
          ← all matches
        </Link>
      )}
      {!ruleId && <SelectionNote />}

      <div role="group" aria-label="Filter by verdict" className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {(["", "equivalent", "stricter", "conflicting"] as const).map((l) => {
          const on = label === l;
          return (
            <button
              key={l || "all"}
              onClick={() => setLabel(l)}
              aria-pressed={on}
              className={cn(
                "rounded-lg border px-3.5 py-2.5 text-left transition-colors duration-150",
                on ? "border-primary bg-primary/10" : "bg-surface hover:border-line-strong",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                {l ? <LabelBadge label={l} /> : <span className="text-xs font-medium">All matches</span>}
                <span className="font-mono text-sm tabular-nums">{l ? counts(l) : base.length}</span>
              </div>
              <div className="mt-1 hidden text-xs text-fg-muted sm:block">{l ? LABELS[l].meaning : "Every verdict"}</div>
            </button>
          );
        })}
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-3 [&_select]:max-w-[80vw]">
        {!ruleId && pairs.length > 1 && (
          <NativeSelect label="Which rulebooks" value={pair} onChange={setPair}>
            <option value="">All pairs</option>
            {pairs.map((p) => (
              <option key={p} value={p}>
                {p.split("|").map(docShort).join(" vs ")}
              </option>
            ))}
          </NativeSelect>
        )}
        <NativeSelect label="Show" value={show} onChange={setShow}>
          <option value="">All</option>
          <option value="waiting">Waiting for a reviewer</option>
          <option value="accepted">Accepted by a reviewer</option>
          <option value="rejected">Rejected by a reviewer</option>
        </NativeSelect>
        <div className="flex-1" />
        <a href={exportUrl("csv", selected)} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <Download /> CSV
        </a>
        <a href={exportUrl("xlsx", selected)} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <Download /> Excel
        </a>
      </div>

      {matches.loading && !matches.data && <Loading what="Loading matches" />}
      {matches.error && <ErrorBox error={matches.error} onRetry={matches.reload} />}
      {matches.data && !rows.length && (
        <Empty>
          {pairs.length || ruleId
            ? "No matches with these filters."
            : "Your selection has no two rulebooks of the same kind. Pick two GECA standards or two privacy laws."}
        </Empty>
      )}
      {rows.length > 0 && (
        <div className="stagger space-y-3">
          {rows.map((m) => {
            const side = finalSide(m);
            const waiting = m.needs_human && m.status === "pending";
            return (
              <Link
                key={m.match_id}
                href={`/matches/${encodeURIComponent(m.match_id)}`}
                className="surface lift group block px-5 py-4"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <LabelBadge label={finalLabel(m)} family={m.family} />
                  <span className="text-[15px] font-medium">{verdict(m)}</span>
                  <div className="ml-auto flex items-center gap-2.5">
                    {waiting && (
                      <span className="inline-flex items-center gap-1 rounded-sm bg-caution-soft px-1.5 py-0.5 text-[11px] font-medium text-caution-fg">
                        <UserRound className="size-3" /> Waiting for review
                      </span>
                    )}
                    <StatusPill status={m.status} />
                    <Confidence value={m.confidence} />
                    <ArrowRight className="size-4 text-muted-foreground transition-transform duration-200 group-hover:translate-x-1 group-hover:text-foreground" />
                  </div>
                </div>
                <div className="mt-3 grid items-start gap-2 sm:grid-cols-[1fr_auto_1fr] sm:gap-4">
                  <RuleCell id={m.rule_a} doc={m.doc_a} rule={byId.get(m.rule_a)} more={side === "a"} />
                  <ArrowLeftRight className="mx-auto mt-5 hidden size-4 text-fg-muted sm:block" aria-hidden />
                  <RuleCell id={m.rule_b} doc={m.doc_b} rule={byId.get(m.rule_b)} more={side === "b"} />
                </div>
                <p className="mt-3 border-t pt-3 text-sm leading-relaxed text-fg-muted">
                  <span className="text-fg">Why: </span>
                  {plainReason(m)}
                </p>
              </Link>
            );
          })}
        </div>
      )}
      {rows.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{rows.length} matches</p>}
      <NextStep
        href="/review"
        step="Step 4 of 4"
        title="Review queue"
        text="Check the matches the AI wasn't sure about: accept, reject or correct each one."
      />
    </div>
  );
}

function RuleCell({ id, doc, rule, more }: { id: string; doc: string; rule?: Rule; more: boolean }) {
  return (
    <div className={cn("min-w-0 rounded-md border px-3 py-2.5", more ? "border-caution-line bg-caution-soft/40" : "bg-muted/30")}>
      <div className="flex items-center justify-between gap-2">
        <DocName doc={doc} />
        {more && <span className="shrink-0 text-[11px] font-medium text-caution-fg">asks for more</span>}
      </div>
      <div className="mt-1.5 text-sm font-medium leading-snug">{titleCase(rule?.section) || id}</div>
      <div className="mt-0.5 font-mono text-[11px] text-fg-muted">Rule {rule?.code || id}</div>
    </div>
  );
}
