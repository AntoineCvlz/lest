import type { Metadata } from "next";

import { WorkoutSession } from "@/features/training/workout-session";
import { PageHeader } from "@/shared/ui/page-header";

export const metadata: Metadata = { title: "Séance" };

export default function SessionPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-5 pt-8 pb-10 sm:pt-16">
      <PageHeader title="Séance" />
      <WorkoutSession />
    </main>
  );
}
