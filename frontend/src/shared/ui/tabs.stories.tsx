import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { BarChart } from "./bar-chart";
import { Tabs } from "./tabs";

const BARS = ["3 nov.", "10 nov.", "17 nov.", "24 nov."].map((label, index) => ({
  key: label,
  label,
  value: 80 + index * 2.5,
  valueText: `${String(80 + index * 2.5).replace(".", ",")} kg`,
}));

function Sheet() {
  return (
    <Tabs
      label="Fiche d’exercice"
      tabs={[
        {
          id: "resume",
          label: "Résumé",
          content: (
            <BarChart
              title="Charge max par séance"
              bars={BARS}
              summary="87,5 kg la dernière fois"
              columnLabel="Séance du"
              valueLabel="Charge max"
            />
          ),
        },
        { id: "historique", label: "Historique", content: <p>Séances passées</p> },
        { id: "mode", label: "Mode d’emploi", content: <p>Positions et muscles</p> },
        { id: "records", label: "Records", content: <p>Meilleures valeurs</p> },
      ]}
    />
  );
}

const meta = { title: "Exercices/Onglets et histogramme", component: Sheet } satisfies Meta<
  typeof Sheet
>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FicheDExercice: Story = {
  name: "Fiche d’exercice",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = canvas.getByRole("tab", { name: "Résumé" });
    first.focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("tab", { name: "Historique" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // L'onglet actif se distingue par son fond et son trait, pas seulement par l'attribut.
    const active = canvas.getByRole("tab", { name: "Historique" });
    await expect(getComputedStyle(active).borderBottomColor).not.toBe(
      getComputedStyle(first).borderBottomColor,
    );
  },
};
