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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthConfig, Session } from "@/api/auth";
import {
	changeEmail,
	getSession,
	resendOwnConfirmation,
	revealEmail,
} from "@/api/auth";
import { en } from "@/i18n/english";
import { queryKeys } from "@/queries/keys";
import { authConfigAtom } from "@/utils/jotai/AuthConfig";
import { AccountSettingsTab } from "./AccountSettingsTab";

vi.mock("@/api/auth", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/auth")>()),
	changeEmail: vi.fn(),
	getSession: vi.fn(),
	resendOwnConfirmation: vi.fn(),
	revealEmail: vi.fn(),
}));

// Needs the router.
vi.mock("@/lib/auth/session", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/auth/session")>()),
	useSignOut: () => vi.fn(),
}));

// The real one imports every settings tab.
vi.mock("@/components/settings/SettingsMenuOverlayViewport", () => ({
	closeSettingsMenu: vi.fn(),
}));

vi.mock("./DeleteAccountSection", () => ({
	DeleteAccountSection: () => null,
}));

const t = en.settings.account.email;

const ADA: Session = {
	signedIn: true,
	userId: "user-ada",
	maskedEmail: "a****@example.com",
	emailConfirmed: false,
	role: "Member",
	aiEnabled: true,
	canUseAi: false,
	canCreateWorkspaces: true,
};

let queryClient: QueryClient;

function renderTab() {
	const store = createStore();
	store.set(authConfigAtom, { emailEnabled: true } as AuthConfig);
	return render(
		<QueryClientProvider client={queryClient}>
			<JotaiProvider store={store}>
				<ChakraProvider value={defaultSystem}>
					<AccountSettingsTab />
				</ChakraProvider>
			</JotaiProvider>
		</QueryClientProvider>,
	);
}

const click = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));

async function reveal() {
	click(t.reveal);
	expect(await screen.findByText("ada@example.com")).toBeTruthy();
}

/** Whether anything the query client holds contains the whole address. */
const isCached = () =>
	JSON.stringify([
		queryClient
			.getQueryCache()
			.getAll()
			.map((query) => query.state.data),
		queryClient
			.getMutationCache()
			.getAll()
			.map((mutation) => mutation.state.data),
	]).includes("ada@example.com");

beforeEach(() => {
	queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	queryClient.setQueryData<Session>(queryKeys.session, ADA);
	vi.mocked(getSession).mockReset().mockResolvedValue(ADA);
	vi.mocked(revealEmail).mockReset().mockResolvedValue("ada@example.com");
	vi.mocked(resendOwnConfirmation).mockReset().mockResolvedValue();
	vi.mocked(changeEmail).mockReset();
});

afterEach(() => {
	// Vitest runs without globals, so Testing Library does not clean up itself.
	cleanup();
	queryClient.clear();
});

describe("AccountSettingsTab", () => {
	it("shows the email masked until asked, and masks it again", async () => {
		renderTab();

		expect(screen.getByText("a****@example.com")).toBeTruthy();
		expect(revealEmail).not.toHaveBeenCalled();

		await reveal();
		expect(screen.queryByText("a****@example.com")).toBeNull();

		click(t.hide);
		expect(await screen.findByText("a****@example.com")).toBeTruthy();
		expect(screen.queryByText("ada@example.com")).toBeNull();
		await waitFor(() => expect(isCached()).toBe(false));
	});

	it("asks only once, and stays focusable, while the email loads", async () => {
		vi.mocked(revealEmail).mockReturnValue(new Promise(() => {}));
		renderTab();
		const button = screen.getByRole<HTMLButtonElement>("button", {
			name: t.reveal,
		});

		fireEvent.click(button);
		await waitFor(() =>
			expect(button.getAttribute("aria-disabled")).toBe("true"),
		);
		fireEvent.click(button);

		expect(button.disabled).toBe(false);
		expect(revealEmail).toHaveBeenCalledOnce();
	});

	it("forgets the revealed email when the tab closes", async () => {
		const { unmount } = renderTab();
		await reveal();
		expect(isCached()).toBe(true);

		unmount();
		await waitFor(() => expect(isCached()).toBe(false));

		renderTab();
		expect(screen.getByText("a****@example.com")).toBeTruthy();
	});

	it("masks the email again when another account signs in", async () => {
		renderTab();
		await reveal();

		act(() => {
			queryClient.setQueryData<Session>(queryKeys.session, {
				...ADA,
				userId: "user-bo",
				maskedEmail: "b****@example.com",
			});
		});

		expect(await screen.findByText("b****@example.com")).toBeTruthy();
		expect(screen.queryByText("ada@example.com")).toBeNull();
	});

	it("masks the new email after a change that is made at once", async () => {
		vi.mocked(changeEmail).mockResolvedValue({ confirmationSent: false });
		renderTab();
		await reveal();

		vi.mocked(getSession).mockResolvedValue({
			...ADA,
			maskedEmail: "n****@example.com",
		});
		fireEvent.change(screen.getByLabelText(t.newEmail, { exact: false }), {
			target: { value: "new@example.com" },
		});
		fireEvent.change(screen.getByLabelText(t.password, { exact: false }), {
			target: { value: "correct horse battery" },
		});
		click(t.submit);

		expect(await screen.findByText("n****@example.com")).toBeTruthy();
		expect(screen.queryByText("ada@example.com")).toBeNull();
	});

	it("masks the email again once a change is confirmed in another tab", async () => {
		renderTab();
		await reveal();

		act(() => {
			queryClient.setQueryData<Session>(queryKeys.session, {
				...ADA,
				maskedEmail: "n****@example.com",
			});
		});

		expect(await screen.findByText("n****@example.com")).toBeTruthy();
		expect(screen.queryByText("ada@example.com")).toBeNull();
		expect(screen.getByRole("button", { name: t.reveal })).toBeTruthy();
	});

	it("says so when the email cannot be shown, and keeps the mask", async () => {
		vi.mocked(revealEmail).mockRejectedValue(new Error("down"));
		renderTab();

		click(t.reveal);

		expect(await screen.findByText(en.authPages.unreachable)).toBeTruthy();
		expect(screen.getByText("a****@example.com")).toBeTruthy();
	});

	it("sends the confirmation again without needing the address", async () => {
		renderTab();

		click(t.resendConfirmation);

		expect(await screen.findByText(t.confirmationResent)).toBeTruthy();
		expect(resendOwnConfirmation).toHaveBeenCalledExactlyOnceWith("en");
		expect(revealEmail).not.toHaveBeenCalled();
	});

	it("says how strong the new password is, not the current one", () => {
		renderTab();
		const { current, new: next } = en.settings.account.password;
		const { passwordStrength, passwordStrengthLabel } = en.authPages;
		const type = (label: string, value: string) =>
			fireEvent.change(screen.getByLabelText(label, { exact: false }), {
				target: { value },
			});
		const status = screen.getByRole("status");

		type(current, "correct horse battery staple");
		expect(status.textContent).toBe("");

		type(next, "a long password");
		expect(status.textContent).toBe(
			`${passwordStrengthLabel} ${passwordStrength.medium}`,
		);
	});
});
