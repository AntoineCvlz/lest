import type { Metadata } from "next";

import { RoutineLibrary } from "@/features/training/routine-library";
import { PageHeader } from "@/shared/ui/page-header";

export const metadata: Metadata = { title: "Explorer" };

export default function ExplorePage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-5 pt-8 pb-10 sm:pt-16">
      <PageHeader
        title="Explorer"
        back={{ href: "/seance/programmes", label: "Revenir aux programmes" }}
        description="Des programmes prêts à l’emploi : ajoutez-en un, puis adaptez ses séries à votre niveau."
      />
      <RoutineLibrary />
    </main>
  );
}
