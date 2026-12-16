import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"

async function openBoard(page: Page) {
  await page.goto("/")
  await expect(
    page.getByRole("button", { name: "Add new item" }).first(),
  ).toBeVisible({ timeout: 30_000 })
  await page
    .getByRole("button", { name: "Decline", exact: true })
    .click()
    .catch(() => undefined)
}

const newItemDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Create new item" })
const destination = (page: Page) =>
  newItemDialog(page).getByRole("combobox", { name: "Add to" })

async function pickDestination(page: Page, name: string) {
  await destination(page).click()
  await page
    .locator("[role=option]")
    .filter({ hasText: new RegExp(`^${name}$`) })
    .click()
}

test.describe("column plus", () => {
  test("opens with that column's board selected", async ({ page }) => {
    await openBoard(page)
    // Columns: To do, In Progress, Completed.
    await page.getByRole("button", { name: "Add new item" }).nth(1).click()
    await expect(destination(page)).toContainText("In Progress")
    await page.keyboard.press("Escape")
    await expect(newItemDialog(page)).toBeHidden()
    await page.getByRole("button", { name: "Add new item" }).nth(2).click()
    await expect(destination(page)).toContainText("Completed")
  })
})

test.describe("mobile dock plus", () => {
  test.use({ viewport: { width: 375, height: 760 } })

  test("defaults to the first board and lets you pick another", async ({
    page,
  }) => {
    await openBoard(page)
    const dock = page.locator("nav").filter({
      has: page.getByRole("button", { name: "Settings", exact: true }),
    })

    // Use a column's plus first: that choice must not stick.
    await page.getByRole("button", { name: "Add new item" }).nth(1).click()
    await expect(destination(page)).toContainText("In Progress")
    await page.keyboard.press("Escape")
    await expect(newItemDialog(page)).toBeHidden()

    await dock.getByRole("button", { name: "Add" }).click()
    await expect(destination(page)).toContainText("To do")

    await pickDestination(page, "In Progress")
    await expect(destination(page)).toContainText("In Progress")

    const itemName = `e2e-dest-${Date.now()}`
    await newItemDialog(page).getByLabel("Name").fill(itemName)
    await newItemDialog(page)
      .getByRole("button", { name: "Create", exact: true })
      .click()
    await expect(newItemDialog(page)).toBeHidden()

    // It landed in "In Progress", not the first board.
    const card = page.locator("li[role='button']").filter({ hasText: itemName })
    await expect(card).toHaveCount(1)
    const columns = page.locator("[data-rfd-droppable-id]")
    const inProgress = columns.filter({ hasText: itemName })
    await expect(inProgress).toHaveCount(1)
    await expect(inProgress).toContainText(itemName)

    // Tidy up: archive the item we created.
    await card.locator('button[aria-label^="Menu button for item"]').click()
    await page
      .getByRole("dialog", { name: "Edit current item" })
      .getByRole("button", { name: "Move to archive" })
      .click()
    await expect(card).toHaveCount(0)
  })

  test("on the archive view it still defaults to the first board and can add to the archive", async ({
    page,
  }) => {
    await openBoard(page)
    const dock = page.locator("nav").filter({
      has: page.getByRole("button", { name: "Settings", exact: true }),
    })

    // The archive endpoint may not exist on a stale dev backend; intercept it.
    let archiveBody: Record<string, unknown> | null = null
    await page.route("**/api/archive/items", async (route) => {
      archiveBody = route.request().postDataJSON() as Record<string, unknown>
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          id: archiveBody.id,
          name: archiveBody.name,
          description: archiveBody.description ?? "",
          priority: archiveBody.priority ?? 0,
          categoryId: null,
          assigneeUserId: null,
          sourceBoardName: null,
          archivedByUserId: null,
          archivedAt: new Date().toISOString(),
        }),
      })
    })

    await dock.getByRole("button", { name: "Archive" }).click()
    await expect(dock.getByRole("button", { name: "Archive" })).toHaveAttribute(
      "aria-current",
      "page",
    )
    await dock.getByRole("button", { name: "Add" }).click()
    await expect(destination(page)).toContainText("To do")

    await pickDestination(page, "Archive")
    await expect(newItemDialog(page)).toContainText(
      "Item will be added to the archive",
    )
    await newItemDialog(page).getByLabel("Name").fill("e2e-archive-dest")
    await newItemDialog(page)
      .getByRole("button", { name: "Create", exact: true })
      .click()

    await expect(page.getByText("Item created in archive")).toBeVisible()
    expect(archiveBody).toMatchObject({ name: "e2e-archive-dest" })
  })
})
