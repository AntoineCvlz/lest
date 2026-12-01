import type { Metadata } from "next";

import { TextLink } from "@/features/auth/text-link";
import { ProgramList } from "@/features/training/program-list";
import { PageHeader } from "@/shared/ui/page-header";

export const metadata: Metadata = { title: "Programmes" };

export default function ProgramsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-5 pt-8 pb-10 sm:pt-16">
      <PageHeader
        title="Programmes"
        back={{ href: "/seance", label: "Revenir à la séance" }}
        description="Des séances types, chacune avec ses exercices et leurs séries prévues."
      >
        <TextLink href="/seance/programmes/explorer" className="self-start">
          Explorer des programmes prêts à l’emploi
        </TextLink>
      </PageHeader>
      <ProgramList />
    </main>
  );
}
