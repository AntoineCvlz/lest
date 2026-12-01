import type { Metadata } from "next";

import { TrainingStats } from "@/features/insights/training-stats";
import { PageHeader } from "@/shared/ui/page-header";

export const metadata: Metadata = { title: "Mes statistiques" };

export default function StatisticsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-5 pt-8 pb-10 sm:pt-16">
      <PageHeader
        title="Mes statistiques"
        back={{ href: "/profil", label: "Revenir au profil" }}
        description="Séances terminées : temps, volume, régularité et muscles."
      />
      <TrainingStats />
    </main>
  );
}
