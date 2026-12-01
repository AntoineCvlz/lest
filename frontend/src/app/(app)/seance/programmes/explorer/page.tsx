import type { Metadata } from "next";

import { TextLink } from "@/features/auth/text-link";
import { RoutineLibrary } from "@/features/training/routine-library";

export const metadata: Metadata = { title: "Explorer" };

export default function ExplorePage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-5 pt-8 pb-10 sm:pt-16">
      <TextLink href="/seance/programmes" className="self-start">
        Mes programmes
      </TextLink>
      <div className="flex flex-col gap-3">
        <h1 className="text-[30px] leading-[1.05] font-extrabold type-title">Explorer</h1>
        <p className="text-ink-muted">
          Des programmes prêts à l’emploi : ajoutez-en un, puis adaptez ses séries à votre niveau.
        </p>
      </div>
      <RoutineLibrary />
    </main>
  );
}
