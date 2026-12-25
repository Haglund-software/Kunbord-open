/// <reference types="vite/client" />

interface ImportMetaEnv {
	/** The API's address. Without it, the app calls the address it was opened on. */
	readonly VITE_API_URL?: string;
	/** The release being built. Read it from src/config/version.ts. */
	readonly VITE_APP_VERSION?: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
