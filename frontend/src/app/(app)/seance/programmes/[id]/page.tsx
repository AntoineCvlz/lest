import type { Metadata } from "next";

import { ProgramEditor } from "@/features/training/program-editor";
import { BackLink } from "@/shared/ui/back-link";

export const metadata: Metadata = { title: "Programme" };

// Props typées à la main : `PageProps` n'existe qu'après `next typegen` (CLAUDE.md).
export default async function ProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-3 px-5 pt-8 pb-10 sm:pt-16">
      <BackLink href="/seance/programmes" label="Revenir aux programmes" />
      <ProgramEditor id={id} />
    </main>
  );
}
