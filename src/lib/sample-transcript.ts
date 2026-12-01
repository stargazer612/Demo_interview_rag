import type { TranscriptLine } from "./types";

/** Demo call: software latency / legacy hardware SR&ED discovery interview */
export const SAMPLE_TRANSCRIPT: TranscriptLine[] = [
  {
    id: "l1",
    speaker: "Consultant",
    text: "Thanks for joining. Today I want to understand the technical work your team did on the order-routing service this fiscal year—especially where standard approaches fell short.",
    timestampSec: 0,
  },
  {
    id: "l2",
    speaker: "Client",
    text: "Sure. We rebuilt the routing engine that assigns warehouse pick tickets. It sits on a ten-year-old on-prem stack, and leadership wanted sub-50ms p95 under Black Friday load.",
    timestampSec: 8,
  },
  {
    id: "l3",
    speaker: "Consultant",
    text: "When you say rebuilt—was this mostly implementing a known architecture, or were there problems you couldn't resolve from documentation or vendor guidance?",
    timestampSec: 22,
  },
  {
    id: "l4",
    speaker: "Client",
    text: "We started with the textbook approach: Redis caching of route tables plus horizontal pods. On paper it should have worked. In production it still spiked to about 200ms under load, especially when inventory locks contended.",
    timestampSec: 34,
  },
  {
    id: "l5",
    speaker: "Consultant",
    text: "So caching alone didn't close the gap. What did the team try next, and how did you decide what to test?",
    timestampSec: 52,
  },
  {
    id: "l6",
    speaker: "Client",
    text: "We formed three hypotheses. First, that lock contention on the legacy SQL store was the bottleneck. Second, that our graph traversal for substitutions was O(n²) in deep kits. Third, that network hops to the warehouse PLC gateways were dominating.",
    timestampSec: 64,
  },
  {
    id: "l7",
    speaker: "Client",
    text: "We instrumented each path with flame graphs and synthetic load at 2x peak. Hypothesis one was partly true—row-level locks ballooned—but even after optimistic locking, p95 stayed near 140ms. Hypothesis three was wrong; gateway latency was under 4ms.",
    timestampSec: 82,
  },
  {
    id: "l8",
    speaker: "Consultant",
    text: "And the graph traversal hypothesis?",
    timestampSec: 104,
  },
  {
    id: "l9",
    speaker: "Client",
    text: "That one held. We replaced the recursive substitution walker with a precomputed DAG and incremental invalidation. After two failed designs—memoization tables that thrashed memory, then a Bloom-filter approach that produced false negatives—we landed on a versioned adjacency list that kept p95 around 48ms.",
    timestampSec: 110,
  },
  {
    id: "l10",
    speaker: "Consultant",
    text: "What knowledge do you have now that you didn't at the start of the project?",
    timestampSec: 136,
  },
  {
    id: "l11",
    speaker: "Client",
    text: "We learned that standard cache-aside patterns break down when substitution graphs invalidate faster than TTL windows on our kit mix. The advancement was really the invalidation protocol and proving which layers actually mattered on this hardware.",
    timestampSec: 146,
  },
  {
    id: "l12",
    speaker: "Consultant",
    text: "How much of the calendar time was pure feature work after the uncertainty was resolved versus experimental investigation?",
    timestampSec: 168,
  },
  {
    id: "l13",
    speaker: "Client",
    text: "Roughly twelve weeks of experimentation and measurement, then maybe five weeks wiring dashboards and rollout. We still need to pull the experiment logs and the two discarded design docs for your file.",
    timestampSec: 180,
  },
  {
    id: "l14",
    speaker: "Consultant",
    text: "Perfect—those contemporaneous records will matter. Any other technical projects this year with similar uncertainty?",
    timestampSec: 198,
  },
  {
    id: "l15",
    speaker: "Client",
    text: "There's a computer-vision QC pilot, but that one's still early and mostly vendor PoC work so far. The routing engine is the main story.",
    timestampSec: 210,
  },
];

export const SAMPLE_TRANSCRIPT_TITLE =
  "Sample: Order-routing latency on legacy hardware";
