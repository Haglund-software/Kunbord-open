import { atomWithStorage } from "jotai/utils";

export type AppView = "kanban" | "archive";

function coerceAppView(value: unknown): AppView {
	if (value === "archive") return "archive";
	return "kanban";
}

const appViewStorage = {
	getItem: (key: string, initialValue: AppView): AppView => {
		if (typeof window === "undefined") return initialValue;
		const raw = localStorage.getItem(key);
		if (raw == null) return initialValue;
		try {
			return coerceAppView(JSON.parse(raw));
		} catch {
			return coerceAppView(raw);
		}
	},
	setItem: (key: string, value: AppView) => {
		localStorage.setItem(key, JSON.stringify(value));
	},
	removeItem: (key: string) => {
		localStorage.removeItem(key);
	},
	subscribe: (
		key: string,
		callback: (value: AppView) => void,
		initialValue: AppView,
	) => {
		if (typeof window === "undefined") return;
		const onStorage = (event: StorageEvent) => {
			if (event.storageArea !== localStorage || event.key !== key) return;
			if (event.newValue == null) {
				callback(initialValue);
				return;
			}
			try {
				callback(coerceAppView(JSON.parse(event.newValue)));
			} catch {
				callback(initialValue);
			}
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	},
};

// Legacy key name, kept so users keep their last view.
export const APP_VIEW_STORAGE_KEY = "isKanbanTableView";

/** Board or archive. The only source of truth for which one the app shows; change it via selectAppView. */
export const appViewSelectorAtom = atomWithStorage<AppView>(
	APP_VIEW_STORAGE_KEY,
	"kanban",
	appViewStorage,
	{ getOnInit: true },
);

/** Stores the view before the atom is first read, e.g. when a deep link redirects into the app. */
export function storeAppView(view: AppView) {
	if (typeof window === "undefined") return;
	appViewStorage.setItem(APP_VIEW_STORAGE_KEY, view);
}

export type BoardViewMode = "board" | "table";

export const BOARD_VIEW_MODE_KEY = "boardViewMode";

/** Board layout used on the board page. Table is only honoured in workspaces where the user shows the switch. */
export const boardViewModeAtom = atomWithStorage<BoardViewMode>(
	BOARD_VIEW_MODE_KEY,
	"board",
	undefined,
	{ getOnInit: true },
);
