"use client";

import { useMemo, useState } from "react";
import { CircleCheck, RotateCcw } from "lucide-react";
import { useApi, type Match, type Rule } from "@/lib/api";
import { finalLabel, finalSide, titleCase } from "@/lib/labels";
import { Disclaimer, DocBadge, ErrorBox, LabelBadge, PageHeader } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { DISCLAIMER, QUESTIONS, type Priority, type Question } from "@/content/self-check";
import { cn } from "@/lib/utils";

type Answer = "yes" | "no";
const PRIORITY_ORDER: Record<Priority, number> = { High: 0, Medium: 1, Low: 2 };
const PRIORITY_CLS: Record<Priority, string> = {
  High: "bg-critical-soft text-critical-fg border-critical-line",
  Medium: "bg-caution-soft text-caution-fg border-caution-line",
  Low: "bg-muted text-muted-foreground",
};

export default function SelfCheckPage() {
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [india, setIndia] = useState(false);
  // Same /rules response the Rules and Matches pages use, so it comes from the shared cache.
  const pdpa = useApi<Rule[]>("/rules");
  const links = useApi<Match[]>(india ? "/matches?doc_a=PDPA&doc_b=DPDP" : null);

  const rulesById = useMemo(() => new Map((pdpa.data || []).map((r) => [r.rule_id, r])), [pdpa.data]);

  const visible = QUESTIONS.filter((q) => !q.askIf || answers[q.askIf.id] === q.askIf.answer);
  const answered = visible.filter((q) => answers[q.id]).length;
  const gaps = visible
    .filter((q) => q.gapIf && answers[q.id] === q.gapIf)
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  const finished = answered === visible.length;

  // DPDP rules matched with this gap's PDPA rules, one entry per DPDP rule
  const alsoCovers = (q: Question) => {
    const seen = new Set<string>();
    return (links.data || [])
      .filter((m) => q.rules.includes(m.rule_a) && finalLabel(m) !== "no_match")
      .filter((m) => !seen.has(m.rule_b) && !!seen.add(m.rule_b));
  };
  const multiLaw = india ? gaps.filter((g) => alsoCovers(g).length > 0).length : 0;

  return (
    <div>
      <PageHeader eyebrow="For small businesses" title="PDPA self-check">
        Five quick yes/no questions based on duties in Singapore&apos;s Personal Data Protection Act. Each &ldquo;no&rdquo;
        becomes a gap, linked to the PDPA rule it comes from, with a suggested next step and the proof to keep.
      </PageHeader>

      <div className="grid gap-8 lg:grid-cols-[1fr_1.3fr]">
        <section className="stagger space-y-3">
          {visible.map((q, i) => (
            <div key={q.id} className="surface p-4">
              <div className="text-xs font-medium text-muted-foreground">
                {i + 1}. {q.duty}
              </div>
              <div className="mt-1 font-heading text-lg leading-snug">{q.question}</div>
              {q.help && <p className="mt-1 text-xs text-muted-foreground">{q.help}</p>}
              <div className="mt-3 flex gap-2">
                {(["yes", "no"] as const).map((a) => (
                  <button
                    key={a}
                    onClick={() => setAnswers((x) => ({ ...x, [q.id]: a }))}
                    className={cn(
                      "rounded-md border px-5 py-1.5 text-sm font-medium capitalize transition-all duration-150 active:scale-[0.97]",
                      answers[q.id] === a ? "border-primary bg-primary text-primary-foreground" : "bg-transparent hover:border-foreground/30 hover:bg-muted/60",
                    )}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>
          ))}

          <label className="flex items-start gap-3 rounded-lg border border-dashed bg-background p-4 text-sm">
            <input type="checkbox" checked={india} onChange={(e) => setIndia(e.target.checked)} className="mt-0.5" />
            <span>
              <span className="font-medium">I&apos;m also expanding to India</span>
              <span className="block text-xs text-muted-foreground">
                Show which actions also cover India&apos;s DPDP Act, so one piece of work covers both laws.
              </span>
            </span>
          </label>
          {answered > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setAnswers({})}>
              <RotateCcw /> Start again
            </Button>
          )}
        </section>

        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-2xl">Your gap list</h2>
            <span className="text-sm text-muted-foreground">
              {answered} of {visible.length} answered
            </span>
          </div>
          {pdpa.error && <ErrorBox error={pdpa.error} onRetry={pdpa.reload} />}
          {!gaps.length && (
            <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              {finished ? (
                <span className="inline-flex items-center gap-2 text-primary">
                  <CircleCheck className="size-4" /> No gaps from these questions. Nice.
                </span>
              ) : (
                "Answer the questions and your gaps will appear here."
              )}
            </div>
          )}
          {india && gaps.length > 0 && (
            <p className="animate-open mb-3 border-l-2 border-primary bg-accent/60 px-3 py-2 text-sm">
              <b>{multiLaw}</b> of your {gaps.length} actions also count towards India&apos;s DPDP Act.
            </p>
          )}
          <div className="space-y-3">
            {gaps.map((g) => (
              <Gap key={g.id} q={g} rulesById={rulesById} india={india} links={alsoCovers(g)} />
            ))}
          </div>
          <div className="mt-6">
            <Disclaimer>{DISCLAIMER}</Disclaimer>
          </div>
        </section>
      </div>
    </div>
  );
}

function Gap({
  q,
  rulesById,
  india,
  links,
}: {
  q: Question;
  rulesById: Map<string, Rule>;
  india: boolean;
  links: Match[];
}) {
  const [showText, setShowText] = useState<string | null>(null);
  return (
    <article className="surface animate-rise p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded-sm border px-1.5 py-0.5 text-[11px] font-semibold", PRIORITY_CLS[q.priority])}>
          {q.priority} priority
        </span>
        <span className="text-sm font-medium">{q.duty}</span>
      </div>
      <p className="mt-2 text-sm">
        <span className="text-muted-foreground">Gap: </span>
        {q.gap}
      </p>
      <p className="mt-1 text-sm">
        <span className="text-muted-foreground">Suggested action: </span>
        <b className="font-medium">{q.action}</b>
      </p>
      <p className="mt-1 text-sm">
        <span className="text-muted-foreground">Proof to keep: </span>
        {q.proof.join(", ")}
      </p>

      <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
        <span className="text-xs text-muted-foreground">Comes from:</span>
        {q.rules.map((id) => {
          const r = rulesById.get(id);
          return (
            <button
              key={id}
              onClick={() => setShowText(showText === id ? null : id)}
              className={cn(
                "flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs hover:border-line-strong",
                showText === id && "border-primary",
              )}
            >
              <DocBadge doc="PDPA" />
              <span className="font-mono">{r?.code || id}</span>
              {r && <span>{titleCase(r.section)}</span>}
            </button>
          );
        })}
      </div>
      {showText && (
        <blockquote className="animate-open mt-2 max-h-56 overflow-y-auto border-l-2 border-line pl-3 text-xs leading-relaxed whitespace-pre-line text-muted-foreground">
          {rulesById.get(showText)?.requirement_text || "Loading the original text…"}
        </blockquote>
      )}

      {india && (
        <div className="mt-3 rounded-md bg-muted/40 p-2.5">
          {links.length ? (
            <>
              <div className="mb-1.5 text-xs font-medium">Also helps with India&apos;s DPDP Act:</div>
              <ul className="space-y-1.5">
                {links.map((m) => {
                  const other = rulesById.get(m.rule_b);
                  const side = finalSide(m);
                  return (
                    <li key={m.match_id} className="flex flex-wrap items-center gap-1.5 text-xs">
                      <DocBadge doc="DPDP" />
                      <span className="font-mono">{other?.code || m.rule_b}</span>
                      <span>{titleCase(other?.section)}</span>
                      <LabelBadge label={finalLabel(m)} />
                      {side === "b" && <span className="text-caution-fg">India asks for more: check the DPDP text</span>}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <div className="text-xs text-muted-foreground">No matching DPDP rule found for this duty.</div>
          )}
        </div>
      )}
    </article>
  );
}
