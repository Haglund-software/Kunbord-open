import { atom } from "jotai";

/**
 * The workspace whose page is open in the workspace settings, or null for all of them. Shared, because the settings
 * menu closes the page, and on phones its own back button makes way for the page's.
 */
export const OpenWorkspacePageAtom = atom<string | null>(null);
