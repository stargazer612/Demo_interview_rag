"use client";

import { useEffect, useRef } from "react";
import type { TranscriptLine } from "@/lib/types";
import { cn } from "@/lib/utils";

function formatClock(sec: number) {
  const m = Math.floor(sec / 60)
    .toString()
    .padStart(2, "0");
  const s = Math.floor(sec % 60)
    .toString()
    .padStart(2, "0");
  return `${m}:${s}`;
}

export function TranscriptPanel({
  lines,
  listening,
  mode,
}: {
  lines: TranscriptLine[];
  listening: boolean;
  mode: "idle" | "replay" | "live";
}) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [lines.length]);

  return (
    <section className="panel transcript-panel">
      <header className="panel-header">
        <div>
          <p className="eyebrow">Live listener</p>
          <h2>Call transcript</h2>
        </div>
        <div className="listen-badge" data-active={listening || undefined}>
          <span className="pulse-dot" />
          {mode === "replay"
            ? "Replay running"
            : mode === "live"
              ? "Listening"
              : "Standby"}
        </div>
      </header>

      <div className="transcript-scroll">
        {lines.length === 0 ? (
          <div className="empty-state">
            <p>
              Start <strong>Replay sample</strong> for the Dec 3 demo, or{" "}
              <strong>Start listening</strong> to capture mic audio beside
              Teams.
            </p>
          </div>
        ) : (
          lines.map((line) => {
            const isConsultant =
              line.speaker === "Consultant" || line.speaker === "Speaker 1";
            return (
              <div
                key={line.id}
                className={cn(
                  "transcript-line",
                  isConsultant ? "is-consultant" : "is-client",
                )}
              >
                <div className="line-meta">
                  <span>{line.speaker}</span>
                  <span>{formatClock(line.timestampSec)}</span>
                </div>
                <p>{line.text}</p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>
    </section>
  );
}
