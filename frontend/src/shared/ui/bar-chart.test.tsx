import { render, screen, within } from "@testing-library/react";

import { BarChart } from "./bar-chart";

const BARS = [
  { key: "a", label: "3 nov.", value: 80, valueText: "80 kg" },
  { key: "b", label: "10 nov.", value: 85, valueText: "85 kg" },
  { key: "c", label: "17 nov.", value: 82.5, valueText: "82,5 kg" },
];

describe("BarChart", () => {
  it("décrit le graphique et en donne les valeurs dans un tableau, le plus récent d'abord", () => {
    render(
      <BarChart
        title="Charge max par séance"
        bars={BARS}
        summary="82,5 kg la dernière fois"
        columnLabel="Séance du"
        valueLabel="Charge max"
      />,
    );

    expect(
      screen.getByRole("img", { name: "Charge max par séance, détaillé dans le tableau qui suit" }),
    ).toHaveAccessibleDescription("Détail, le plus récent d’abord");
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "17 nov.82,5 kg",
      "10 nov.85 kg",
      "3 nov.80 kg",
    ]);
    expect(screen.getByText("82,5 kg la dernière fois")).toBeVisible();
  });

  it("reste lisible sans valeur", () => {
    render(
      <BarChart
        title="Volume"
        bars={[]}
        summary="Rien encore"
        columnLabel="Séance du"
        valueLabel="Volume"
      />,
    );

    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(1);
  });

  it("peut omettre les lignes à zéro du tableau, pas les barres", () => {
    render(
      <BarChart
        title="Durée par semaine"
        bars={[...BARS, { key: "d", label: "24 nov.", value: 0, valueText: "0 min" }]}
        summary="Cette semaine : 0 min"
        columnLabel="Semaine du"
        valueLabel="Durée"
        skipEmptyRows
      />,
    );

    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(4);
    expect(document.querySelectorAll("rect")).toHaveLength(4);
  });
});
