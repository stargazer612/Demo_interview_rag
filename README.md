# SR&ED Live Co-Pilot

Side-by-side web companion for EY SR&ED discovery calls. Keep it open next to Microsoft Teams—no Teams bot or IT admin approval required.

## What it does

1. **Brain** — searchable CRA-aligned SR&ED rules pack (swap in firm playbooks later).
2. **Live listener** — browser mic transcription, plus **Replay sample** for reliable demos.
3. **Quiet checklist** — every ~12s, analyzes the newest transcript window for project, uncertainty, systematic investigation, work, and advancement. Marks gaps as **Not Discussed Yet**.
4. **Outputs** — mid-call quote-backed questions, plus end-of-call qualification outlook and follow-up email draft.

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

### Optional LLM upgrade

Set `OPENAI_API_KEY` (and optionally `OPENAI_MODEL`) in the environment. Without a key, the deterministic rules engine powers the full demo offline.

## Stack

Next.js, TypeScript, Tailwind CSS, Radix/shadcn-style primitives.
