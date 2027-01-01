// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import {
	closeSettingsMenu,
	openSettingsMenu,
	SettingsMenuOverlayViewport,
} from "@/components/settings/SettingsMenuOverlayViewport";
import { en } from "@/i18n/english";
import { queryKeys } from "@/queries";
import { makeWorkspace } from "@/test/fixtures/workspace";

vi.mock("@/lib/auth/session", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user-1" }),
}));
vi.mock("@/components/ui/workspace/WorkspaceCombobox", () => ({
	WorkspaceCombobox: () => null,
}));

const t = en.settings.workspace.manager;
const unsaved = en.settings.unsavedChanges;

// The menu loads its tabs on demand, which can take longer than a test waits.
beforeAll(() => import("@/components/settings/SettingTabs"));

beforeEach(() => {
	Element.prototype.scrollIntoView = vi.fn();
	window.matchMedia = vi.fn((query: string) => ({
		matches: false,
		media: query,
		onchange: null,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
		addListener: vi.fn(),
		removeListener: vi.fn(),
		dispatchEvent: vi.fn(),
	}));
});

afterEach(async () => {
	await act(async () => void closeSettingsMenu());
	cleanup();
	localStorage.clear();
});

async function openGardenPage() {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { staleTime: Number.POSITIVE_INFINITY, retry: false },
		},
	});
	queryClient.setQueryData(queryKeys.userWorkspaces, [
		makeWorkspace({ id: "garden", name: "Garden" }),
	]);
	queryClient.setQueryData(queryKeys.workspaceItemCounts, [
		{ workspaceId: "garden", itemCount: 1 },
	]);
	render(
		<ChakraProvider value={defaultSystem}>
			<QueryClientProvider client={queryClient}>
				<JotaiProvider store={createStore()}>
					<SettingsMenuOverlayViewport />
				</JotaiProvider>
			</QueryClientProvider>
		</ChakraProvider>,
	);
	await act(async () => void openSettingsMenu("workspace"));
	fireEvent.click(
		await screen.findByRole("button", { name: t.editCardLabel("Garden") }),
	);
	return screen.getByLabelText(t.nameLabel) as HTMLInputElement;
}

const closeMenu = () =>
	act(async () => {
		fireEvent.click(screen.getByRole("button", { name: "Close" }));
	});

it("closes at once when everything is saved", async () => {
	await openGardenPage();
	await closeMenu();
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(screen.queryByText(unsaved.title)).toBeNull();
});

it("asks before it closes a page with unsaved changes", async () => {
	const name = await openGardenPage();
	fireEvent.change(name, { target: { value: "Park" } });

	await closeMenu();
	expect(await screen.findByText(unsaved.title)).toBeTruthy();
	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name: unsaved.stayBtn }));
	});
	await waitFor(() => expect(screen.queryByText(unsaved.title)).toBeNull());
	expect(name.isConnected).toBe(true);
	expect(name.value).toBe("Park");

	await closeMenu();
	await act(async () => {
		fireEvent.click(
			await screen.findByRole("button", { name: unsaved.discardBtn }),
		);
	});
	await waitFor(() => expect(name.isConnected).toBe(false));
	expect(screen.queryByText(unsaved.title)).toBeNull();
});
