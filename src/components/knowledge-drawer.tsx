"use client";

import { useMemo, useState } from "react";
import { SRED_KNOWLEDGE } from "@/lib/sred-knowledge";
import { Button } from "@/components/ui/button";

export function KnowledgeDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SRED_KNOWLEDGE;
    return SRED_KNOWLEDGE.filter((chunk) =>
      `${chunk.title} ${chunk.content} ${chunk.category}`
        .toLowerCase()
        .includes(q),
    );
  }, [query]);

  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="knowledge-drawer"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="SR&ED knowledge brain"
      >
        <header>
          <div>
            <p className="eyebrow">Brain</p>
            <h2>SR&amp;ED rules pack</h2>
          </div>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </header>
        <p className="drawer-note">
          Public CRA-aligned criteria for the PoC. Swap in Shannon’s firm
          playbooks, cases, and newsletters when available.
        </p>
        <input
          className="search-input"
          placeholder="Search uncertainty, evidence, exclusions…"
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
