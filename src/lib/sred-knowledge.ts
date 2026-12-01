/**
 * Public CRA SR&ED criteria distilled for PoC grounding.
 * Replace / extend with firm playbooks once available.
 * Sources conceptually aligned with CRA SR&ED policy (eligibility, T661 themes).
 */

export type KnowledgeChunk = {
  id: string;
  title: string;
  category: "eligibility" | "evidence" | "exclusion" | "interview";
  content: string;
};

export const SRED_KNOWLEDGE: KnowledgeChunk[] = [
  {
    id: "elig-1",
    title: "Three pillars of SR&ED",
    category: "eligibility",
    content:
      "Eligible SR&ED work must show: (1) technological uncertainty — a problem that could not be resolved by standard practice or publicly available information alone; (2) systematic investigation — formulated hypotheses, experiments/analysis, and results recorded; (3) technological advancement — an advance in knowledge or capability, even if the project failed commercially.",
  },
  {
    id: "elig-2",
    title: "Routine vs experimental development",
    category: "exclusion",
    content:
      "Ordinary coding, bug fixes, configuring known tools, following vendor documentation, or applying standard industry methods without unresolved technical uncertainty is generally not SR&ED. The key discriminator is whether competent professionals in the field faced uncertainty that required experimental investigation.",
  },
  {
    id: "elig-3",
    title: "Software-specific signals",
    category: "eligibility",
    content:
      "Strong software SR&ED signals include: novel algorithms under load or latency constraints, unknown interactions across legacy stacks, failed attempts with standard approaches (caching, sharding, off-the-shelf libraries), and measured experiments comparing hypotheses. Weak signals include feature delivery, UI polish, migrations without uncertainty, and pure project management.",
  },
  {
    id: "evid-1",
    title: "Evidence CRA expects",
    category: "evidence",
    content:
      "Capture who did the work, what uncertainties existed at the start, what alternatives were tried, test designs and outcomes, timelines, and how knowledge advanced. Contemporaneous notes, experiment logs, and technical design records matter more than marketing claims.",
  },
  {
    id: "evid-2",
    title: "What 'Not Discussed Yet' means",
    category: "evidence",
    content:
      "If the client has not spoken to a pillar, mark it Not Discussed Yet. Do not invent uncertainties, experiments, or advancements. Every suggested follow-up question must cite an exact client quote when possible, or explicitly note the gap.",
  },
  {
    id: "int-1",
    title: "Interview goals for consultants",
    category: "interview",
    content:
      "A strong SR&ED discovery call confirms the project boundary, surfaces technological uncertainties in the client's words, documents systematic trials (including failed ones), separates SR&ED from supporting work, and leaves with a clear list of missing evidence for follow-up.",
  },
  {
    id: "int-2",
    title: "High-value probe questions",
    category: "interview",
    content:
      "Useful probes: What specifically did not work when you applied the standard approach? What did you believe would happen before the experiment? How did you measure success or failure? What knowledge do you have now that you lacked at the start? Which work was pure implementation after the uncertainty was resolved?",
  },
];

export const KNOWLEDGE_PROMPT_BLOCK = SRED_KNOWLEDGE.map(
  (chunk) => `### ${chunk.title}\n${chunk.content}`,
).join("\n\n");

export function searchKnowledge(query: string, limit = 4): KnowledgeChunk[] {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 3);

  const scored = SRED_KNOWLEDGE.map((chunk) => {
    const hay = `${chunk.title} ${chunk.content}`.toLowerCase();
    const score = terms.reduce(
      (acc, term) => acc + (hay.includes(term) ? 1 : 0),
      0,
    );
    return { chunk, score };
  })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);

  return (scored.length ? scored : SRED_KNOWLEDGE.map((chunk) => ({ chunk, score: 0 })))
    .slice(0, limit)
    .map((s) => s.chunk);
}
