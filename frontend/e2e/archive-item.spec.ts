import { expect, test } from "@playwright/test"

test("move the first item to the archive (if one exists)", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByLabel("Board view")).toBeVisible({ timeout: 30_000 })
  await expect(
    page.getByRole("button", { name: "Add new item" }).first(),
  ).toBeVisible({ timeout: 30_000 })

  const itemMenuButtons = page.locator(
    'button[aria-label^="Menu button for item"]',
  )
  // Give the first board load a moment before deciding there are no items.
  await itemMenuButtons
    .first()
    .waitFor({ timeout: 5_000 })
    .catch(() => undefined)
  test.skip(
    (await itemMenuButtons.count()) === 0,
    "No items on the board to archive",
  )
  const countBefore = await itemMenuButtons.count()

  await itemMenuButtons.first().click()
  const dialog = page.getByRole("dialog", { name: "Edit current item" })
  const itemName = await dialog
    .getByPlaceholder("e.g. Write release notes")
    .inputValue()
  await dialog.getByRole("button", { name: "Move to archive" }).click()

  await expect(page.getByText("Item archived")).toBeVisible()
  await expect(dialog).toBeHidden()
  await expect(itemMenuButtons).toHaveCount(countBefore - 1)

  // The archived item shows up on the Archive page.
  await page.getByRole("button", { name: "Archive", exact: true }).click()
  await expect(page.getByText(itemName).first()).toBeVisible()
})
