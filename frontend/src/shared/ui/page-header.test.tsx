import { render, screen } from "@testing-library/react";
import Link from "next/link";

import { PageHeader } from "./page-header";

describe("PageHeader", () => {
  it("donne le seul titre de la page, sans retour sur une page d'onglet", () => {
    render(<PageHeader title="Séance" />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Séance" })).toBeVisible();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("place le retour vers la page parente avant le titre", () => {
    render(
      <PageHeader
        title="Explorer"
        back={{ href: "/seance/programmes", label: "Revenir aux programmes" }}
        description="Des programmes prêts à l’emploi."
      />,
    );

    const back = screen.getByRole("link", { name: "Revenir aux programmes" });
    expect(back).toHaveAttribute("href", "/seance/programmes");
    const title = screen.getByRole("heading", { level: 1, name: "Explorer" });
    // Le retour précède le titre dans l'ordre de lecture et de tabulation.
    expect(back.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Des programmes prêts à l’emploi.")).toBeVisible();
  });

  it("garde les liens secondaires sous l'introduction", () => {
    render(
      <PageHeader title="Programmes">
        <Link href="/seance/programmes/explorer">Explorer des programmes</Link>
      </PageHeader>,
    );

    expect(screen.getByRole("link", { name: "Explorer des programmes" })).toBeVisible();
  });
});
