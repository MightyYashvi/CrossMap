"use client";

import Link from "next/link";
import { useState } from "react";
import { useApi, type MatchDetail } from "@/lib/api";
import { useSelectedDocs } from "@/lib/selection";
import { finalSide } from "@/lib/labels";
import { Empty, ErrorBox, Loading, NativeSelect, NextStep, PageHeader, SelectionNote } from "@/components/bits";
import { MatchSummary, ReviewControls, RuleCard } from "@/components/review";

export default function ReviewPage() {
  const selected = useSelectedDocs();
  const [doc, setDoc] = useState("");
  const q = useApi<{ count: number; items: MatchDetail[] }>(`/review-queue${doc ? `?doc=${doc}` : ""}`);
  const [done, setDone] = useState<Record<string, MatchDetail>>({});

  const items = (q.data?.items || []).filter((it) => !doc || [it.match.doc_a, it.match.doc_b].includes(doc));
  const left = items.filter((it) => !done[it.match.match_id] || done[it.match.match_id].match.status === "pending").length;

  return (
    <div>
      <PageHeader eyebrow="Step 4 of 4" title="Review queue">
        Matches the AI wasn&apos;t sure about: low confidence, numbers that disagree with the label, every conflict, and
        possible missed matches. Least confident first. Accept, reject or correct each one.
      </PageHeader>
      <SelectionNote what="Queue for" />

      <div className="mb-4 flex items-end gap-4">
        <NativeSelect label="Document" value={doc} onChange={setDoc}>
          <option value="">All documents</option>
          {selected.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </NativeSelect>
        {q.data && (
          <div className="pb-1.5 text-sm text-muted-foreground">
            <b className="text-foreground">{left}</b> left to review
          </div>
        )}
      </div>

      {q.loading && !q.data && <Loading what="Loading the queue" />}
      {q.error && <ErrorBox error={q.error} onRetry={q.reload} />}
      {q.data && !items.length && <Empty>Nothing waiting for review. Every unsure match has been checked.</Empty>}

      <div className="stagger space-y-6">
        {items.map((it) => {
          const cur = done[it.match.match_id] || it;
          const side = finalSide(cur.match);
          const reviewed = cur.match.status !== "pending";
          return (
            <section
              key={it.match.match_id}
              className={`surface p-5 transition-opacity duration-500 ${reviewed ? "opacity-55" : ""}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-3xl flex-1">
                  <MatchSummary m={cur.match} />
                </div>
                <Link
                  href={`/matches/${encodeURIComponent(it.match.match_id)}`}
                  className="text-xs underline underline-offset-2"
                >
                  Open full view
                </Link>
              </div>
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                <RuleCard rule={cur.rule_a} stricter={side === "a"} compact />
                <RuleCard rule={cur.rule_b} stricter={side === "b"} compact />
              </div>
              <div className="mt-4">
                <ReviewControls
                  key={cur.match.status + cur.match.human_label}
                  m={cur.match}
                  onDone={(d) => setDone((x) => ({ ...x, [it.match.match_id]: d }))}
                />
              </div>
            </section>
          );
        })}
      </div>
      <NextStep
        href="/expansion"
        step="Put it to use"
        title="What's new if I expand?"
        text="Pick what you already follow and what you're adding: see only the rules you don't meet yet."
      />
    </div>
  );
}
