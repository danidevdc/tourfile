import { test, expect } from "@playwright/test";

for (const { width, panelWidth } of [
  { width: 1366 },
  { width: 1366, panelWidth: 585 },
  { width: 681 },
  { width: 390 },
]) {
  for (const theme of ["light", "dark"]) {
    test(`service summary remains readable at ${width}px${panelWidth ? ` with ${panelWidth}px panel` : ""} in ${theme}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
      await page.goto("/dev/ui-kit");
      const preview = page.getByTestId("service-summary-preview");
      await expect(preview).toHaveAttribute("data-ready", "true");
      if (panelWidth) await preview.evaluate((element, size) => { element.style.width = `${size}px`; }, panelWidth);
      if (width === 1366 && !panelWidth) {
        await expect(preview.getByRole("table", { name: "Servicios de la orden" })).toBeVisible();
        await expect(preview.getByRole("article")).toHaveCount(0);
        await preview.screenshot({ path: testInfo.outputPath(`summary-desktop-${theme}.png`) });
        return;
      }
      const rows = preview.getByRole("article");
      await expect(rows).toHaveCount(5);
      await expect(preview.getByText("03/11/26", { exact: true })).toBeVisible();
      await expect(preview.getByText("Martes", { exact: true })).toBeVisible();

      const overflow = await preview.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return [...element.querySelectorAll("input, textarea, button")].filter((control) => {
          if (control.getAttribute("aria-hidden") === "true") return false;
          const box = control.getBoundingClientRect();
          return box.width > 0 && (box.right > rect.right + 2 || box.left < rect.left - 2);
        }).map((control) => control.getAttribute("aria-label") || control.textContent);
      });
      expect(overflow, "every editable control must fit inside the available panel").toEqual([]);

      const colors = await rows.evaluateAll((elements) => elements.map((element) => getComputedStyle(element).backgroundColor));
      expect(colors[0]).not.toBe(colors[1]);
      expect(colors[2]).toBe(colors[3]);
      expect(colors[3]).not.toBe(colors[4]);
      expect(await rows.nth(3).evaluate((element) => getComputedStyle(element).borderTopStyle)).toBe("dashed");

      if (width >= 681) {
        const guide = rows.first().getByRole("combobox", { name: /Guía/ });
        const driver = rows.first().getByRole("combobox", { name: /Chofer/ });
        const guideBox = await guide.boundingBox();
        const driverBox = await driver.boundingBox();
        expect(guideBox).not.toBeNull();
        expect(driverBox).not.toBeNull();
        expect(Math.abs(guideBox!.x - driverBox!.x)).toBeLessThan(2);
      }
      const flightCode = rows.first().getByRole("combobox", { name: /Vuelo/ }).locator("strong");
      await expect(flightCode).toHaveText("AV 105");
      expect(Number(await flightCode.evaluate((element) => getComputedStyle(element).fontWeight))).toBeGreaterThanOrEqual(600);
      await preview.screenshot({ path: testInfo.outputPath(`summary-${width}-${theme}.png`) });
    });
  }
}

test("date editing updates the weekday, selection stays available, and a service can be removed", async ({ page }) => {
  await page.setViewportSize({ width: 681, height: 900 });
  await page.goto("/dev/ui-kit");
  const preview = page.getByTestId("service-summary-preview");
  await expect(preview).toHaveAttribute("data-ready", "true");
  const date = preview.getByRole("region", { name: "Resumen de servicios", exact: true }).getByLabel("Fecha del servicio 1", { exact: true });
  await date.fill("2026-12-24");
  await expect(preview.getByText("24/12/26", { exact: true })).toBeVisible();
  await expect(preview.getByText("Jueves", { exact: true })).toBeVisible();

  const notes = preview.getByRole("textbox", { name: "Observaciones del servicio 1", exact: true });
  const longNotes = "VUELO LLEGA 13:15. Recoger al grupo en la puerta principal y confirmar el traslado con el hotel antes de salir hacia el aeropuerto.";
  await notes.fill(longNotes);
  await expect(notes).toHaveValue(longNotes);
  expect(await notes.evaluate((element) => element.scrollHeight - element.clientHeight), "long observations should grow instead of hiding lines").toBeLessThanOrEqual(2);

  const selection = preview.getByRole("checkbox", { name: "Seleccionar servicio 1", exact: true });
  await selection.click();
  await expect(selection).toBeChecked();
  await preview.getByRole("button", { name: /(?:Quitar|Eliminar) servicio 1$/, exact: false }).click();
  await expect(preview.getByRole("article")).toHaveCount(4);
  await expect(preview.getByText("24/12/26", { exact: true })).toHaveCount(0);
});

test("resizing restores the desktop table and preserves edits and selection between both views", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/dev/ui-kit");
  const preview = page.getByTestId("service-summary-preview");
  await expect(preview).toHaveAttribute("data-ready", "true");
  const table = preview.getByRole("table", { name: "Servicios de la orden" });
  await expect(table).toBeVisible();
  await table.getByRole("textbox", { name: "Observaciones del servicio 1", exact: true }).fill("REVISADO EN TABLA");
  await table.getByRole("checkbox").nth(1).click();

  await page.setViewportSize({ width: 681, height: 900 });
  await expect(table).toBeHidden();
  await expect(preview.getByRole("article")).toHaveCount(5);
  await expect(preview.getByRole("textbox", { name: "Observaciones del servicio 1", exact: true })).toHaveValue("REVISADO EN TABLA");
  await expect(preview.getByRole("checkbox", { name: "Seleccionar servicio 1", exact: true })).toBeChecked();
  await preview.getByRole("region", { name: "Resumen de servicios", exact: true }).getByLabel("Fecha del servicio 1", { exact: true }).fill("2026-12-24");

  await page.setViewportSize({ width: 1366, height: 900 });
  await expect(table).toBeVisible();
  await expect(preview.getByRole("article")).toHaveCount(0);
  await expect(table.getByLabel("Fecha del servicio 1", { exact: true })).toHaveValue("2026-12-24");
  await expect(table.getByRole("textbox", { name: "Observaciones del servicio 1", exact: true })).toHaveValue("REVISADO EN TABLA");
  await expect(table.getByRole("checkbox").nth(1)).toBeChecked();
});
