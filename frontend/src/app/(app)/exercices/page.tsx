import type { Metadata } from "next";

import { TextLink } from "@/features/auth/text-link";
import { ExerciseLibrary } from "@/features/training/exercise-library";
import { PageHeader } from "@/shared/ui/page-header";

export const metadata: Metadata = { title: "Exercices" };

export default function ExercisesPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-5 pt-8 pb-10 sm:pt-16">
      <PageHeader
        title="Exercices"
        back={{ href: "/seance", label: "Revenir à la séance" }}
        description="Catalogue illustré issu de RepDB. Les noms d’exercices sont en anglais pour l’instant."
      />
      <ExerciseLibrary />
      <TextLink href="/sources" className="self-start">
        Sources et licences
      </TextLink>
    </main>
  );
}
