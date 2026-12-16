/// <reference types="vite/client" />

interface ImportMetaEnv {
	/** The API's address. Without it, the app calls the address it was opened on. */
	readonly VITE_API_URL?: string;
	/** The address people open Kunbord on, for the image in link previews. Compose sets it to PUBLIC_URL. */
	readonly VITE_SITE_ORIGIN?: string;
	/** Umami's address or tracker script URL (self-hosted or https://cloud.umami.is/script.js). Off without it. */
	readonly VITE_UMAMI_URL?: string;
	/** The website's ID in that Umami server. Also needed for usage statistics. */
	readonly VITE_UMAMI_WEBSITE_ID?: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
