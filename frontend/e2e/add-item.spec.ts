import { expect, test } from "@playwright/test"

test("pick a template (if needed) and add one item", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByLabel("Board view")).toBeVisible({ timeout: 30_000 })

  // A fresh workspace shows the template picker; an existing one shows the board.
  const useTemplate = page
    .getByRole("button", { name: "Use this template" })
    .first()
  const addItem = page.getByRole("button", { name: "Add new item" }).first()
  await expect(useTemplate.or(addItem)).toBeVisible({ timeout: 30_000 })

  if (await useTemplate.isVisible()) {
    await useTemplate.click()
    await expect(addItem).toBeVisible({ timeout: 30_000 })
  }

  await addItem.click()

  const itemName = `e2e-${Date.now()}`
  const dialog = page.getByRole("dialog", { name: "Create new item" })
  await dialog.getByPlaceholder("e.g. Write release notes").fill(itemName)
  await dialog.getByRole("button", { name: "Create", exact: true }).click()

  await expect(dialog).toBeHidden()
  // The name also appears in the success toast, so target the item card.
  await expect(
    page.getByRole("button", { name: /Menu button for item/ }).filter({
      hasText: itemName,
    }),
  ).toBeVisible()
})
