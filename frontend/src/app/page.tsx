"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useApi, type Doc, type Stats } from "@/lib/api";
import { SNAPSHOT } from "@/content/home-snapshot";
import { MatchPreview, ReviewPreview, SplitPreview } from "@/components/feature-previews";
import { setSelectedDocs, useSelectedDocs } from "@/lib/selection";
import { FAMILY_NAMES, LABELS } from "@/lib/labels";
import { DocBadge, LabelBadge } from "@/components/bits";
import { buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

const STEPS = [
  ["Read", "2 to 5 PDF rulebooks"],
  ["Split", "into rules, by numbering and headings"],
  ["Columns", "the same base columns for every rule, plus extras"],
  ["Match", "similar rules found, then labelled by an AI judge"],
  ["Review", "unsure matches go to a reviewer"],
  ["Export", "as CSV or Excel"],
];


export default function Home() {
  // Live data when the API answers; until then (or if it's offline) a snapshot of real data, so the
  // previews and numbers never sit empty. src/content/home-snapshot.ts, refreshed with `npm run snapshot`.
  const docsApi = useApi<Doc[]>("/documents");
  const statsApi = useApi<Stats>("/stats");
  const docList = docsApi.data ?? SNAPSHOT.docs;
  const statsData = statsApi.data ?? SNAPSHOT.stats;
  const selected = useSelectedDocs();

  const toggle = (d: string) => {
    const next = selected.includes(d) ? selected.filter((x) => x !== d) : [...selected, d];
    if (next.length <= 5) setSelectedDocs(next);
  };
  const pickFamily = (fam: string) => setSelectedDocs(docList.filter((d) => d.family === fam).map((d) => d.doc));

  const families = [...new Set(docList.map((d) => d.family))];
  const tooFew = selected.length < 2;

  return (
    <div className="space-y-16">
      {/* Opening, centred, then three feature cards with small live previews */}
      <section className="pt-6 text-center">
        <div className="eyebrow">Rulebook mapping for ecolabels and privacy law</div>
        <h1 className="mx-auto mt-4 text-5xl leading-[1.05] sm:text-6xl">
          Map once,
          <br />
          comply many.
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-[17px] leading-relaxed text-fg-muted">
          CrossMap reads your rulebooks and lines them up rule by rule: which say the same thing, which is stricter, and
          which exist in only one. Every match quotes the original text. Anything the AI isn&apos;t sure about goes to a
          person.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a href="#choose" className={buttonVariants({ size: "lg" })}>
            Choose rulebooks
          </a>
          <Link href="/greennest" className={buttonVariants({ size: "lg", variant: "outline" })}>
            See the GreenNest example
          </Link>
        </div>
      </section>

      <Features />

      {/* Overview: what the pipeline has produced so far */}
      <Overview s={statsData} />

      {/* How it works, as a numbered line */}
      <section>
        <ol className="stagger grid grid-cols-2 border-y sm:grid-cols-3 lg:grid-cols-6">
          {STEPS.map(([t, d], i) => (
            <li key={t} className={cn("px-4 py-5", i > 0 && "lg:border-l", i % 2 === 1 && "border-l sm:border-l-0", i % 3 !== 0 && "sm:border-l")}>
              <div className="font-mono text-xs text-primary">{String(i + 1).padStart(2, "0")}</div>
              <div className="mt-1 font-heading text-lg">{t}</div>
              <div className="mt-0.5 text-sm text-muted-foreground">{d}</div>
            </li>
          ))}
        </ol>
      </section>

      {/* Choose rulebooks */}
      <section id="choose" className="scroll-mt-24">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="eyebrow mb-1.5">Step 1 of 4</div>
            <h2 className="text-2xl">Choose your rulebooks</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Pick 2 to 5. Rules are only matched against rules of the same kind.
            </p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => pickFamily("ecolabel")} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Use the GECA set
            </button>
            <button onClick={() => pickFamily("privacy")} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Use the privacy set
            </button>
          </div>
        </div>

        <div className="grid gap-8 lg:grid-cols-2">
          {families.map((fam) => (
            <div key={fam}>
              <div className="mb-2 flex items-baseline justify-between border-b pb-2">
                <h3 className="font-heading text-base">{FAMILY_NAMES[fam] || fam}</h3>
                <span className="text-xs text-muted-foreground">
                  {docList.filter((d) => d.family === fam).reduce((n, d) => n + d.rules, 0)} rules
                </span>
              </div>
              <ul className="stagger divide-y">
                {docList
                  .filter((d) => d.family === fam)
                  .map((d) => {
                    const on = selected.includes(d.doc);
                    return (
                      <li key={d.doc}>
                        <label
                          className={cn(
                            "-mx-3 flex cursor-pointer items-center gap-4 rounded-md px-3 py-3.5 transition-colors duration-150 hover:bg-muted/60",
                            on && "bg-accent/60 hover:bg-accent",
                          )}
                        >
                          <Checkbox checked={on} onCheckedChange={() => toggle(d.doc)} />
                          <DocBadge doc={d.doc} className="w-16 justify-center" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{d.name}</span>
                            <span className="block text-xs text-muted-foreground">{d.region}</span>
                          </span>
                          <span className="font-mono text-xs text-muted-foreground tabular-nums">{d.rules} rules</span>
                        </label>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </div>

        <p className="mt-6 text-sm text-muted-foreground">
          Uploading your own PDFs isn&apos;t live yet. This demo runs on the five rulebooks above, already split and enriched
          by the pipeline (English text PDFs, up to 5 at a time).
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            href="/rules"
            aria-disabled={tooFew}
            className={cn(buttonVariants(), "group", tooFew && "pointer-events-none opacity-50")}
          >
            Open the rules table
            <ArrowRight className="transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>
          <Link
            href="/matches"
            aria-disabled={tooFew}
            className={cn(buttonVariants({ variant: "outline" }), tooFew && "pointer-events-none opacity-50")}
          >
            See the matches
          </Link>
          <span className="text-sm text-muted-foreground">
            {selected.length} selected{tooFew && ": pick at least 2"}
          </span>
        </div>
      </section>

      {/* Labels + numbers */}
      <section className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <h2 className="mb-1 text-2xl">How matches are labelled</h2>
          <p className="mb-4 text-sm text-muted-foreground">After the slash: GECA&apos;s own word for the same idea.</p>
          <dl className="divide-y border-y">
            {(["equivalent", "stricter", "conflicting", "not_covered"] as const).map((l) => (
              <div key={l} className="grid grid-cols-[11rem_1fr] items-center gap-4 py-3">
                <dt>
                  <LabelBadge label={l} family="ecolabel" />
                </dt>
                <dd className="text-sm text-muted-foreground">{LABELS[l].meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="self-start rounded-lg border bg-sunken/60 p-5 text-sm leading-relaxed text-fg-muted">
          <div className="eyebrow mb-2">Why the GECA words</div>
          GECA publishes its own comparison vocabulary: Shared, Tiered, Inconsistent and Unique. Ecolabel matches show both,
          so a GECA assessor and a lawyer read the same table.
        </div>
      </section>
    </div>
  );
}

const SHOWN = ["equivalent", "stricter", "conflicting"] as const;

/* ---------------------------------------------------------------- feature cards --- */

function Features() {
  return (
    <section aria-label="What CrossMap does" className="stagger grid gap-6 lg:grid-cols-3">
      <Feature
        href="/rules"
        title="Reads every rulebook"
        text="Each PDF is split into rules by its own numbering, and every rule gets the same columns: what it asks, the topic, how strict, the evidence."
      >
        <SplitPreview />
      </Feature>
      <Feature
        href="/matches"
        title="Lines up rules across books"
        text="Similar rules are paired, then an AI judge labels each pair (equivalent, stricter or conflicting) and gives its reason."
      >
        <MatchPreview />
      </Feature>
      <Feature
        href="/review"
        title="Flags doubts for review"
        text="Low confidence, numbers that disagree with the label, and every conflict go to a review queue before anyone relies on them."
      >
        <ReviewPreview />
      </Feature>
    </section>
  );
}

function Feature({ href, title, text, children }: { href: string; title: string; text: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="group block">
      <div className="surface lift relative h-72 overflow-hidden" aria-hidden>
        {children}
      </div>
      <h2 className="mt-5 flex items-center gap-1.5 text-base">
        {title}
        <ArrowRight className="size-4 text-fg-muted transition-transform duration-200 group-hover:translate-x-0.5" />
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">{text}</p>
    </Link>
  );
}


function Overview({ s }: { s: Stats }) {
  const total = SHOWN.reduce((n, l) => n + (s.labels[l] || 0), 0) || 1;
  return (
    <section aria-label="Overview" className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="surface p-5 sm:col-span-2">
        <div className="flex items-baseline justify-between">
          <span className="eyebrow">Matches found</span>
          <Link href="/matches" className="text-xs text-primary underline-offset-4 hover:underline">
            Open all
          </Link>
        </div>
        <div className="mt-2 font-heading text-4xl tabular-nums">{s.matches}</div>
        <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label="Matches by label">
          {SHOWN.map((l) => (
            <span
              key={l}
              className={cn("animate-grow h-full origin-left", LABELS[l].dot)}
              style={{ width: `${((s.labels[l] || 0) / total) * 100}%` }}
            />
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {SHOWN.map((l) => (
            <li key={l} className="flex items-center gap-1.5">
              <span className={cn("size-2 rounded-full", LABELS[l].dot)} />
              <span className="text-fg-muted">{LABELS[l].name}</span>
              <span className="font-mono text-xs tabular-nums">{s.labels[l] || 0}</span>
            </li>
          ))}
        </ul>
      </div>
      <Tile k="Rules extracted" v={s.rules} sub="from five rulebooks" href="/rules" />
      <Tile
        k="Waiting for review"
        v={s.needs_human}
        sub={`of ${s.pairs_judged} pairs the AI judged`}
        href="/review"
        warn={s.needs_human > 0}
      />
    </section>
  );
}

function Tile({ k, v, sub, href, warn }: { k: string; v: number; sub: string; href: string; warn?: boolean }) {
  return (
    <Link
      href={href}
      className={cn(
        "surface lift group flex flex-col p-5",
        warn && "border-caution-line bg-caution-soft/40",
      )}
    >
      <span className="eyebrow">{k}</span>
      <span className="mt-2 font-heading text-4xl tabular-nums">{v}</span>
      <span className="mt-auto flex items-center justify-between pt-4 text-sm text-fg-muted">
        {sub}
        <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}
