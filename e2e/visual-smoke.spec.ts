import { test, expect, type Page } from "@playwright/test";

const THEMES = ["light", "dark"] as const;

const PAGES = [
  { name: "landing", path: "/" },
  { name: "login", path: "/login" },
  { name: "ui-kit", path: "/dev/ui-kit" },
];

const ACTIONS = ["preview", "edit", "liquidation", "download", "print", "delete"] as const;

async function setTheme(page: Page, theme: (typeof THEMES)[number]) {
  await page.addInitScript((value) => {
    window.localStorage.setItem("theme", value);
  }, theme);
}

async function waitForTheme(page: Page, theme: (typeof THEMES)[number]) {
  await expect
    .poll(async () => (await page.locator("html").getAttribute("class")) ?? "")
    .toMatch(theme === "dark" ? /(^|\s)dark(\s|$)/ : /^(?!.*\bdark\b).*$/);
}

async function revealScrollAnimations(page: Page) {
  await page.evaluate(async () => {
    const step = window.innerHeight * 0.8;
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    window.scrollTo(0, 0);
  });
}

for (const theme of THEMES) {
  for (const target of PAGES) {
    test(`${target.name} @ ${theme}`, async ({ page }, testInfo) => {
      await setTheme(page, theme);
      await page.goto(target.path);
      await page.waitForLoadState("domcontentloaded");
      await waitForTheme(page, theme);
      await revealScrollAnimations(page);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow, "la página no debe desbordar horizontalmente").toBeLessThanOrEqual(2);

      await page.screenshot({
        path: testInfo.outputPath(`${target.name}-${theme}.png`),
        fullPage: true,
        animations: "disabled",
      });
    });
  }
}

for (const theme of THEMES) {
  test(`hover de acciones conserva el color semántico @ ${theme}`, async ({ page }) => {
    await setTheme(page, theme);
    await page.goto("/dev/ui-kit");
    await waitForTheme(page, theme);

    const section = page.getByTestId("order-actions-table");

    // La tabla usa botones compactos (h-9 = 36px); `touch-target` solo aplica en móvil.
    const tableButton = section.locator('[data-action="edit"]');
    const tableBox = await tableButton.boundingBox();
    expect(tableBox).not.toBeNull();
    expect(Math.round(tableBox!.width), "botón de tabla: 36px").toBe(36);
    expect(Math.round(tableBox!.height), "botón de tabla: 36px").toBe(36);

    const mobileButton = page
      .getByTestId("order-actions-mobile")
      .locator('[data-action="edit"]');
    const mobileBox = await mobileButton.boundingBox();
    expect(mobileBox).not.toBeNull();
    expect(Math.round(mobileBox!.width), "botón móvil: 44px").toBe(44);
    expect(Math.round(mobileBox!.height), "botón móvil: 44px").toBe(44);

    for (const action of ACTIONS) {
      const button = section.locator(`[data-action="${action}"]`);
      await expect(button).toBeVisible();

      const before = await button.evaluate((el) => getComputedStyle(el).color);
      const bgBefore = await button.evaluate((el) => getComputedStyle(el).backgroundColor);

      await button.hover();
      await page.waitForTimeout(300);

      const after = await button.evaluate((el) => getComputedStyle(el).color);
      const bgAfter = await button.evaluate((el) => getComputedStyle(el).backgroundColor);

      // Regresión original: el hover pintaba los iconos de teal.
      expect(after, `el icono "${action}" no debe cambiar de color en hover`).toBe(before);
      expect(bgAfter, `el fondo de "${action}" debe reaccionar al hover`).not.toBe(bgBefore);
    }

    // Botón de texto: tampoco debe cambiar el color de la letra.
    const outline = page.getByTestId("outline-danger");
    const outlineBefore = await outline.evaluate((el) => getComputedStyle(el).color);
    await outline.hover();
    await page.waitForTimeout(300);
    const outlineAfter = await outline.evaluate((el) => getComputedStyle(el).color);
    expect(outlineAfter, "las letras de 'Ver Eliminadas' no deben volverse teal").toBe(outlineBefore);
  });
}
