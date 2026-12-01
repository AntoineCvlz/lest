import type { Metadata } from "next";

import { BodyNav } from "@/features/body/body-nav";
import { PhotoJournal } from "@/features/body/photo-journal";
import { PageHeader } from "@/shared/ui/page-header";

export const metadata: Metadata = { title: "Photos" };

export default function PhotosPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-5 pt-8 pb-10 sm:pt-16">
      <PageHeader title="Photos" />
      <BodyNav />
      <PhotoJournal />
    </main>
  );
}
