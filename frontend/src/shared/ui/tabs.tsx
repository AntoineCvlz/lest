"use client";

import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";

export interface Tab {
  /** Clé stable (jamais affichée). */
  id: string;
  label: string;
  content: ReactNode;
}

/**
 * Onglets (motif WAI-ARIA « tabs », activation automatique) : un seul onglet dans l'ordre de
 * tabulation, flèches gauche et droite pour passer au voisin, Début et Fin pour les extrêmes.
 * Seul le panneau actif est rendu. 48 px de haut, état sélectionné porté par le fond, le
 * trait et `aria-selected` (jamais la couleur seule).
 */
export function Tabs({
  label,
  tabs,
  initial,
}: {
  /** Nom accessible de la liste d'onglets. */
  label: string;
  tabs: readonly Tab[];
  initial?: string;
}) {
  const base = useId();
  const [selected, setSelected] = useState(initial ?? tabs[0]?.id ?? "");
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const index = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === selected),
  );
  const active = tabs[index];

  function select(next: number) {
    const tab = tabs[(next + tabs.length) % tabs.length];
    if (!tab) return;
    setSelected(tab.id);
    buttons.current.get(tab.id)?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const moves: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: tabs.length - 1,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  }

  return (
    <div className="flex flex-col gap-6">
      <div
        role="tablist"
        aria-label={label}
        className="border-line-subtle flex flex-wrap gap-1 border-b"
      >
        {tabs.map((tab) => {
          const current = tab.id === active?.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                if (node) buttons.current.set(tab.id, node);
                else buttons.current.delete(tab.id);
              }}
              type="button"
              role="tab"
              id={`${base}-${tab.id}`}
              aria-selected={current}
              aria-controls={`${base}-${tab.id}-panneau`}
              tabIndex={current ? 0 : -1}
              className={[
                "-mb-px min-h-12 shrink-0 border-b-2 px-4 font-semibold whitespace-nowrap",
                current
                  ? "border-accent-ink text-ink bg-surface rounded-t-control"
                  : "text-ink-muted border-transparent",
              ].join(" ")}
              onClick={() => {
                setSelected(tab.id);
              }}
              onKeyDown={onKeyDown}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {active && (
        <div
          role="tabpanel"
          id={`${base}-${active.id}-panneau`}
          aria-labelledby={`${base}-${active.id}`}
          className="flex flex-col gap-4"
        >
          {active.content}
        </div>
      )}
    </div>
  );
}
