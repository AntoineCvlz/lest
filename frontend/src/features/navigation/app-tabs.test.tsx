import { render, screen, within } from "@testing-library/react";

import { AppTabs } from "./app-tabs";

const pathname = vi.fn(() => "/seance");
vi.mock("next/navigation", () => ({ usePathname: () => pathname() }));

describe("AppTabs", () => {
  it("signale la section courante sur une sous-page", () => {
    pathname.mockReturnValue("/seance/programmes");
    render(<AppTabs />);

    const nav = screen.getByRole("navigation", { name: "Navigation principale" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Bilan",
      "Séance",
      "Repas",
      "Corps",
      "Profil",
    ]);
    // Sous-page : l'onglet signale la section courante, pas la page affichée.
    expect(within(nav).getByRole("link", { name: "Séance" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(within(nav).getByRole("link", { name: "Bilan" })).not.toHaveAttribute("aria-current");
  });

  it("rattache le catalogue d'exercices à l'onglet Séance", () => {
    pathname.mockReturnValue("/exercices/abc");
    render(<AppTabs />);

    expect(screen.getByRole("link", { name: "Séance" })).toHaveAttribute("aria-current", "true");
  });

  it("signale le Bilan sur l'accueil seulement", () => {
    pathname.mockReturnValue("/");
    render(<AppTabs />);

    expect(screen.getByRole("link", { name: "Bilan" })).toHaveAttribute("aria-current", "page");
  });

  it("ne confond pas un préfixe de nom avec une sous-page", () => {
    pathname.mockReturnValue("/seances-passees");
    render(<AppTabs />);

    expect(screen.getByRole("link", { name: "Séance" })).not.toHaveAttribute("aria-current");
  });

  it("signale la page de l'onglet elle-même", () => {
    pathname.mockReturnValue("/seance");
    render(<AppTabs />);

    expect(screen.getByRole("link", { name: "Séance" })).toHaveAttribute("aria-current", "page");
  });

  it("publie la hauteur réelle de la barre pour le défilement au clavier", () => {
    const observers: (() => void)[] = [];
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          observers.push(callback);
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
    const height = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    height.mockReturnValue({ height: 64 } as DOMRect);
    const root = document.documentElement;

    const { unmount } = render(<AppTabs />);
    expect(root.style.getPropertyValue("--tabs-height")).toBe("64px");

    // Texte agrandi : les onglets passent sur deux rangées.
    height.mockReturnValue({ height: 128 } as DOMRect);
    observers.forEach((resize) => {
      resize();
    });
    expect(root.style.getPropertyValue("--tabs-height")).toBe("128px");

    unmount();
    expect(disconnect).toHaveBeenCalled();
    expect(root.style.getPropertyValue("--tabs-height")).toBe("");
    height.mockRestore();
    vi.unstubAllGlobals();
  });
});
