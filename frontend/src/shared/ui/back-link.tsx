import Link from "next/link";

export interface BackLinkProps {
  /** Page parente dans l'arborescence (jamais l'historique : prévisible après un lien direct). */
  href: string;
  /** Texte visible, qui est aussi le nom accessible (« Revenir aux programmes »). */
  label: string;
}

/**
 * Retour à la page parente, en tête d'écran, toujours au même endroit. Souligné (pas seulement
 * coloré) et cible de 44 px ; le chevron est décoratif.
 */
export function BackLink({ href, label }: BackLinkProps) {
  return (
    <Link
      href={href}
      className="text-ink inline-flex min-h-11 items-center gap-1 self-start font-semibold underline underline-offset-4"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-5 shrink-0 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]"
      >
        <path d="M15 5l-7 7 7 7" />
      </svg>
      {label}
    </Link>
  );
}
