import { platesPerSide, platesText, warmupSets, warmupText } from "./plates";

describe("disques par côté", () => {
  it("charge la barre du disque le plus lourd au plus léger", () => {
    expect(platesPerSide(102.5, "metric")).toEqual({ plates: [25, 15, 1.25], remainder: 0 });
    expect(platesPerSide(225, "imperial")).toEqual({ plates: [45, 45], remainder: 0 });
    expect(platesPerSide(20, "metric")).toEqual({ plates: [], remainder: 0 });
    expect(platesPerSide(15, "metric")).toBeNull();
  });

  it("dit ce qui ne se charge pas", () => {
    expect(platesPerSide(21, "metric")).toEqual({ plates: [], remainder: 1 });
    expect(platesText(82.5, "metric")).toBe("Par côté : 25 + 5 + 1,25 (barre de 20 kg).");
    expect(platesText(20, "metric")).toBe("Barre seule (barre de 20 kg).");
    expect(platesText(10, "metric")).toBe("Charge sous le poids de la barre (barre de 20 kg).");
    expect(platesText(21, "metric")).toBe(
      "Par côté : aucun disque (barre de 20 kg), 1 kg impossibles à charger.",
    );
  });
});

describe("échauffement proposé", () => {
  it("monte par paliers chargeables, sous la charge de travail", () => {
    expect(warmupSets(80, "metric")).toEqual([
      { weight: 20, reps: 10 },
      { weight: 40, reps: 5 },
      { weight: 55, reps: 3 },
      { weight: 67.5, reps: 2 },
    ]);
    expect(warmupText(80, "metric")).toBe(
      "Échauffement proposé avant 80 kg : barre × 10, 40 kg × 5, 55 kg × 3, 67,5 kg × 2.",
    );
    // Charge légère : seuls les paliers au-dessus de la barre restent.
    expect(warmupSets(30, "metric")).toEqual([
      { weight: 20, reps: 10 },
      { weight: 25, reps: 2 },
    ]);
    expect(warmupText(20, "metric")).toBeNull();
    expect(warmupSets(225, "imperial").map((one) => one.weight)).toEqual([45, 115, 160, 190]);
  });
});
