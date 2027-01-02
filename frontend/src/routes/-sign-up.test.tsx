// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { AuthConfig } from "@/api/auth";
import { getAuthConfig, register } from "@/api/auth";
import { en } from "@/i18n/english";
import { authConfigQuery } from "@/queries";
import { Route } from "@/routes/sign-up";

vi.mock("@/api/auth", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/auth")>()),
	getAuthConfig: vi.fn(),
	register: vi.fn(),
}));
vi.mock("@/lib/auth/session", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/auth/session")>()),
	useAuth: () => ({ isLoaded: true, isSignedIn: false, userId: null }),
}));

const t = en.authPages;
const CONFIG: AuthConfig = {
	registration: "open",
	needsOwner: false,
	emailEnabled: true,
	emailConfirmationRequired: false,
	minPasswordLength: 12,
	version: "dev",
};
const INVITE_LINK = `/invite?id=${crypto.randomUUID()}&token=secret`;

// The page is a lazy chunk. Loading it can take longer than the first test waits for the page to appear.
beforeAll(async () => {
	await Route.options.component?.preload?.();
});

beforeEach(() => {
	vi.stubGlobal("scrollTo", vi.fn());
	// Tests run in dev mode, and most of these are about the published app.
	vi.stubEnv("DEV", false);
});

afterEach(() => {
	cleanup();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

function renderPage(config: Partial<AuthConfig> = {}, redirectUrl = "/") {
	vi.mocked(getAuthConfig).mockResolvedValue({ ...CONFIG, ...config });
	const queryClient = new QueryClient();
	const root = createRootRoute();
	const router = createRouter({
		routeTree: root.addChildren([
			Route.update({
				id: "/sign-up",
				path: "/sign-up",
				getParentRoute: () => root,
			} as never),
		]),
		history: createMemoryHistory({
			initialEntries: [
				`/sign-up?redirect_url=${encodeURIComponent(redirectUrl)}`,
			],
		}),
	});
	render(
		<ChakraProvider value={defaultSystem}>
			<QueryClientProvider client={queryClient}>
				<JotaiProvider store={createStore()}>
					<RouterProvider router={router as never} />
				</JotaiProvider>
			</QueryClientProvider>
		</ChakraProvider>,
	);
	return queryClient;
}

const heading = (name: string) => screen.findByRole("heading", { name });
const submitButton = () =>
	screen.queryByRole("button", { name: t.signUp.submit });
const field = (label: string) =>
	screen.getByLabelText(new RegExp(`^${label}`)) as HTMLInputElement;

function fillIn() {
	const { usernameLabel } = en.settings.profile;
	for (const [label, value] of [
		[usernameLabel, "Ada"],
		[t.email, "ada@example.test"],
		[t.password, "a long password"],
	]) {
		fireEvent.change(field(label), { target: { value } });
	}
}

describe("who sees the form", () => {
	it.each([
		["closed", t.signUp.closedTitle],
		["inviteOnly", t.signUp.inviteRequiredTitle],
	] as const)(
		"no one without an invite when sign-up is %s",
		async (registration, title) => {
			renderPage({ registration });
			expect(await heading(title)).toBeTruthy();
			expect(submitButton()).toBeNull();
		},
	);

	it.each(["closed", "inviteOnly"] as const)(
		"everyone in dev mode, also when sign-up is %s",
		async (registration) => {
			vi.stubEnv("DEV", true);
			renderPage({ registration });
			expect(await heading(t.signUp.title)).toBeTruthy();
			expect(submitButton()).toBeTruthy();
		},
	);

	it("the first person, who becomes the owner", async () => {
		renderPage({ registration: "closed", needsOwner: true });
		expect(await heading(t.signUp.ownerTitle)).toBeTruthy();
		expect(submitButton()).toBeTruthy();
		expect(screen.queryByRole("link", { name: t.signInLink })).toBeNull();
	});
});

describe("the form", () => {
	it("signs up with the invite it was opened from", async () => {
		vi.mocked(register).mockReturnValue(new Promise(() => {}));
		renderPage({ registration: "inviteOnly" }, INVITE_LINK);
		expect(await heading(t.signUp.inviteTitle)).toBeTruthy();

		fillIn();
		fireEvent.submit(field(t.email).form as HTMLFormElement);
		await waitFor(() => expect(register).toHaveBeenCalledOnce());
		expect(vi.mocked(register).mock.calls[0][0]).toMatchObject({
			username: "Ada",
			email: "ada@example.test",
			inviteHash: "secret",
		});
	});

	it("has password managers save the email as the login, not the display name", async () => {
		renderPage();
		await heading(t.signUp.title);
		const saved = (label: string) => field(label).autocomplete;
		expect(saved(en.settings.profile.usernameLabel)).toBe("nickname");
		expect(saved(t.email)).toBe("username");
		expect(saved(t.password)).toBe("new-password");
	});

	it("says how strong the password is once one is typed", async () => {
		renderPage();
		await heading(t.signUp.title);
		const status = screen.getByRole("status");
		expect(status.textContent).toBe("");

		for (const [password, strength] of [
			["short", t.passwordStrength.weak],
			["a long password", t.passwordStrength.medium],
			["correct horse battery staple", t.passwordStrength["very-strong"]],
		]) {
			fireEvent.change(field(t.password), { target: { value: password } });
			expect(status.textContent).toBe(`${t.passwordStrengthLabel} ${strength}`);
		}
	});

	it("needs a display name", async () => {
		renderPage();
		await heading(t.signUp.title);
		fireEvent.submit(field(t.email).form as HTMLFormElement);
		expect(
			await screen.findByText(en.settings.profile.usernameRequired),
		).toBeTruthy();
		expect(register).not.toHaveBeenCalled();
	});

	it("gives way to where the confirmation link was sent", async () => {
		vi.mocked(register).mockResolvedValue({
			userId: "ada",
			role: "Member",
			emailConfirmationRequired: true,
		});
		renderPage();
		await heading(t.signUp.title);
		fillIn();
		fireEvent.submit(field(t.email).form as HTMLFormElement);

		expect(await heading(t.signUp.checkEmailTitle)).toBeTruthy();
		expect(
			screen.getByText(t.signUp.checkEmailBody("ada@example.test")),
		).toBeTruthy();
		expect(submitButton()).toBeNull();
	});

	it("keeps what was typed when the server can't be reached for a while", async () => {
		const queryClient = renderPage();
		await heading(t.signUp.title);
		fillIn();

		vi.mocked(getAuthConfig).mockRejectedValue(new Error("offline"));
		await queryClient.refetchQueries({ queryKey: authConfigQuery.queryKey });
		expect(queryClient.getQueryState(authConfigQuery.queryKey)?.status).toBe(
			"error",
		);
		expect(field(t.email).value).toBe("ada@example.test");
	});
});
