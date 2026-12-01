# SR&ED Live Co-Pilot

Side-by-side web companion for EY SR&ED discovery calls. Keep it open next to Microsoft Teams—no Teams bot or IT admin approval required.

## What it does

1. **Brain (from your notebook)** — PDF RAG flow from `notebooks/sred-pdf-rag.ipynb`: extract → index → retrieve → answer. Upload SR&ED PDFs in the Brain drawer; call checklist suggestions are grounded with retrieved passages.
2. **Live listener** — browser mic transcription, plus **Replay sample** for reliable demos.
3. **Quiet checklist** — every ~12s, analyzes the newest transcript window for project, uncertainty, systematic investigation, work, and advancement. Marks gaps as **Not Discussed Yet**.
4. **Outputs** — mid-call quote-backed questions, plus end-of-call qualification outlook and follow-up email draft.

### Notebook vs web port

| Path | Where | Stack |
| --- | --- | --- |
| Full offline (OCR + FAISS + Ollama) | `notebooks/sred-pdf-rag.ipynb`, `brain/pipeline.py` | pymupdf, pdfplumber, tesseract, sentence-transformers, faiss, Ollama/Mistral |
| Published web Brain | `src/lib/pdf-rag.ts` | pdf-parse, TF-IDF retrieval, extractive answers (optional local `OLLAMA_BASE_URL`) |

## Run locally

```bash
npm install
npm run dev -- -p 4317
```

Open [http://localhost:4317](http://localhost:4317).

### Partner demo path

1. Click **Replay sample**.
2. Watch the transcript drip in and the checklist fill from client quotes.
3. Click **Suggest now** anytime for mid-call probes.
4. Click **End call & draft** for outlook + email.

### Security notes

API routes require a signed-in Cursor viewer (simulated locally), enforce per-user rate limits, and reject oversized transcripts. Analysis runs only through the local rules engine — call text is never sent to a third-party model.

## Stack

Next.js, TypeScript, Tailwind CSS, Radix/shadcn-style primitives.
