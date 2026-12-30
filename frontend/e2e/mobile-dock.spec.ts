import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"

test.use({
  viewport: { width: 375, height: 760 },
  // Phones draw text with grayscale antialiasing. Desktop Chromium's LCD text makes
  // the live dock and its view-transition snapshot differ by a few pixels, which
  // the frame-by-frame dock comparison would count as movement.
  launchOptions: { args: ["--disable-lcd-text"] },
})

type BarSample = {
  t: number
  topBarTop: number | null
  paneTop: number | null
  dock: string | null
  active: string | null
  selectDisabled: boolean | null
  scrollY: number
}

type RecorderWindow = {
  __bars: Array<BarSample>
  __clickAt: number
  __findPane: () => Element | null
}

/** Samples the top bar, the pane and the dock on every animation frame from page load. */
async function recordBars(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as RecorderWindow
    w.__bars = []
    w.__clickAt = Infinity
    document.addEventListener(
      "click",
      () => {
        w.__clickAt = performance.now()
      },
      true,
    )
    const findDock = () =>
      [...document.querySelectorAll("nav")].find(
        (n) => n.style.viewTransitionName === "mobile-dock",
      )
    // The board or archive pane: first child of the shell's growing content area.
    w.__findPane = () => {
      const shell = findDock()?.parentElement
      const content = shell
        ? [...shell.children].find((c) => getComputedStyle(c).flexGrow === "1")
        : undefined
      return content?.firstElementChild ?? null
    }
    const tick = () => {
      const topBar = [...document.querySelectorAll("nav")].find(
        (n) =>
          n.getBoundingClientRect().height > 0 &&
          n.querySelector('[aria-label="Open site menu"]'),
      )
      const dock = findDock()
      const pane = w.__findPane()
      const dockRect = dock?.getBoundingClientRect()
      const select = dock
        ? [...dock.querySelectorAll("button")].find(
            (b) => b.textContent === "Select",
          )
        : undefined
      w.__bars.push({
        t: performance.now(),
        topBarTop: topBar
          ? Math.round(topBar.getBoundingClientRect().top)
          : null,
        paneTop: pane ? Math.round(pane.getBoundingClientRect().top) : null,
        dock: dockRect
          ? `${Math.round(dockRect.top)}+${Math.round(dockRect.height)}`
          : null,
        active:
          dock?.querySelector('[aria-current="page"]')?.textContent ?? null,
        selectDisabled: select ? select.disabled : null,
        scrollY: Math.round(window.scrollY),
      })
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

/** Every frame recorded since the page loaded. */
async function allFrames(page: Page): Promise<Array<BarSample>> {
  return page.evaluate(() => (window as unknown as RecorderWindow).__bars)
}

/** Frames recorded after the most recent click. */
async function framesSinceClick(page: Page): Promise<Array<BarSample>> {
  return page.evaluate(() => {
    const w = window as unknown as RecorderWindow
    return w.__bars.filter((s) => s.t > w.__clickAt)
  })
}

async function openApp(page: Page, path = "/") {
  await page.goto(path)
  const dockSettings = page.getByRole("button", {
    name: "Settings",
    exact: true,
  })
  await expect(dockSettings).toBeVisible({ timeout: 30_000 })
  await page
    .getByRole("button", { name: "Decline", exact: true })
    .click()
    .catch(() => undefined)
  return page.locator("nav").filter({ has: dockSettings })
}

test("mobile layout: dock buttons, top bar and site menu", async ({ page }) => {
  await page.goto("/")
  // Dev-only devtools badge sits over the top-left hamburger.
  await page.addStyleTag({
    content: '[aria-label="Open TanStack Devtools"]{display:none!important}',
  })
  const dockSettings = page.getByRole("button", {
    name: "Settings",
    exact: true,
  })
  await expect(dockSettings).toBeVisible({ timeout: 30_000 })
  await page
    .getByRole("button", { name: "Decline", exact: true })
    .click()
    .catch(() => undefined)

  const dock = page.locator("nav").filter({ has: dockSettings })
  const boardTab = dock.getByRole("button", { name: "Board" })
  const archiveTab = dock.getByRole("button", { name: "Archive" })
  await expect(boardTab).toHaveAttribute("aria-current", "page")
  await expect(dock.getByRole("button", { name: "Add" })).toBeVisible()
  await expect(dock.getByRole("button", { name: "Select" })).toBeVisible()
  await page.screenshot({ path: "test-results/mobile-board.png" })

  // Board / Archive are static dock tabs.
  await archiveTab.click()
  await expect(archiveTab).toHaveAttribute("aria-current", "page")
  await expect(boardTab).not.toHaveAttribute("aria-current", "page")
  await page.screenshot({ path: "test-results/mobile-archive.png" })
  await boardTab.click()
  await expect(
    page.getByRole("button", { name: "Add new item" }).first(),
  ).toBeVisible({ timeout: 15_000 })

  // The site menu lives in the top bar and leads with Home.
  await page.getByRole("button", { name: "Open site menu" }).click()
  await expect(page.getByRole("menuitem", { name: "Home" })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "Pricing" })).toBeVisible()
  await page.keyboard.press("Escape")

  // The top bar is not sticky: it scrolls out of view with the page.
  const topBar = page.locator("nav").filter({
    has: page.getByRole("button", { name: "Open site menu" }),
  })
  await expect(topBar).toBeInViewport()
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  const scrollable = await page.evaluate(
    () => document.documentElement.scrollHeight > window.innerHeight,
  )
  if (scrollable) await expect(topBar).not.toBeInViewport()
})

test("mobile dock stays put while switching between archive and board", async ({
  page,
}) => {
  await page.goto("/")
  const dockSettings = page.getByRole("button", {
    name: "Settings",
    exact: true,
  })
  await expect(dockSettings).toBeVisible({ timeout: 30_000 })
  await page
    .getByRole("button", { name: "Decline", exact: true })
    .click()
    .catch(() => undefined)
  const dock = page.locator("nav").filter({ has: dockSettings })
  const box = await dock.boundingBox()
  expect(box).not.toBeNull()
  // Inner area only: the dock's rounded top corners legitimately show the page behind.
  const clip = {
    x: 24,
    y: box!.y + 12,
    width: 327,
    height: box!.height - 24,
  }

  await dock.getByRole("button", { name: "Archive" }).click()
  await expect(dock.getByRole("button", { name: "Archive" })).toHaveAttribute(
    "aria-current",
    "page",
  )
  await page.waitForTimeout(600)

  // The sliding pane used to paint over the dock for the length of the transition.
  const switching = dock.getByRole("button", { name: "Board" }).click()
  const frames: Array<string> = []
  for (let i = 0; i < 12; i++) {
    frames.push((await page.screenshot({ clip })).toString("base64"))
  }
  await switching
  const settled = (await page.screenshot({ clip })).toString("base64")

  // Only the active tab may change, so no frame can show page content in the dock.
  // Frames must come from at most the old state, the new state and one in-between.
  const distinct = new Set([...frames, settled])
  expect(distinct.size).toBeLessThanOrEqual(3)
})

test("the bars and the page do not shift while the app loads", async ({
  page,
}) => {
  await recordBars(page)
  await openApp(page)
  await page.waitForTimeout(1000)

  // From the first frame the shell paints, the top bar is there and the pane
  // sits under it at one fixed offset (a late top bar pushes it down).
  const painted = (await allFrames(page)).filter((s) => s.paneTop !== null)
  expect(painted.length).toBeGreaterThan(0)
  expect(painted.every((s) => s.topBarTop === 0)).toBe(true)
  expect(new Set(painted.map((s) => s.paneTop)).size).toBe(1)
  expect(new Set(painted.map((s) => s.dock)).size).toBe(1)
})

test("switching views from a scrolled board keeps both bars in place", async ({
  page,
}) => {
  await recordBars(page)
  const dock = await openApp(page)
  await page.waitForTimeout(500)

  // Make the board taller than the screen, then scroll the top bar out of view.
  await page.evaluate(() => {
    const spacer = document.createElement("div")
    spacer.style.cssText = "height: 2000px; flex: none"
    ;(window as unknown as RecorderWindow).__findPane()?.append(spacer)
    window.scrollTo(0, document.documentElement.scrollHeight)
  })
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0)
  const dockBefore = await dock.boundingBox()

  await dock.getByRole("button", { name: "Archive" }).click()
  await expect(dock.getByRole("button", { name: "Archive" })).toHaveAttribute(
    "aria-current",
    "page",
  )
  await page.waitForTimeout(600)

  const frames = await framesSinceClick(page)
  expect(frames.length).toBeGreaterThan(0)
  // The archive starts at the top, like a route change: top bar shown in every frame.
  expect(new Set(frames.map((s) => s.scrollY))).toEqual(new Set([0]))
  expect(new Set(frames.map((s) => s.topBarTop))).toEqual(new Set([0]))
  expect(new Set(frames.map((s) => s.dock))).toEqual(
    new Set([`${Math.round(dockBefore!.y)}+${Math.round(dockBefore!.height)}`]),
  )
  await expect(
    page.getByRole("heading", { name: "Archive", exact: true }),
  ).toBeInViewport()
})

test("the dock's Select button holds its state while switching to the board", async ({
  page,
}) => {
  await recordBars(page)
  const dock = await openApp(page)
  await dock.getByRole("button", { name: "Archive" }).click()
  await page.waitForTimeout(600)
  const before = await dock.getByRole("button", { name: "Select" }).isDisabled()

  await dock.getByRole("button", { name: "Board" }).click()
  await expect(dock.getByRole("button", { name: "Board" })).toHaveAttribute(
    "aria-current",
    "page",
  )
  await page.waitForTimeout(1000)

  const states = new Set(
    (await framesSinceClick(page)).map((s) => s.selectDisabled),
  )
  expect([...states]).toEqual([before])
})

test("a deep link to /archive opens the archive view on the board page", async ({
  page,
}) => {
  await recordBars(page)
  const dock = await openApp(page, "/archive")

  await expect(page).toHaveURL(/\/$/)
  await expect(dock.getByRole("button", { name: "Archive" })).toHaveAttribute(
    "aria-current",
    "page",
  )
  const frames = await allFrames(page)
  expect(frames.some((s) => s.active === "Board")).toBe(false)
})

test("select mode swaps the dock for bulk actions and locks the boards", async ({
  page,
}) => {
  await page.goto("/")
  const dockSettings = page.getByRole("button", {
    name: "Settings",
    exact: true,
  })
  await expect(dockSettings).toBeVisible({ timeout: 30_000 })
  await page
    .getByRole("button", { name: "Decline", exact: true })
    .click()
    .catch(() => undefined)
  const dock = page.locator("nav").filter({ has: dockSettings })

  await dock.getByRole("button", { name: "Select" }).click()
  const toolbar = page.getByRole("toolbar", { name: "Multiselect actions" })
  await expect(toolbar).toBeVisible()
  await expect(toolbar.getByRole("combobox", { name: "Category" })).toBeDisabled()
  await expect(toolbar.getByRole("combobox", { name: "Priority" })).toBeDisabled()
  // Columns offer select all instead of adding items while selecting.
  await expect(page.getByRole("button", { name: "Add new item" })).toHaveCount(
    0,
  )
  await page.screenshot({ path: "test-results/mobile-multiselect.png" })

  await toolbar.getByRole("button", { name: "Done" }).click()
  await expect(toolbar).toBeHidden()
  await expect(dock.getByRole("button", { name: "Select" })).toBeVisible()

  // The mode lasts for the page load only: a reload starts with it off.
  await dock.getByRole("button", { name: "Select" }).click()
  await expect(toolbar).toBeVisible()
  await page.reload()
  await expect(dockSettings).toBeVisible({ timeout: 30_000 })
  await expect(toolbar).toBeHidden()
  await expect(dock.getByRole("button", { name: "Select" })).toBeVisible()
})
