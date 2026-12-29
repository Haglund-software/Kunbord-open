import { expect, test } from "@playwright/test"
import type { Page, Request } from "@playwright/test"
import { API_URL, sessionHeaders } from "./api"

/**
 * Every item these tests add starts with one of these, so cleanup also finds
 * leftovers of earlier runs.
 */
const TEST_ITEM_PREFIXES = ["e2e-count-", "e2e-batch-"]

function isApiCall(request: Request, method: string, path: string) {
  return (
    request.method() === method &&
    new URL(request.url()).pathname.endsWith(path)
  )
}

/** Opens the board and returns the workspace id its board request names. */
async function openBoard(page: Page) {
  const boardsRequest = page.waitForRequest((request) =>
    isApiCall(request, "GET", "/api/board/names"),
  )
  await page.goto("/")
  await expect(
    page.getByRole("button", { name: "Add new item" }).first(),
  ).toBeVisible({ timeout: 30_000 })
  await page
    .getByRole("button", { name: "Decline", exact: true })
    .click()
    .catch(() => undefined)
  const workspaceId = new URL((await boardsRequest).url()).searchParams.get(
    "workspaceId",
  )
  if (!workspaceId) throw new Error("The board request named no workspace")
  return workspaceId
}

/** Counts GET api/board/details (per-board item counts) from now on. */
function trackBoardDetails(page: Page) {
  let count = 0
  page.on("request", (request) => {
    if (isApiCall(request, "GET", "/api/board/details")) count++
  })
  return {
    get count() {
      return count
    },
  }
}

/**
 * Opens Settings › Workspaces and returns the selected workspace's item count
 * from the board details it fetches. Nothing on the board shows these counts,
 * so a change there only marks them stale, and they are fetched again where
 * they are shown. Hangs if opening Settings fetches nothing, which means the
 * cached counts were still treated as fresh.
 */
async function openSettingsItemCount(page: Page) {
  const details = page.waitForResponse((response) =>
    isApiCall(response.request(), "GET", "/api/board/details"),
  )
  await page.getByRole("button", { name: "Account menu" }).click()
  await page.getByRole("menuitem", { name: "Settings", exact: true }).click()
  const settings = page.getByRole("dialog", { name: "Settings" })
  await settings.getByRole("tab", { name: "Workspaces" }).click()
  const boards = (await (await details).json()) as Array<{ itemCount: number }>
  await page.keyboard.press("Escape")
  await expect(settings).toBeHidden()
  return boards.reduce((total, board) => total + board.itemCount, 0)
}

/** Adds an item to the first board and waits until the server has it. */
async function addItem(page: Page, name: string) {
  await page.getByRole("button", { name: "Add new item" }).first().click()
  const dialog = page.getByRole("dialog", { name: "Create new item" })
  await dialog.getByLabel("Name").fill(name)
  const created = page.waitForResponse((response) =>
    isApiCall(response.request(), "POST", "/api/item"),
  )
  await dialog.getByRole("button", { name: "Create", exact: true }).click()
  expect((await created).ok()).toBe(true)
  await expect(dialog).toBeHidden()
  await expect(
    page.locator("li[role='button']").filter({ hasText: name }),
  ).toHaveCount(1)
}

/**
 * Takes every test item off the workspace: archives the ones still on a board,
 * then deletes them from the archive. Uses the API, so it works whatever state
 * a failed test left the page in.
 */
async function removeTestItems(page: Page, workspaceId: string) {
  const headers = await sessionHeaders(page.context())
  const call = async (method: string, route: string, body?: unknown) => {
    const response = await fetch(new URL(route, API_URL), {
      method,
      headers: { ...headers, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!response.ok) {
      throw new Error(`${method} ${route} failed: ${response.status}`)
    }
    return response
  }
  const isTestItem = (item: { name: string }) =>
    TEST_ITEM_PREFIXES.some((prefix) => item.name.startsWith(prefix))
  const query = `workspaceId=${encodeURIComponent(workspaceId)}`

  const boards = (await (
    await call("GET", `api/board/names?${query}`)
  ).json()) as Array<{ id: string }>
  const items = await Promise.all(
    boards.map(async ({ id }) => {
      const response = await call("GET", `api/board/${id}/items?${query}`)
      return (await response.json()) as Array<{ id: string; name: string }>
    }),
  )
  const onBoards = items.flat().filter(isTestItem)
  if (onBoards.length > 0) {
    await call("POST", "api/archive/bulk", {
      workspaceId,
      itemIds: onBoards.map((item) => item.id),
    })
  }

  const archived = (await (
    await call("GET", `api/archive?${query}`)
  ).json()) as Array<{ id: string; name: string }>
  const inArchive = archived.filter(isTestItem)
  if (inArchive.length > 0) {
    await call("DELETE", "api/archive/bulk", {
      workspaceId,
      itemIds: inArchive.map((item) => item.id),
    })
  }
}

test.describe("board item counts refresh after the user's own changes", () => {
  let workspaceId: string | undefined

  test.beforeEach(() => {
    workspaceId = undefined
  })

  // A hook rather than try/finally: it also runs after a timeout, which
  // abandons the test body.
  test.afterEach(async ({ page }) => {
    if (workspaceId) await removeTestItems(page, workspaceId)
  })

  test("adding and archiving an item updates the workspace item count", async ({
    page,
  }) => {
    workspaceId = await openBoard(page)
    const before = await openSettingsItemCount(page)

    const name = `e2e-count-${Date.now()}`
    await addItem(page, name)
    expect(await openSettingsItemCount(page)).toBe(before + 1)

    const card = page.locator("li[role='button']").filter({ hasText: name })
    await card.locator('button[aria-label^="Menu button for item"]').click()
    await page
      .getByRole("dialog", { name: "Edit current item" })
      .getByRole("button", { name: "Move to archive" })
      .click()
    // Shown once the server has archived it.
    await expect(page.getByText("Item archived")).toBeVisible()
    await expect(card).toHaveCount(0)
    expect(await openSettingsItemCount(page)).toBe(before)
  })

  test("batch archive costs one board details fetch", async ({ page }) => {
    workspaceId = await openBoard(page)
    const before = await openSettingsItemCount(page)
    const stamp = Date.now()
    const names = [`e2e-batch-a-${stamp}`, `e2e-batch-b-${stamp}`]
    for (const name of names) await addItem(page, name)

    await page
      .getByRole("button", { name: "Select multiple items" })
      .first()
      .click()
    for (const name of names) {
      // In multiselect mode cards are plain list items with a checkbox.
      const card = page.getByRole("listitem").filter({ hasText: name })
      await card.click()
      await expect(card.getByRole("checkbox")).toBeChecked()
    }
    await page
      .getByRole("toolbar", { name: "Multiselect actions" })
      .getByRole("button", { name: "Archive", exact: true })
      .click()

    const details = trackBoardDetails(page)
    await page.getByRole("button", { name: "Archive 2 items" }).click()
    await expect(page.getByText("2 items archived")).toBeVisible()
    for (const name of names) {
      await expect(page.locator("li").filter({ hasText: name })).toHaveCount(0)
    }
    await page
      .getByRole("toolbar", { name: "Multiselect actions" })
      .getByRole("button", { name: "Done" })
      .click()
    // None while the board is shown, then one when Settings shows the counts.
    expect(await openSettingsItemCount(page)).toBe(before)
    expect(details.count).toBe(1)
  })
})

test("reduced motion: the board/archive switch does not animate", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await openBoard(page)
  await page.evaluate(() => {
    const w = window as unknown as { __vtAnims: Array<string> }
    w.__vtAnims = []
    const start = performance.now()
    const tick = () => {
      for (const animation of document.getAnimations()) {
        const pseudo = (animation.effect as KeyframeEffect | null)
          ?.pseudoElement
        if (pseudo?.startsWith("::view-transition")) w.__vtAnims.push(pseudo)
      }
      if (performance.now() - start < 1000) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await page
    .getByLabel("Board view")
    .getByRole("button", { name: "Archive" })
    .click()
  await page.waitForTimeout(1100)
  const animated = await page.evaluate(
    () => (window as unknown as { __vtAnims: Array<string> }).__vtAnims,
  )
  expect([...new Set(animated)]).toEqual([])
})
