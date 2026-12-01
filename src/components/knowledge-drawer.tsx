"use client";

import { useEffect, useMemo, useState } from "react";
import { SRED_KNOWLEDGE } from "@/lib/sred-knowledge";
import { Button } from "@/components/ui/button";

type AskChunk = {
  id: string;
  source: string;
  page: number;
  score: number;
  excerpt: string;
};

type BrainStatus = {
  blocks: number;
  sources: string[];
  updatedAt: string;
};

export function KnowledgeDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [question, setQuestion] = useState(
    "What counts as technological uncertainty for software?",
  );
  const [answer, setAnswer] = useState<string | null>(null);
  const [chunks, setChunks] = useState<AskChunk[]>([]);
  const [mode, setMode] = useState<string | null>(null);
  const [status, setStatus] = useState<BrainStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SRED_KNOWLEDGE;
    return SRED_KNOWLEDGE.filter((chunk) =>
      `${chunk.title} ${chunk.content} ${chunk.category}`
        .toLowerCase()
        .includes(q),
    );
  }, [query]);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      try {
        const res = await fetch("/api/brain/status");
        if (!res.ok) return;
        setStatus((await res.json()) as BrainStatus);
      } catch {
        // ignore status failures in drawer
      }
    })();
  }, [open]);

  async function askBrain() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/brain/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Ask failed");
      setAnswer(data.answer as string);
      setChunks((data.chunks as AskChunk[]) || []);
      setMode(data.mode as string);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ask failed");
    } finally {
      setBusy(false);
    }
  }

  async function onUpload(file: File | null) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/brain/ingest", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Ingest failed");
      setStatus({
        blocks: data.blocks,
        sources: status
          ? [...new Set([...status.sources, data.source])]
          : [data.source],
        updatedAt: data.updatedAt,
      });
      setAnswer(
        `Indexed “${data.source}” (${data.chars} characters, ${data.blocks} total blocks). Ask a question next.`,
      );
      setChunks([]);
      setMode("ingest");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ingest failed");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="knowledge-drawer wide"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="SR&ED knowledge brain"
      >
        <header>
          <div>
            <p className="eyebrow">Brain</p>
            <h2>SR&amp;ED PDF RAG</h2>
          </div>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </header>
        <p className="drawer-note">
          Powered by your notebook pipeline (
          <code>notebooks/sred-pdf-rag.ipynb</code>
          ): extract → index → retrieve → answer. The web app uses a light
          retrieval port; full OCR + FAISS + Ollama stays in{" "}
          <code>brain/pipeline.py</code> for offline laptops.
        </p>

        <div className="brain-status">
          <span>{status?.blocks ?? "…"} blocks</span>
          <span>{status?.sources?.length ?? 0} sources</span>
        </div>

        <label className="upload-row">
          <span>Upload SR&amp;ED PDF</span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            disabled={busy}
            onChange={(e) => void onUpload(e.target.files?.[0] ?? null)}
          />
        </label>

        <div className="ask-row">
          <textarea
            className="search-input ask-input"
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about CRA criteria, evidence, or an uploaded PDF…"
          />
          <Button
            size="sm"
            variant="accent"
            disabled={busy || !question.trim()}
            onClick={() => void askBrain()}
          >
            {busy ? "Working…" : "Ask brain"}
          </Button>
        </div>

        {error ? <div className="banner-warn">{error}</div> : null}

        {answer ? (
          <div className="brain-answer">
            <p className="eyebrow">Answer · {mode ?? "rules"}</p>
            <pre>{answer}</pre>
            {chunks.length > 0 ? (
              <div className="chunk-list">
                {chunks.map((c) => (
                  <article key={c.id}>
                    <p className="eyebrow">
                      {c.source} · p.{c.page} · score {c.score}
                    </p>
                    <p>{c.excerpt}</p>
                  </article>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <input
          className="search-input"
          placeholder="Filter seeded CRA cards…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="knowledge-list">
          {results.map((chunk) => (
            <article key={chunk.id}>
              <p className="eyebrow">{chunk.category}</p>
              <h3>{chunk.title}</h3>
              <p>{chunk.content}</p>
            </article>
          ))}
        </div>
      </aside>
    </div>
  );
}
