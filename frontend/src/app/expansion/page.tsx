"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useApi, type Doc, type Expansion, type ExpansionGroup } from "@/lib/api";
import { isBackground, pretty, titleCase } from "@/lib/labels";
import { DocBadge, ErrorBox, LabelBadge, Loading, NativeSelect, PageHeader } from "@/components/bits";
import { cn } from "@/lib/utils";

const ECO = ["FFFM-A", "FF-B", "IM"];

const PRESETS = [
  { from: "PDPA", to: "DPDP", title: "Singapore → India", sub: "Privacy: what a Singapore company must add" },
  { from: "FF-B", to: "FFFM-A", title: "Level B → Level A", sub: "GECA: what it takes to move up" },
];

const GROUPS: Record<ExpansionGroup, { title: string; sub: string; cls: string }> = {
  new: { title: "New for you", sub: "Nothing you already follow covers these", cls: "border-t-critical" },
  tougher: { title: "Tougher version", sub: "You do something similar, but this asks for more", cls: "border-t-caution" },
  different: { title: "Works differently", sub: "Same subject, different approach: check these", cls: "border-t-info" },
  already_covered: { title: "Already covered", sub: "What you do today is the same or stricter", cls: "border-t-positive" },
};

export default function ExpansionPage() {
  const docs = useApi<Doc[]>("/documents");
  const [from, setFrom] = useState("PDPA");
  const [to, setTo] = useState("DPDP");
  const [showCovered, setShowCovered] = useState(false);
  const [showBackground, setShowBackground] = useState(false);
  const raw = useApi<Expansion>(from && to && from !== to ? `/expansion?from=${from}&to=${to}` : null);

  // Hide definitions and penalty sections unless asked: they aren't things a company has to do.
  const keys = Object.keys(GROUPS) as ExpansionGroup[];
  const hidden = raw.data ? keys.reduce((n, g) => n + raw.data![g].filter((r) => isBackground(r.topic)).length, 0) : 0;
  const ex = {
    ...raw,
    data: raw.data && {
      ...raw.data,
      ...Object.fromEntries(keys.map((g) => [g, raw.data![g].filter((r) => showBackground || !isBackground(r.topic))])),
      counts: Object.fromEntries(
        keys.map((g) => [g, raw.data![g].filter((r) => showBackground || !isBackground(r.topic)).length]),
      ) as Expansion["counts"],
    },
  } as typeof raw;

  const fam = docs.data?.find((d) => d.doc === from)?.family;
  const sameFam = (docs.data || []).filter((d) => d.family === fam && d.doc !== from);
  const name = (d: string) => docs.data?.find((x) => x.doc === d);

  const pickFrom = (d: string) => {
    setFrom(d);
    const f = docs.data?.find((x) => x.doc === d)?.family;
    if (docs.data?.find((x) => x.doc === to)?.family !== f || to === d)
      setTo(docs.data?.find((x) => x.family === f && x.doc !== d)?.doc || "");
  };

  return (
    <div>
      <PageHeader eyebrow="Compare" title="What's new if I expand?">
        Pick what you already follow and what you&apos;re adding. CrossMap shows only the rules you don&apos;t already meet.
      </PageHeader>

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:w-2/3">
        {PRESETS.map((p) => (
          <button
            key={p.title}
            onClick={() => {
              setFrom(p.from);
              setTo(p.to);
            }}
            className={cn(
              "surface lift p-4 text-left",
              from === p.from && to === p.to && "border-primary ring-1 ring-primary",
            )}
          >
            <div className="font-heading text-lg">{p.title}</div>
            <div className="text-xs text-muted-foreground">{p.sub}</div>
          </button>
        ))}
      </div>

      <div className="mb-6 flex flex-wrap items-end gap-3">
        <NativeSelect label="I already follow" value={from} onChange={pickFrom}>
          {(docs.data || []).map((d) => (
            <option key={d.doc} value={d.doc}>
              {d.doc}: {d.name}
            </option>
          ))}
        </NativeSelect>
        <ArrowRight className="mb-2 size-4 text-muted-foreground" />
        <NativeSelect label="Now I'm adding" value={to} onChange={setTo}>
          {sameFam.map((d) => (
            <option key={d.doc} value={d.doc}>
              {d.doc}: {d.name}
            </option>
          ))}
        </NativeSelect>
      </div>

      {ex.loading && <Loading what="Comparing" />}
      {ex.error && <ErrorBox error={ex.error} onRetry={ex.reload} />}
      {ex.data && (
        <>
          <div className="stagger mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {(Object.keys(GROUPS) as ExpansionGroup[]).map((g) => (
              <div key={g} className={cn("surface border-t-[3px] p-4", GROUPS[g].cls)}>
                <div className="font-heading text-3xl tabular-nums">{ex.data!.counts[g]}</div>
                <div className="text-sm font-medium">{GROUPS[g].title}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{GROUPS[g].sub}</div>
              </div>
            ))}
          </div>
          <p className="mb-4 text-sm text-muted-foreground">
            Moving from <b>{name(ex.data.from)?.name}</b> to <b>{name(ex.data.to)?.name}</b>:{" "}
            <b className="text-foreground">{ex.data.counts.new + ex.data.counts.tougher + ex.data.counts.different}</b> rules
            to act on.
            {hidden > 0 && (
              <>
                {" "}
                <button onClick={() => setShowBackground(!showBackground)} className="underline underline-offset-2">
                  {showBackground ? "Hide" : "Show"} {hidden} definition and penalty sections
                </button>
              </>
            )}
          </p>

          {(["new", "tougher", "different"] as const).map((g) => (
            <Group key={g} g={g} ex={ex.data!} />
          ))}
          <button onClick={() => setShowCovered(!showCovered)} className="mb-4 text-sm underline underline-offset-2">
            {showCovered ? "Hide" : "Show"} the {ex.data.counts.already_covered} rules you already cover
          </button>
          {showCovered && <Group g="already_covered" ex={ex.data} />}
        </>
      )}
    </div>
  );
}

function Group({ g, ex }: { g: ExpansionGroup; ex: Expansion }) {
  const items = ex[g];
  if (!items.length) return null;
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-xl">
        {GROUPS[g].title} <span className="text-muted-foreground">({items.length})</span>
      </h2>
      <div className="stagger space-y-2">
        {items.map((r) => (
          <div key={r.rule_id} className="surface p-4">
            <div className="flex flex-wrap items-center gap-2">
              <DocBadge doc={r.doc} />
              <span className="font-mono text-xs">{r.code}</span>
              <span className="font-medium">{titleCase(r.section)}</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{pretty(r.topic)}</span>
            </div>
            <p className="mt-1.5 text-sm">{r.summary}</p>
            {r.limits.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {r.limits.map((l, i) => (
                  <span key={i} className="rounded-sm border bg-muted/60 px-2 py-0.5 font-mono text-[11px]">
                    {l}
                  </span>
                ))}
              </div>
            )}
            {r.matches.length > 0 && (
              <ul className="mt-3 space-y-1.5 border-t pt-3">
                {r.matches.map((m) => (
                  <li key={m.match_id} className="flex flex-wrap items-start gap-2 text-xs">
                    <span className="text-muted-foreground">vs</span>
                    <Link href={`/matches/${encodeURIComponent(m.match_id)}`} className="flex items-center gap-1 underline-offset-2 hover:underline">
                      <DocBadge doc={m.other?.doc || ex.from} />
                      <span className="font-mono">{m.other?.code}</span>
                      <span>{titleCase(m.other?.section)}</span>
                    </Link>
                    <LabelBadge label={m.label} family={ECO.includes(ex.from) ? "ecolabel" : "privacy"} />
                    {m.label === "stricter" && (
                      <span className="text-muted-foreground">{m.stricter === "this" ? `${ex.to} asks more` : `${ex.from} asks more`}</span>
                    )}
                    <span className="basis-full pl-6 text-muted-foreground">{m.reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
