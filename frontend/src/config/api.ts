/**
 * Base URL of the Kunbord API, from `VITE_API_URL`. Unset means the address the page was opened on, for when a
 * proxy serves the app and the API together (Docker Compose). Only use it in the browser: the server can't resolve `/`.
 */
export const API_URL = import.meta.env.VITE_API_URL || "/";
