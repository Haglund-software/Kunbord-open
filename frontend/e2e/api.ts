import type { APIRequestContext, BrowserContext } from "@playwright/test"

/** The dev API. Set VITE_API_URL in .env.test if yours runs elsewhere. */
export const API_URL = process.env.VITE_API_URL ?? "http://localhost:5282"

/** The API refuses a write without it (CsrfSetup.HeaderName). */
export const CSRF_HEADERS = { "X-Kunbord-Request": "1" }

/** The username the E2E account gets when this helper creates it. */
const E2E_USERNAME = "E2E user"

/** The E2E account, from E2E_USER_EMAIL and E2E_USER_PASSWORD in .env.test. */
export function e2eUser(): { email: string; password: string } | null {
  const email = process.env.E2E_USER_EMAIL
  const password = process.env.E2E_USER_PASSWORD
  return email && password ? { email, password } : null
}

/**
 * Signs `request` in as the E2E user. Pass the page's or context's request, so the browser shares the session
 * cookie. On an empty dev database it creates the account first, which then becomes the instance's Owner.
 */
export async function signInThroughApi(request: APIRequestContext) {
  const user = e2eUser()
  if (!user) throw new Error("E2E_USER_EMAIL and E2E_USER_PASSWORD must be set")

  const login = () =>
    request.post(new URL("api/auth/login", API_URL).toString(), {
      headers: CSRF_HEADERS,
      data: user,
    })

  let response = await login()
  if (response.status() === 400) {
    const created = await request.post(
      new URL("api/auth/register", API_URL).toString(),
      {
        headers: CSRF_HEADERS,
        data: { ...user, username: E2E_USERNAME, language: "en" },
      },
    )
    if (!created.ok()) {
      throw new Error(
        `Could not sign in or create the E2E user: ${await created.text()}`,
      )
    }
    response = await login()
  }
  if (!response.ok()) {
    throw new Error(`Signing in the E2E user failed: ${await response.text()}`)
  }
}

/** Headers that make a Node `fetch` call as the user signed in to `context`. */
export async function sessionHeaders(context: BrowserContext) {
  const cookies = await context.cookies(API_URL)
  if (cookies.length === 0) throw new Error("No session cookie for the API")
  return {
    ...CSRF_HEADERS,
    Cookie: cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; "),
  }
}
