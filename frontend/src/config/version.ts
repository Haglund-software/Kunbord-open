/**
 * The release this app is, such as "0.0.3", or "dev" outside a release. Inlined when the image is built (Dockerfile),
 * so a tab that stays open through an update keeps the version it was loaded with.
 */
export const APP_VERSION = import.meta.env.VITE_APP_VERSION || "dev";
