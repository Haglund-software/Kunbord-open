import { test as setup } from "@playwright/test"
import { STORAGE_STATE } from "../playwright.config"
import { signInThroughApi } from "./api"

setup("sign in and save the session for the other specs", async ({ page }) => {
  await signInThroughApi(page.request)
  await page.goto("/")
  // Only a signed-in user gets past the guard to the board.
  await page.waitForSelector('[aria-label="Board view"]')

  await page.context().storageState({ path: STORAGE_STATE })
})
