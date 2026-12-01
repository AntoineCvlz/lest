import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { PageHeader } from "./page-header";

const meta = {
  title: "Navigation/PageHeader",
  component: PageHeader,
  args: { title: "Séance" },
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Page d'un onglet : titre seul. */
export const PageOnglet: Story = {
  name: "Page d’onglet",
};

/** Sous-page : retour vers la page parente, titre, introduction. */
export const SousPage: Story = {
  name: "Sous-page",
  args: {
    title: "Explorer",
    back: { href: "/seance/programmes", label: "Revenir aux programmes" },
    description:
      "Des programmes prêts à l’emploi : ajoutez-en un, puis adaptez ses séries à votre niveau.",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const back = canvas.getByRole("link", { name: "Revenir aux programmes" });
    // Rendu réel : cible d'au moins 44 px et lien souligné (pas la couleur seule).
    await expect(back.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(getComputedStyle(back).textDecorationLine).toBe("underline");
    const title = canvas.getByRole("heading", { level: 1 });
    await document.fonts.load(`800 30px ${getComputedStyle(title).fontFamily}`);
    await expect(getComputedStyle(title).fontSize).toBe("30px");
  },
};
