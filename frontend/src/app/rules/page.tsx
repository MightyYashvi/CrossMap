"use client";

import Link from "next/link";
import { Fragment, Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronRight, Download, Flag } from "lucide-react";
import { exportUrl, useApi, type Columns, type Doc, type Rule } from "@/lib/api";
import { useSelectedDocs } from "@/lib/selection";
import { pretty, titleCase } from "@/lib/labels";
import { DocBadge, Empty, ErrorBox, Loading, NativeSelect, NextStep, PageHeader, SelectionNote } from "@/components/bits";
import { buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Col = { key: string; label: string; get: (r: Rule) => React.ReactNode; wide?: boolean };

const join = (xs: unknown) => (Array.isArray(xs) ? xs.map((x) => pretty(String(x))).join(", ") : xs == null ? "" : String(xs));

const BASE: Col[] = [
  { key: "extra.summary", label: "What it asks", get: (r) => r.extra.summary, wide: true },
  { key: "extra.topic", label: "Topic", get: (r) => pretty(r.extra.topic) },
  { key: "extra.requirement_type", label: "How strict", get: (r) => pretty(r.extra.requirement_type) },
  { key: "extra.evidence_types", label: "Evidence needed", get: (r) => join(r.extra.evidence_types) },
];

// Real fields the pipeline extracts. Offered as extra columns when no AI column suggestions are saved.
const FIELD_EXTRAS: Col[] = [
  {
    key: "limit",
    label: "Limit",
    get: (r) =>
      r.extra.limits.length ? (
        <ul className="space-y-0.5">
          {r.extra.limits.map((l, i) => (
            <li key={i}>
              <span className="text-muted-foreground">{l.item}:</span> {l.comparator !== "none" && l.comparator} {l.value}
            </li>
          ))}
        </ul>
      ) : (
        ""
      ),
    wide: true,
  },
  { key: "unit", label: "Unit", get: (r) => [...new Set(r.extra.limits.map((l) => l.unit).filter(Boolean))].join(", ") },
  { key: "applies_to", label: "Applies to", get: (r) => join(r.extra.applies_to) },
  { key: "banned_items", label: "Banned items", get: (r) => join(r.extra.banned_items) },
  { key: "page", label: "Page", get: (r) => r.page ?? "" },
];

export default function RulesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <FromUrl />
    </Suspense>
  );
}

/** The sidebar search sends people here as /rules?q=…; a new search starts a fresh view. */
function FromUrl() {
  const q = useSearchParams().get("q") ?? "";
  return <RulesView key={q} initialQ={q} />;
}

function RulesView({ initialQ }: { initialQ: string }) {
  const selected = useSelectedDocs();
  const docs = useApi<Doc[]>("/documents");
  const rules = useApi<Rule[]>("/rules");
  const columns = useApi<Columns>(`/columns?docs=${selected.join(",")}`);

  const [doc, setDoc] = useState("");
  const [topic, setTopic] = useState("");
  const [q, setQ] = useState(initialQ);
  const [open, setOpen] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null);

  const isEco = selected.some((d) => docs.data?.find((x) => x.doc === d)?.family === "ecolabel");

  // AI-suggested columns (pipeline/suggest_columns.py), read from rule.extra[name]
  const aiCols: Col[] = useMemo(
    () =>
      (columns.data?.suggested || []).flatMap((s) =>
        s.columns.map((c) => ({ key: "ai." + c.name, label: c.label, get: (r: Rule) => join(r.extra[c.name]) })),
      ),
    [columns.data],
  );
  const extras = aiCols.length ? aiCols : FIELD_EXTRAS;
  const defaultPicked = new Set([...BASE.map((c) => c.key), ...(isEco ? ["limit", "unit"] : [])]);
  const on = picked || defaultPicked;
  const toggle = (k: string) => {
    const n = new Set(on);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    setPicked(n);
  };
  const shown = [...BASE, ...extras].filter((c) => on.has(c.key));

  const inScope = (rules.data || []).filter((r) => selected.includes(r.source_doc));
  const topics = [...new Set(inScope.map((r) => r.extra.topic))].sort();
  const ql = q.toLowerCase();
  const rows = inScope.filter(
    (r) =>
      (!doc || r.source_doc === doc) &&
      (!topic || r.extra.topic === topic) &&
      (!ql || `${r.code} ${r.section} ${r.extra.summary} ${r.requirement_text}`.toLowerCase().includes(ql)),
  );

  return (
    <div>
      <PageHeader eyebrow="Step 2 of 4" title="Rules">
        Each document split into separate rules, with the same columns for every rule. Tick the columns you want; click a row
        to read the original text.
      </PageHeader>
      <SelectionNote />

      <div className="mb-4 grid gap-4 surface p-4 lg:grid-cols-[1fr_2fr]">
        <div>
          <div className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Base columns</div>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Checkbox checked disabled /> ID
            </span>
            {BASE.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={on.has(c.key)} onCheckedChange={() => toggle(c.key)} /> {c.label}
              </label>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {aiCols.length ? "Extra columns suggested by the AI" : "Extra columns"}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {extras.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={on.has(c.key)} onCheckedChange={() => toggle(c.key)} /> {c.label}
              </label>
            ))}
          </div>
          {!aiCols.length && !columns.loading && (
            <p className="mt-2 text-xs text-muted-foreground">
              Details the pipeline pulled out of each rule. Tick one to add it as a column.
            </p>
          )}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-3">
        <NativeSelect label="Document" value={doc} onChange={setDoc}>
          <option value="">All selected ({selected.join(", ")})</option>
          {selected.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </NativeSelect>
        <NativeSelect label="Topic" value={topic} onChange={setTopic}>
          <option value="">All topics</option>
          {topics.map((t) => (
            <option key={t} value={t}>
              {pretty(t)}
            </option>
          ))}
        </NativeSelect>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Search
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="formaldehyde, consent…" className="h-8 w-56" />
        </label>
        <div className="flex-1" />
        <a href={exportUrl("csv", selected)} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <Download /> CSV
        </a>
        <a href={exportUrl("xlsx", selected)} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <Download /> Excel
        </a>
      </div>

      {rules.loading && <Loading what="Loading rules" />}
      {rules.error && <ErrorBox error={rules.error} onRetry={rules.reload} />}
      {rules.data && !rows.length && <Empty>No rules match these filters.</Empty>}
      {rows.length > 0 && (
        <div className="overflow-x-auto surface">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/60 text-left text-[11px] tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="w-6" />
                <th className="px-3 py-2 font-medium">ID</th>
                <th className="px-3 py-2 font-medium">Title</th>
                {shown.map((c) => (
                  <th key={c.key} className="px-3 py-2 font-medium">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="stagger">
              {rows.map((r) => {
                const isOpen = open === r.rule_id;
                return (
                  <Fragment key={r.rule_id}>
                    <tr
                      onClick={() => setOpen(isOpen ? null : r.rule_id)}
                      className={cn("cursor-pointer border-b align-top transition-colors duration-150 hover:bg-muted/50", isOpen && "bg-muted/50")}
                    >
                      <td className="pt-2.5 pl-2 text-muted-foreground">
                        <ChevronRight className={cn("size-4 transition-transform duration-200", isOpen && "rotate-90")} />
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <DocBadge doc={r.source_doc} />
                          <span className="font-mono text-xs">{r.code}</span>
                          {r.needs_review && <Flag className="size-3.5 text-caution-fg" aria-label="flagged for review" />}
                        </div>
                      </td>
                      <td className="min-w-48 px-3 py-2 font-medium">{titleCase(r.section)}</td>
                      {shown.map((c) => (
                        <td key={c.key} className={cn("px-3 py-2", c.wide ? "min-w-72" : "min-w-28")}>
                          {c.get(r)}
                        </td>
                      ))}
                    </tr>
                    {isOpen && (
                      <tr className="border-b bg-muted/20">
                        <td />
                        <td colSpan={shown.length + 2} className="animate-open px-3 py-4">
                          <RuleDetail r={r} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{rows.length} rules</p>}
      <NextStep
        href="/matches"
        step="Step 3 of 4"
        title="Matches"
        text="See which of these rules say the same thing, which is stricter, and which disagree."
      />
    </div>
  );
}

function RuleDetail({ r }: { r: Rule }) {
  return (
    <div className="grid max-w-5xl gap-4 md:grid-cols-[2fr_1fr]">
      <div>
        <div className="mb-1 text-xs font-medium text-muted-foreground">
          Original text{r.page ? ` · page ${r.page}` : ""}
        </div>
        <p className="text-sm leading-relaxed whitespace-pre-line">{r.requirement_text}</p>
      </div>
      <div className="space-y-3 text-sm">
        {r.evidence.length > 0 && (
          <div>
            <div className="mb-1 text-xs font-medium text-muted-foreground">Evidence the document asks for</div>
            <ul className="list-disc space-y-1 pl-4">
              {r.evidence.map((e) => (
                <li key={e.id}>
                  <span className="font-mono text-xs text-muted-foreground">{e.id}</span> {e.text}
                </li>
              ))}
            </ul>
          </div>
        )}
        {r.flags.length > 0 && (
          <div>
            <div className="mb-1 text-xs font-medium text-muted-foreground">Pipeline flags</div>
            <div className="text-xs text-caution-fg">{r.flags.join("; ")}</div>
          </div>
        )}
        <Link href={`/matches?rule_id=${encodeURIComponent(r.rule_id)}`} className="inline-block font-medium underline underline-offset-2">
          See what this rule matches →
        </Link>
      </div>
    </div>
  );
}

