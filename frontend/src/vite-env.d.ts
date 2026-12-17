/// <reference types="vite/client" />

interface ImportMetaEnv {
	/** The API's address. Without it, the app calls the address it was opened on. */
	readonly VITE_API_URL?: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
