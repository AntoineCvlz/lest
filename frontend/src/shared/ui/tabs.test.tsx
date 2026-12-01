import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { Tabs } from "./tabs";

const TABS = [
  { id: "resume", label: "Résumé", content: <p>Courbes</p> },
  { id: "historique", label: "Historique", content: <p>Séances</p> },
  { id: "records", label: "Records", content: <p>Meilleurs</p> },
];

describe("Tabs", () => {
  it("montre le premier panneau, relié à son onglet", () => {
    render(<Tabs label="Fiche" tabs={TABS} />);

    const tab = screen.getByRole("tab", { name: "Résumé" });
    expect(screen.getByRole("tablist", { name: "Fiche" })).toBeVisible();
    expect(tab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Résumé" })).toHaveTextContent("Courbes");
    expect(screen.queryByText("Séances")).toBeNull();
  });

  it("change d'onglet au clic et au clavier, un seul onglet dans l'ordre de tabulation", async () => {
    const user = userEvent.setup();
    render(<Tabs label="Fiche" tabs={TABS} initial="historique" />);

    await user.tab();
    expect(screen.getByRole("tab", { name: "Historique" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Records" })).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Meilleurs");
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Résumé" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Records" })).toHaveFocus();
    await user.keyboard("{Home}{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Records" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("tab", { name: "Records" })).not.toHaveFocus();

    await user.click(screen.getByRole("tab", { name: "Historique" }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Séances");
    expect(screen.getAllByRole("tab").filter((tab) => tab.tabIndex === 0)).toHaveLength(1);
  });
});
