import { expect, test } from "@playwright/test"

test("rename the existing workspace in global settings", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByLabel("Board view")).toBeVisible({ timeout: 30_000 })

  await page.getByRole("button", { name: "Account menu" }).click()
  await page.getByRole("menuitem", { name: "Settings", exact: true }).click()
  const settings = page.getByRole("dialog", { name: "Settings" })
  await settings.getByRole("tab", { name: "Workspaces" }).click()

  // The first workspace's page. Its heading shows the saved name.
  await settings.getByRole("button", { name: /^Edit / }).first().click()
  const nameField = settings.getByLabel("Name", { exact: true })
  const originalName = await nameField.inputValue()
  const heading = settings.getByRole("heading", { level: 2 }).last()

  const renameWorkspace = async (newName: string) => {
    await nameField.fill(newName)
    await settings.getByRole("button", { name: "Save name" }).click()
    // The restore runs while the first rename's toast can still be up; the
    // heading checks below tell the two renames apart.
    await expect(page.getByText("Name saved.").first()).toBeVisible()
  }

  const tempName = `e2e-workspace-${Date.now()}`

  try {
    await renameWorkspace(tempName)
    await expect(heading).toHaveText(tempName)
  } finally {
    // Always restore the original name so the account is left unchanged.
    await renameWorkspace(originalName)
  }
  await expect(heading).toHaveText(originalName)
})
