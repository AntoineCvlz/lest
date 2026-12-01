import type { ReactNode } from "react";

import { BackLink, type BackLinkProps } from "./back-link";

export interface PageHeaderProps {
  /** Titre de la page : le seul `h1`. */
  title: string;
  /** Retour à la page parente ; absent sur les pages des onglets. */
  back?: BackLinkProps;
  /** Phrase d'introduction sous le titre. */
  description?: string;
  /** Liens ou actions secondaires sous l'introduction. */
  children?: ReactNode;
}

/** En-tête des pages de l'app : retour éventuel, titre, introduction. */
export function PageHeader({ title, back, description, children }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-3">
      {back ? <BackLink {...back} /> : null}
      <h1 className="type-title text-[30px] leading-[1.05] font-extrabold">{title}</h1>
      {description ? <p className="text-ink-muted">{description}</p> : null}
      {children}
    </header>
  );
}
