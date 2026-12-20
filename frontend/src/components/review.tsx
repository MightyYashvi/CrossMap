"use client";

import { useState } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import { postReview, type Label, type Match, type MatchDetail, type Rule, type Side } from "@/lib/api";
import { finalLabel, finalSide, LABELS, plainReason, pretty, titleCase, verdict } from "@/lib/labels";
import { Confidence, DocName, LabelBadge } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/** One rule in the side-by-side view: the original sentences, not a paraphrase. */
export function RuleCard({
  rule,
  stricter,
  compact,
}: {
  rule: Rule | null;
  stricter?: boolean;
  compact?: boolean;
}) {
  if (!rule) return <div className="rounded-lg border p-4 text-sm text-muted-foreground">Rule not found.</div>;
  return (
    <div className={cn("flex flex-col surface", stricter && "border-caution-line ring-1 ring-caution-line")}>
      <div className="border-b px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <DocName doc={rule.source_doc} />
          {stricter && (
            <span className="shrink-0 rounded-sm bg-caution-soft px-1.5 py-0.5 text-[11px] font-medium text-caution-fg">Asks for more</span>
          )}
        </div>
        <div className="mt-1.5 font-heading text-[17px] leading-snug">{titleCase(rule.section)}</div>
        <div className="font-mono text-[11px] text-fg-muted">Rule {rule.code}</div>
      </div>
      <div className="space-y-3 p-4">
        {rule.extra.summary && (
          <p className="text-sm text-muted-foreground">
            <span className="text-fg">In short: </span>
            {rule.extra.summary}
          </p>
        )}
        {rule.extra.limits.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {rule.extra.limits.map((l, i) => (
              <span key={i} className="rounded-sm border bg-muted/60 px-1.5 py-0.5 font-mono text-[11px]">
                {l.item}: <b>{l.comparator !== "none" && l.comparator} {l.value}</b>
              </span>
            ))}
          </div>
        )}
        <blockquote
          title="Original text, word for word"
          className={cn(
            "overflow-y-auto border-l-2 pl-3 font-heading text-[15px] font-normal leading-relaxed whitespace-pre-line text-foreground/85",
            compact ? "max-h-40" : "max-h-[28rem]",
          )}
        >
          {rule.requirement_text}
        </blockquote>
        <div className="text-xs text-muted-foreground">
          {rule.page ? `Page ${rule.page}` : ""}
          {rule.extra.evidence_types.length > 0 && ` · Proof: ${rule.extra.evidence_types.map(pretty).join(", ")}`}
        </div>
      </div>
    </div>
  );
}

export function MatchSummary({ m }: { m: Match }) {
  const label = finalLabel(m);
  const corrected = m.human_label && m.human_label !== m.label;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <LabelBadge label={label} family={m.family} />
        <span className="text-[15px] font-medium">{verdict(m)}</span>
        <Confidence value={m.confidence} />
        {corrected && (
          <span className="text-xs text-muted-foreground">
            (AI said {LABELS[m.label].name.toLowerCase()}, a person corrected it)
          </span>
        )}
        <StatusPill status={m.status} />
      </div>
      <p className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
        Comparing <DocName doc={m.doc_a} /> with <DocName doc={m.doc_b} />
      </p>
      <p className="font-heading text-[17px] font-normal leading-snug">
        <span className="text-fg-muted">Why: </span>
        {plainReason(m)}
      </p>
      {m.needs_human && m.why_human.length > 0 && (
        <p className="text-xs text-caution-fg">Flagged for review because: {m.why_human.join("; ")}.</p>
      )}
    </div>
  );
}

export function StatusPill({ status }: { status: Match["status"] }) {
  if (status === "pending") return null;
  return (
    <span
      className={cn(
        "rounded-sm px-1.5 py-0.5 text-[11px] font-medium",
        status === "accepted" ? "bg-positive-soft text-positive-fg" : "bg-muted text-muted-foreground",
      )}
    >
      {status === "accepted" ? "Accepted" : "Rejected"}
    </span>
  );
}

/** Accept / reject / correct the label. Calls onDone with the updated match. */
export function ReviewControls({
  m,
  onDone,
  showCorrect = true,
}: {
  m: Match;
  onDone: (d: MatchDetail) => void;
  showCorrect?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [fixing, setFixing] = useState(false);
  const [label, setLabel] = useState<Label>(finalLabel(m) === "no_match" ? "equivalent" : finalLabel(m));
  const [side, setSide] = useState<Side>(finalSide(m) || "a");
  const [note, setNote] = useState(m.note || "");

  const send = async (decision: Match["status"], withLabel = false) => {
    setBusy(true);
    setErr("");
    try {
      const d = await postReview(m.match_id, {
        decision,
        label: withLabel ? label : null,
        stricter_side: withLabel && label === "stricter" ? side : null,
        note: decision === "pending" ? "" : note,
      });
      setFixing(false);
      onDone(d);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy} onClick={() => send("accepted")}>
          <Check /> Accept
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => send("rejected")}>
          <X /> Reject
        </Button>
        {showCorrect && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setFixing((f) => !f)}>
            Change label…
          </Button>
        )}
        {m.status !== "pending" && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => send("pending")}>
            <RotateCcw /> Undo
          </Button>
        )}
      </div>
      {fixing && (
        <div className="animate-open space-y-3 rounded-md border bg-muted/40 p-3">
          <div className="flex flex-wrap gap-2">
            {(["equivalent", "stricter", "conflicting"] as const).map((l) => (
              <button
                key={l}
                onClick={() => setLabel(l)}
                className={cn("rounded-full", label === l ? "ring-2 ring-primary ring-offset-1" : "opacity-60")}
              >
                <LabelBadge label={l} family={m.family} />
              </button>
            ))}
          </div>
          {label === "stricter" && (
            <div className="flex items-center gap-3 text-sm">
              Stricter one:
              {(["a", "b"] as const).map((s) => (
                <label key={s} className="flex items-center gap-1.5">
                  <input type="radio" checked={side === s} onChange={() => setSide(s)} />
                  {s === "a" ? `${m.doc_a} ${m.rule_a.replace(m.doc_a + "-", "")}` : `${m.doc_b} ${m.rule_b.replace(m.doc_b + "-", "")}`}
                </label>
              ))}
            </div>
          )}
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional): why you changed it" rows={2} />
          <Button size="sm" disabled={busy} onClick={() => send("accepted", true)}>
            Save corrected label
          </Button>
        </div>
      )}
      {err && <p className="text-xs text-critical-fg">{err}</p>}
    </div>
  );
}
