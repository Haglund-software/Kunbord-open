import { expect, test } from "@playwright/test"
import { e2eUser, signInThroughApi } from "./api"

const signedOut = { cookies: [], origins: [] }

test.describe("signed out", () => {
  test.use({ storageState: signedOut })

  test("a gated page sends you to sign-in, and Back skips it", async ({
    page,
  }) => {
    await page.goto("/sign-up")
    await page.goto("/archive")
    await expect(page).toHaveURL(
      /\/sign-in\?redirect_url=%2Farchive$/,
      { timeout: 30_000 },
    )
    await expect(page).toHaveTitle("Sign in – Kunbord")

    await page.goBack()
    await expect(page).toHaveURL(/\/sign-up$/)
  })
})

test.describe("signed in", () => {
  test.skip(!e2eUser(), "E2E_USER_EMAIL and E2E_USER_PASSWORD not set")
  // A session of its own: signing out must not end the shared stored one.
  test.use({ storageState: signedOut })

  test.beforeEach(async ({ page }) => {
    await signInThroughApi(page.request)
  })

  test("the sign-in page sends a signed-in user on to redirect_url", async ({
    page,
  }) => {
    await page.goto("/sign-in?redirect_url=%2F")
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 })
  })
})
