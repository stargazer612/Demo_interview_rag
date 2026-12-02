"use client";

import { useEffect, useRef, useState } from "react";
import type { TranscriptLine } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type SpokenRole = "Interviewer" | "Candidate";

function speakerLabel(speaker: TranscriptLine["speaker"]): SpokenRole {
  return speaker === "Client" || speaker === "Speaker 2" ? "Candidate" : "Interviewer";
}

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
  micRole,
  onMicRole,
  onAddLine,
}: {
  lines: TranscriptLine[];
  listening: boolean;
  mode: "idle" | "replay" | "live";
  micRole: SpokenRole;
  onMicRole: (role: SpokenRole) => void;
  onAddLine: (speaker: "Consultant" | "Client", text: string) => void;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");
  const [draftRole, setDraftRole] = useState<SpokenRole>("Candidate");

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
              Start listening to capture this computer&apos;s microphone, or
              add lines for the other person. A Meet or Teams call does not
              send its audio here on its own.
            </p>
          </div>
        ) : (
          lines.map((line) => {
            const role = speakerLabel(line.speaker);
            return (
              <div
                key={line.id}
                className={cn(
                  "transcript-line",
                  role === "Interviewer" ? "is-consultant" : "is-client",
                )}
              >
                <div className="line-meta">
                  <span>{role}</span>
                  <span>{formatClock(line.timestampSec)}</span>
                </div>
                <p>{line.text}</p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form
        className="line-composer"
        onSubmit={(event) => {
          event.preventDefault();
          const text = draft.trim();
          if (!text) return;
          onAddLine(draftRole === "Candidate" ? "Client" : "Consultant", text);
          setDraft("");
        }}
      >
        <div className="composer-roles">
          <span>Mic is</span>
          {(["Interviewer", "Candidate"] as const).map((role) => (
            <Button
              key={role}
              type="button"
              size="sm"
              variant={micRole === role ? "accent" : "outline"}
              onClick={() => onMicRole(role)}
            >
              {role}
            </Button>
          ))}
        </div>
        <div className="composer-roles">
          <span>Add line as</span>
          {(["Interviewer", "Candidate"] as const).map((role) => (
            <Button
              key={role}
              type="button"
              size="sm"
              variant={draftRole === role ? "accent" : "outline"}
              onClick={() => setDraftRole(role)}
            >
              {role}
            </Button>
          ))}
        </div>
        <div className="composer-row">
          <input
            className="search-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Type what was just said, then add it to the transcript"
            maxLength={1200}
          />
          <Button type="submit" size="sm" variant="outline" disabled={!draft.trim()}>
            Add
          </Button>
        </div>
      </form>
    </section>
  );
}
