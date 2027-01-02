// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateUserPreferences } from "@/api";
import type { Session } from "@/api/auth";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { en } from "@/i18n/english";
import type { UserPreferences } from "@/lib/types/userPreferences";
import { DEFAULT_USER_PREFERENCES } from "@/lib/types/userPreferences";
import { queryKeys } from "@/queries/keys";
import { PreferencesSettingsTab } from "./PreferencesSettingsTab";

vi.mock("@/api", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api")>()),
	updateUserPreferences: vi.fn(),
}));

vi.mock("@/components/ui/common/toaster", () => ({
	errorToast: vi.fn(),
	successToast: vi.fn(),
}));

// The real one imports every settings tab.
vi.mock("@/components/settings/settingsNavConfig", () => ({
	requestSettingsTab: vi.fn(),
}));

const t = en.settings.userPreferences;

let queryClient: QueryClient;
let save: () => void;
let fail: () => void;

const animations = () =>
	screen.getByRole<HTMLInputElement>("checkbox", {
		name: t.controls.animations,
	});

beforeEach(() => {
	vi.resetAllMocks();
	vi.mocked(updateUserPreferences).mockImplementation(
		(change) =>
			new Promise<UserPreferences>((resolve, reject) => {
				save = () => resolve({ ...DEFAULT_USER_PREFERENCES, ...change });
				fail = () => reject(new Error("down"));
			}),
	);
	queryClient = new QueryClient({
		defaultOptions: { queries: { staleTime: Infinity, retry: false } },
	});
	queryClient.setQueryData<Session>(queryKeys.session, {
		signedIn: true,
		userId: "user-ada",
		maskedEmail: "a****@example.com",
		emailConfirmed: true,
		role: "Member",
		aiEnabled: true,
		canUseAi: false,
		canCreateWorkspaces: true,
	});
	queryClient.setQueryData<UserPreferences>(
		queryKeys.userPreferences("user-ada"),
		DEFAULT_USER_PREFERENCES,
	);
	render(
		<QueryClientProvider client={queryClient}>
			<ChakraProvider value={defaultSystem}>
				<PreferencesSettingsTab />
			</ChakraProvider>
		</QueryClientProvider>,
	);
});

afterEach(() => {
	// Vitest runs without globals, so Testing Library does not clean up itself.
	cleanup();
	queryClient.clear();
});

describe("the animations switch", () => {
	it("stays focusable while it saves, and takes no second change", async () => {
		const toggle = animations();
		expect(toggle.checked).toBe(true);

		fireEvent.click(toggle);
		await waitFor(() => expect(toggle.getAttribute("aria-busy")).toBe("true"));
		expect(toggle.checked).toBe(false);
		// Browsers take the focus from a disabled switch. jsdom doesn't.
		expect(toggle.disabled).toBe(false);
		fireEvent.click(toggle);
		save();

		await waitFor(() => expect(toggle.getAttribute("aria-busy")).toBe("false"));
		expect(toggle.checked).toBe(false);
		expect(updateUserPreferences).toHaveBeenCalledExactlyOnceWith({
			animationsEnabled: false,
		});
		expect(successToast).toHaveBeenCalledExactlyOnceWith(t.saved);
	});

	it("goes back when saving fails", async () => {
		const toggle = animations();

		fireEvent.click(toggle);
		await waitFor(() => expect(toggle.getAttribute("aria-busy")).toBe("true"));
		fail();

		await waitFor(() => expect(errorToast).toHaveBeenCalledOnce());
		await waitFor(() => expect(toggle.checked).toBe(true));
		expect(successToast).not.toHaveBeenCalled();
	});
});
