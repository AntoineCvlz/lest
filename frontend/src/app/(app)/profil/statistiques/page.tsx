import type { Metadata } from "next";

import { TextLink } from "@/features/auth/text-link";
import { TrainingStats } from "@/features/insights/training-stats";

export const metadata: Metadata = { title: "Mes statistiques" };

export default function StatisticsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-5 pt-8 pb-10 sm:pt-16">
      <TextLink href="/profil" className="self-start">
        Profil
      </TextLink>
      <div className="flex flex-col gap-3">
        <h1 className="text-[30px] leading-[1.05] font-extrabold type-title">Mes statistiques</h1>
        <p className="text-ink-muted">Séances terminées : temps, volume, régularité et muscles.</p>
      </div>
      <TrainingStats />
    </main>
  );
}
