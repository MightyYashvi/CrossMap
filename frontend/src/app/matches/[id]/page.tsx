"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useApi, type MatchDetail } from "@/lib/api";
import { finalSide } from "@/lib/labels";
import { ErrorBox, Loading } from "@/components/bits";
import { MatchSummary, ReviewControls, RuleCard } from "@/components/review";

export default function MatchDetailPage() {
  return (
    <Suspense fallback={<Loading what="Loading match" />}>
      <MatchDetailView />
    </Suspense>
  );
}

function MatchDetailView() {
  const { id } = useParams<{ id: string }>();
  const matchId = decodeURIComponent(id);
  const res = useApi<MatchDetail>(`/matches/${encodeURIComponent(matchId)}`);
  const [updated, setD] = useState<MatchDetail | undefined>();
  const d = updated || res.data;

  if (res.error) return <ErrorBox error={res.error} onRetry={res.reload} />;
  if (!d) return <Loading what="Loading match" />;
  const side = finalSide(d.match);

  return (
    <div className="space-y-5">
      <Link href="/matches" className="text-sm underline underline-offset-2">
        ← all matches
      </Link>
      <div className="surface p-5">
        <MatchSummary m={d.match} />
        <div className="mt-4 border-t pt-4">
          <ReviewControls key={d.match.status + d.match.human_label} m={d.match} onDone={setD} />
        </div>
      </div>
      <div className="stagger grid gap-4 lg:grid-cols-2">
        <RuleCard rule={d.rule_a} stricter={side === "a"} />
        <RuleCard rule={d.rule_b} stricter={side === "b"} />
      </div>
      <p className="text-xs text-muted-foreground">
        Judged by {d.match.judge} · candidate similarity {Math.round(d.match.similarity * 100)}% · match id{" "}
        <code className="font-mono">{d.match.match_id}</code>
      </p>
    </div>
  );
}
