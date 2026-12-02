"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpenText,
  Mic,
  RotateCcw,
  Square,
  Play,
} from "lucide-react";
import { ChecklistPanel } from "@/components/checklist-panel";
import { KnowledgeDrawer } from "@/components/knowledge-drawer";
import { QuestionsPanel } from "@/components/questions-panel";
import { SummaryPanel } from "@/components/summary-panel";
import { TranscriptPanel } from "@/components/transcript-panel";
import { Button } from "@/components/ui/button";
import { emptyChecklist } from "@/lib/analyzer";
import {
  SAMPLE_TRANSCRIPT,
  SAMPLE_TRANSCRIPT_TITLE,
} from "@/lib/sample-transcript";
import type {
  AnalyzeResponse,
  CallSummary,
  FinalizeResponse,
  SredChecklist,
  TranscriptLine,
} from "@/lib/types";

type Mode = "idle" | "replay" | "live";

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
};

declare global {
  interface Window {
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    SpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

const ANALYZE_EVERY_MS = 12000;

export function CopilotApp() {
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [checklist, setChecklist] = useState<SredChecklist>(emptyChecklist());
  const [summary, setSummary] = useState<CallSummary | null>(null);
  const [mode, setMode] = useState<Mode>("idle");
  const [analyzing, setAnalyzing] = useState(false);
  const [ending, setEnding] = useState(false);
  const [knowledgeOpen, setKnowledgeOpen] = useState(false);
  const [sourceLabel, setSourceLabel] = useState<"rules" | "llm" | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [replayIndex, setReplayIndex] = useState(0);
  const [micRole, setMicRole] = useState<"Interviewer" | "Candidate">("Interviewer");

  const linesRef = useRef<TranscriptLine[]>([]);
  const checklistRef = useRef(checklist);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const replayTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const analyzeTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const liveStartRef = useRef<number>(0);
  const micRoleRef = useRef(micRole);
  const shouldRestartLiveRef = useRef(false);

  useEffect(() => {
    linesRef.current = lines;
  }, [lines]);

  useEffect(() => {
    checklistRef.current = checklist;
  }, [checklist]);

  useEffect(() => {
    micRoleRef.current = micRole;
  }, [micRole]);

  const analyzeNow = useCallback(async (suggest = false) => {
    const current = linesRef.current;
    if (!current.length) return;
    setAnalyzing(true);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines: current,
          previous: checklistRef.current,
          suggest,
        }),
      });
      if (res.status === 401) {
        setLiveError(
          "Sign-in required for analysis. Locally this uses a simulated viewer; publish as private or team so Cursor can identify callers.",
        );
        return;
      }
      if (res.status === 429) {
        setLiveError("Rate limit reached. Wait a moment and try again.");
        return;
      }
      const data = (await res.json()) as AnalyzeResponse & { error?: string };
      if (!res.ok) {
        setLiveError(data.error || "Suggest questions failed.");
        return;
      }
      setChecklist(data.checklist);
      setSourceLabel(data.source);
      setLiveError(null);
    } catch {
      setLiveError("Suggest questions failed.");
    } finally {
      setAnalyzing(false);
    }
  }, []);

  const stopAnalyzeLoop = useCallback(() => {
    if (analyzeTimerRef.current) {
      clearInterval(analyzeTimerRef.current);
      analyzeTimerRef.current = null;
    }
  }, []);

  const startAnalyzeLoop = useCallback(() => {
    stopAnalyzeLoop();
    void analyzeNow();
    analyzeTimerRef.current = setInterval(() => {
      void analyzeNow();
    }, ANALYZE_EVERY_MS);
  }, [analyzeNow, stopAnalyzeLoop]);

  const stopReplay = useCallback(() => {
    if (replayTimerRef.current) {
      clearInterval(replayTimerRef.current);
      replayTimerRef.current = null;
    }
  }, []);

  const stopLive = useCallback(() => {
    shouldRestartLiveRef.current = false;
    recognitionRef.current?.stop();
    recognitionRef.current = null;
  }, []);

  const resetSession = useCallback(() => {
    stopReplay();
    stopLive();
    stopAnalyzeLoop();
    setMode("idle");
    setLines([]);
    setChecklist(emptyChecklist());
    setSummary(null);
    setSourceLabel(null);
    setLiveError(null);
    setReplayIndex(0);
  }, [stopAnalyzeLoop, stopLive, stopReplay]);

  const startReplay = useCallback(() => {
    stopLive();
    stopReplay();
    setSummary(null);
    setLiveError(null);
    setLines([]);
    setChecklist(emptyChecklist());
    setReplayIndex(0);
    setMode("replay");
    startAnalyzeLoop();

    let i = 0;
    replayTimerRef.current = setInterval(() => {
      if (i >= SAMPLE_TRANSCRIPT.length) {
        stopReplay();
        setMode("idle");
        void analyzeNow();
        return;
      }
      const next = SAMPLE_TRANSCRIPT[i];
      setLines((prev) => [...prev, next]);
      setReplayIndex(i + 1);
      i += 1;
    }, 2200);
  }, [analyzeNow, startAnalyzeLoop, stopLive, stopReplay]);

  const startLive = useCallback(() => {
    stopReplay();
    setSummary(null);
    setLiveError(null);

    const Recognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setLiveError(
        "Live mic transcription needs Chrome or Edge Speech Recognition. Use Replay sample for the partner demo.",
      );
      return;
    }

    setMode("live");
    liveStartRef.current = Date.now();
    shouldRestartLiveRef.current = true;
    startAnalyzeLoop();

    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = "en-CA";

    recognition.onresult = (event) => {
      const chunks: string[] = [];
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal) chunks.push(result[0].transcript.trim());
      }
      const text = chunks.filter(Boolean).join(" ");
      if (!text) return;

      const elapsed = Math.floor((Date.now() - liveStartRef.current) / 1000);
      const line: TranscriptLine = {
        id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        speaker: micRoleRef.current === "Candidate" ? "Client" : "Consultant",
        text,
        timestampSec: elapsed,
      };
      setLines((prev) => [...prev, line]);
    };

    recognition.onerror = (event) => {
      if (event.error === "not-allowed") {
        setLiveError("Microphone permission blocked. Allow mic access or use Replay sample.");
        shouldRestartLiveRef.current = false;
        setMode("idle");
        stopAnalyzeLoop();
      } else if (event.error !== "aborted") {
        setLiveError(`Live listener: ${event.error}`);
      }
    };

    recognition.onend = () => {
      if (shouldRestartLiveRef.current) {
        try {
          recognition.start();
        } catch {
          setMode("idle");
        }
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setLiveError("Could not start the browser speech recognizer.");
      setMode("idle");
    }
  }, [startAnalyzeLoop, stopAnalyzeLoop, stopReplay]);

  const endCall = useCallback(async () => {
    stopReplay();
    stopLive();
    stopAnalyzeLoop();
    setMode("idle");
    setEnding(true);
    try {
      await analyzeNow();
      const res = await fetch("/api/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines: linesRef.current,
          checklist: checklistRef.current,
        }),
      });
      if (!res.ok) throw new Error("Finalize failed");
      const data = (await res.json()) as FinalizeResponse;
      setSummary(data.summary);
    } catch {
      setLiveError("Could not draft the end-of-call summary.");
    } finally {
      setEnding(false);
    }
  }, [analyzeNow, stopAnalyzeLoop, stopLive, stopReplay]);

  useEffect(() => {
    return () => {
      stopReplay();
      stopLive();
      stopAnalyzeLoop();
    };
  }, [stopAnalyzeLoop, stopLive, stopReplay]);

  const listening = mode === "replay" || mode === "live";
  const progress =
    mode === "replay"
      ? Math.round((replayIndex / SAMPLE_TRANSCRIPT.length) * 100)
      : null;

  return (
    <div className="app-shell">
      <div className="atmosphere" aria-hidden />

      <header className="topbar">
        <div className="brand-block">
          <p className="brand-mark">SR&amp;ED Live Co-Pilot</p>
          <p className="brand-sub">
            Side-by-side discovery companion for EY client calls
          </p>
        </div>

        <div className="top-actions">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setKnowledgeOpen(true)}
          >
            <BookOpenText className="h-4 w-4" />
            Brain
          </Button>
          <Button
            size="sm"
            variant="accent"
            onClick={startReplay}
            disabled={mode === "replay"}
          >
            <Play className="h-4 w-4" />
            Replay sample
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={startLive}
            disabled={mode === "live"}
          >
            <Mic className="h-4 w-4" />
            Start listening
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              stopReplay();
              stopLive();
              stopAnalyzeLoop();
              setMode("idle");
            }}
            disabled={mode === "idle"}
          >
            <Square className="h-4 w-4" />
            Stop
          </Button>
          <Button size="sm" variant="ghost" onClick={resetSession}>
            <RotateCcw className="h-4 w-4" />
            Reset
          </Button>
        </div>
      </header>

      <div className="status-strip">
        <p>
          Demo tape: <strong>{SAMPLE_TRANSCRIPT_TITLE}</strong>
          {progress !== null ? ` · ${progress}% replayed` : null}
        </p>
        <p>
          Analyzer:{" "}
          <strong>
            {sourceLabel === "llm"
              ? "Local Ollama model"
              : sourceLabel === "rules"
                ? "Deterministic rules (stays on-device logic)"
                : "Waiting"}
          </strong>
          {analyzing ? " · updating checklist…" : null}
        </p>
      </div>

      {liveError ? <div className="banner-warn">{liveError}</div> : null}

      <main className="workspace">
        <div className="col left-col">
          <TranscriptPanel
            lines={lines}
            listening={listening}
            mode={mode}
            micRole={micRole}
            onMicRole={setMicRole}
            onAddLine={(speaker, text) => {
              const clean = text.trim().slice(0, 1200);
              if (!clean) return;
              setLines((prev) => [
                ...prev,
                {
                  id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  speaker,
                  text: clean,
                  timestampSec: prev.length
                    ? prev[prev.length - 1].timestampSec + 5
                    : 0,
                },
              ]);
            }}
          />
          <ChecklistPanel checklist={checklist} />
        </div>
        <div className="col right-col">
          <QuestionsPanel
            questions={checklist.suggestedQuestions}
            onRefresh={() => void analyzeNow(true)}
            refreshing={analyzing}
          />
          <SummaryPanel
            summary={summary}
            onEndCall={endCall}
            ending={ending}
            hasTranscript={lines.length > 0}
          />
        </div>
      </main>

      <footer className="app-footer">
        <p>
          The microphone hears this computer only. Meet and Teams do not send
          the remote person&apos;s audio into this page. Add their lines as the
          interview continues, then click Suggest questions.
        </p>
      </footer>

      <KnowledgeDrawer
        open={knowledgeOpen}
        onClose={() => setKnowledgeOpen(false)}
      />
    </div>
  );
}
