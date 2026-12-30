import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { API_URL, CSRF_HEADERS } from "./api"

/** The values of CardDensity in src/lib/types/workspaceSettings.ts. */
const DENSITIES = { compact: 0, default: 1, comfortable: 2 }

interface Board {
  id: string
  items: Array<{ id: string; name: string }>
}

/** Calls the API as the signed-in user; the page's request has its cookie. */
async function call(page: Page, method: string, route: string, data?: unknown) {
  const response = await page.request.fetch(
    new URL(route, API_URL).toString(),
    { method, headers: CSRF_HEADERS, data },
  )
  if (!response.ok()) {
    throw new Error(`${method} ${route} failed: ${await response.text()}`)
  }
  return response
}

async function getBoards(page: Page, workspaceId: string) {
  const response = await call(page, "GET", `api/board?workspaceId=${workspaceId}`)
  return (await response.json()) as Array<Board>
}

/** Shows the boards at this card density, without changing the workspace's. */
async function showDensity(page: Page, cardDensity: number) {
  await page.route(/\/api\/workspacesettings\?/i, async (route) => {
    const response = await route.fetch()
    const settings = await response.json()
    settings.preferences = { ...settings.preferences, cardDensity }
    await route.fulfill({ response, json: settings })
  })
}

/** Opens the board and returns the workspace id its board request names. */
async function openBoard(page: Page) {
  const boardsRequest = page.waitForRequest(
    (request) =>
      request.method() === "GET" &&
      new URL(request.url()).pathname.endsWith("/api/board"),
  )
  await page.goto("/")
  const url = new URL((await boardsRequest).url())
  const workspaceId = url.searchParams.get("workspaceId")
  if (!workspaceId) throw new Error("The board request named no workspace")
  return workspaceId
}

// In a real browser, because the drag library decides from the size and margins
// of the boards and cards, which jsdom doesn't lay out. The card density sets
// those, so every density is its own case.
test.describe("a card lifted with the keyboard moves to the next board", () => {
  let workspaceId: string | undefined
  let itemIds: Array<string> = []

  test.beforeEach(() => {
    workspaceId = undefined
    itemIds = []
  })

  test.afterEach(async ({ page }) => {
    if (!workspaceId || itemIds.length === 0) return
    const items = { workspaceId, itemIds }
    await call(page, "POST", "api/archive/bulk", items)
    await call(page, "DELETE", "api/archive/bulk", items)
  })

  for (const [density, value] of Object.entries(DENSITIES)) {
    test(`with ${density} cards`, async ({ page }) => {
      await showDensity(page, value)
      const workspace = await openBoard(page)
      workspaceId = workspace
      const [first, second] = await getBoards(page, workspace)
      if (!first || !second) throw new Error("The workspace needs two boards")

      // One on each board: a board with cards takes another path in the library
      // than an empty one. New cards land on top, so both are on screen.
      const name = `e2e-keys-${density}-${Date.now()}`
      for (const board of [first, second]) {
        const id = crypto.randomUUID()
        await call(page, "POST", "api/item", {
          id,
          workspaceId: workspace,
          boardId: board.id,
          name: board === first ? name : `${name}-2`,
        })
        itemIds.push(id)
      }
      await page.reload()

      const [movedId] = itemIds
      const card = page.locator(`[data-rfd-draggable-id="${movedId}"]`)
      const list = (board: Board) =>
        page.locator(`[data-rfd-droppable-id="${board.id}"]`)
      const moveWith = async (key: string, to: Board) => {
        await card.focus()
        await page.keyboard.press("Space")
        await expect(page.locator("[data-item-drag]")).toBeVisible()
        await page.keyboard.press(key)
        await page.keyboard.press("Space")
        await expect(list(to).locator(card)).toBeVisible()
        await expect
          .poll(async () => {
            const boards = await getBoards(page, workspace)
            return boards.find((b) => b.items.some((i) => i.id === movedId))?.id
          })
          .toBe(to.id)
      }

      await expect(list(first).locator(card)).toBeVisible()
      await moveWith("ArrowRight", second)
      await moveWith("ArrowLeft", first)
    })
  }
})
