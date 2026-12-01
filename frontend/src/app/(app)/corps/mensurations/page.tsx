import type { Metadata } from "next";

import { BodyNav } from "@/features/body/body-nav";
import { MeasurementJournal } from "@/features/body/measurement-journal";
import { PageHeader } from "@/shared/ui/page-header";

export const metadata: Metadata = { title: "Mensurations" };

export default function MeasurementsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-5 pt-8 pb-10 sm:pt-16">
      <PageHeader title="Mensurations" />
      <BodyNav />
      <MeasurementJournal />
    </main>
  );
}
