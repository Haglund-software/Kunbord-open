// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthConfig, Session } from "@/api/auth";
import {
	getEmailNotifications,
	getUserWorkspaces,
	updateEmailNotifications,
} from "@/api/workspaces";
import { requestSettingsTab } from "@/components/settings/settingsNavConfig";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { en } from "@/i18n/english";
import type {
	EmailInterval,
	WorkspaceEmailNotifications,
} from "@/lib/types/workspaceAccess";
import { EMAIL_INTERVALS } from "@/lib/types/workspaceAccess";
import { queryKeys } from "@/queries/keys";
import { makeWorkspace } from "@/test/fixtures/workspace";
import { authConfigAtom } from "@/utils/jotai/AuthConfig";
import { EmailNotificationsCard } from "./EmailNotificationsCard";

vi.mock("@/api/workspaces", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/workspaces")>()),
	getEmailNotifications: vi.fn(),
	getUserWorkspaces: vi.fn(),
	updateEmailNotifications: vi.fn(),
}));

vi.mock("@/components/ui/common/toaster", () => ({
	errorToast: vi.fn(),
	successToast: vi.fn(),
}));

// The real one imports every settings tab.
vi.mock("@/components/settings/settingsNavConfig", () => ({
	requestSettingsTab: vi.fn(),
}));

const t = en.settings.userPreferences.emailNotifications;
const tEmail = en.settings.account.email;

const WORKSPACES: Array<WorkspaceEmailNotifications> = [
	{ workspaceId: "ws-a", workspaceName: "Alpha", interval: "off" },
	{ workspaceId: "ws-b", workspaceName: "Beta", interval: "weekly" },
];

let queryClient: QueryClient;
/** What the API has stored. */
let server: Array<WorkspaceEmailNotifications>;

function saveOnServer(workspaceId: string, interval: EmailInterval) {
	server = server.map((row) =>
		row.workspaceId === workspaceId ? { ...row, interval } : row,
	);
	return { interval };
}

function renderCard({ emailEnabled = true, emailConfirmed = true } = {}) {
	const store = createStore();
	store.set(authConfigAtom, { emailEnabled } as AuthConfig);
	queryClient.setQueryData<Session>(queryKeys.session, {
		signedIn: true,
		userId: "user-ada",
		maskedEmail: "a****@example.com",
		emailConfirmed,
		role: "Member",
		aiEnabled: true,
		canUseAi: false,
		canCreateWorkspaces: true,
	});
	return render(
		<QueryClientProvider client={queryClient}>
			<JotaiProvider store={store}>
				<ChakraProvider value={defaultSystem}>
					<EmailNotificationsCard />
				</ChakraProvider>
			</JotaiProvider>
		</QueryClientProvider>,
	);
}

const selectOf = (workspaceName: string) =>
	screen.findByRole<HTMLButtonElement>("combobox", {
		name: t.selectAriaLabel(workspaceName),
	});

async function choose(workspaceName: string, label: string) {
	const trigger = await selectOf(workspaceName);
	fireEvent.click(trigger);
	await waitFor(() =>
		expect(trigger.getAttribute("aria-expanded")).toBe("true"),
	);
	const list = document.getElementById(
		trigger.getAttribute("aria-controls") ?? "",
	);
	if (!list) throw new Error(`${workspaceName} has no list`);
	fireEvent.click(within(list).getByRole("option", { name: label }));
}

beforeEach(() => {
	// jsdom has neither. The select uses both while it is open.
	Element.prototype.scrollTo ??= () => {};
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	server = WORKSPACES;
	vi.mocked(getEmailNotifications)
		.mockReset()
		.mockImplementation(async () => server);
	vi.mocked(getUserWorkspaces)
		.mockReset()
		.mockResolvedValue([
			makeWorkspace({ id: "ws-a", name: "Alpha", publicity: "shared" }),
			makeWorkspace({
				id: "ws-b",
				name: "Beta",
				publicity: "shared",
				access: "edit",
			}),
		]);
	vi.mocked(updateEmailNotifications)
		.mockReset()
		.mockImplementation(async (id, interval) => saveOnServer(id, interval));
	vi.mocked(errorToast).mockReset();
	vi.mocked(successToast).mockReset();
	vi.mocked(requestSettingsTab).mockReset();
});

afterEach(() => {
	// Vitest runs without globals, so Testing Library does not clean up itself.
	cleanup();
	queryClient.clear();
	vi.unstubAllGlobals();
});

describe("EmailNotificationsCard", () => {
	it("shows each workspace with its own interval", async () => {
		renderCard();

		expect((await selectOf("Alpha")).textContent).toBe(t.intervals.off);
		expect((await selectOf("Beta")).textContent).toBe(t.intervals.weekly);
	});

	it("shows the user's role in each workspace", async () => {
		renderCard();

		const roles = en.settings.workspaceAccess.permissions;
		expect(await screen.findByText(roles.owner)).toBeTruthy();
		expect(screen.getByText(roles.edit)).toBeTruthy();
	});

	it("saves an interval while the workspaces' icons and roles are still loading", async () => {
		vi.mocked(getUserWorkspaces).mockReturnValue(new Promise(() => {}));
		renderCard();

		await choose("Alpha", t.intervals.daily);
		await waitFor(() =>
			expect(updateEmailNotifications).toHaveBeenCalledWith("ws-a", "daily"),
		);
	});

	it("offers every interval", async () => {
		renderCard();
		const trigger = await selectOf("Alpha");
		const list = document.getElementById(
			trigger.getAttribute("aria-controls") ?? "",
		);

		const labels = within(list as HTMLElement)
			.getAllByRole("option", { hidden: true })
			.map((option) => option.textContent);
		expect(labels).toEqual(EMAIL_INTERVALS.map((key) => t.intervals[key]));
	});

	it("saves the chosen interval for that workspace only", async () => {
		renderCard();

		await choose("Alpha", t.intervals.daily);

		await waitFor(() => expect(successToast).toHaveBeenCalledOnce());
		await waitFor(() => expect(queryClient.isFetching()).toBe(0));
		expect((await selectOf("Alpha")).textContent).toBe(t.intervals.daily);
		expect(vi.mocked(updateEmailNotifications).mock.calls).toEqual([
			["ws-a", "daily"],
		]);
		expect((await selectOf("Beta")).textContent).toBe(t.intervals.weekly);
	});

	it("keeps the keyboard focus while it saves", async () => {
		vi.mocked(updateEmailNotifications).mockReturnValue(new Promise(() => {}));
		renderCard();

		await choose("Alpha", t.intervals.daily);

		const trigger = await selectOf("Alpha");
		await waitFor(() => expect(trigger.getAttribute("aria-busy")).toBe("true"));
		await waitFor(() => expect(document.activeElement).toBe(trigger));
		// Browsers take the focus from a disabled button. jsdom doesn't.
		expect(trigger.disabled).toBe(false);
	});

	it("saves nothing for a key on the closed select", async () => {
		renderCard();
		const trigger = await selectOf("Alpha");

		trigger.focus();
		for (const key of ["ArrowRight", "End", "h"]) {
			fireEvent.keyDown(trigger, { key });
		}
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(trigger.textContent).toBe(t.intervals.off);
		expect(updateEmailNotifications).not.toHaveBeenCalled();
	});

	it("puts back only the workspace whose save failed", async () => {
		let failAlpha = (_: Error) => {};
		vi.mocked(updateEmailNotifications).mockImplementation(
			async (workspaceId, interval) =>
				workspaceId === "ws-a"
					? new Promise((_, reject) => {
							failAlpha = reject;
						})
					: saveOnServer(workspaceId, interval),
		);
		renderCard();
		await choose("Alpha", t.intervals.hourly);
		await waitFor(async () =>
			expect((await selectOf("Alpha")).textContent).toBe(t.intervals.hourly),
		);
		await choose("Beta", t.intervals.monthly);
		await waitFor(() =>
			expect(updateEmailNotifications).toHaveBeenCalledTimes(2),
		);

		// The refetch after the failure never answers, so only the rollback can change the rows.
		vi.mocked(getEmailNotifications).mockReturnValue(new Promise(() => {}));
		failAlpha(new Error("down"));

		await waitFor(() => expect(errorToast).toHaveBeenCalledOnce());
		expect((await selectOf("Alpha")).textContent).toBe(t.intervals.off);
		expect((await selectOf("Beta")).textContent).toBe(t.intervals.monthly);
	});

	it("keeps a save that was still running when another one failed", async () => {
		let failAlpha = (_: Error) => {};
		let saveBeta = () => {};
		vi.mocked(updateEmailNotifications).mockImplementation(
			(workspaceId, interval) =>
				new Promise((resolve, reject) => {
					if (workspaceId === "ws-a") failAlpha = reject;
					else saveBeta = () => resolve(saveOnServer(workspaceId, interval));
				}),
		);
		renderCard();
		await choose("Alpha", t.intervals.hourly);
		await choose("Beta", t.intervals.monthly);
		await waitFor(() =>
			expect(updateEmailNotifications).toHaveBeenCalledTimes(2),
		);

		// Reads the server at once, but answers only when told to.
		const answers: Array<() => void> = [];
		vi.mocked(getEmailNotifications).mockImplementation(() => {
			const rows = server;
			return new Promise((resolve) => {
				answers.push(() => resolve(rows));
			});
		});
		failAlpha(new Error("down"));
		await waitFor(() => expect(errorToast).toHaveBeenCalledOnce());
		saveBeta();
		await waitFor(() => expect(successToast).toHaveBeenCalledOnce());
		await waitFor(() => expect(answers.length).toBeGreaterThan(0));
		for (const answer of answers) answer();
		await waitFor(() => expect(queryClient.isFetching()).toBe(0));

		// One refetch, after both had settled.
		expect(answers).toHaveLength(1);
		expect((await selectOf("Alpha")).textContent).toBe(t.intervals.off);
		expect((await selectOf("Beta")).textContent).toBe(t.intervals.monthly);
	});

	it("shows where the emails go, and opens Account to change it", async () => {
		renderCard();

		expect(await screen.findByText("a****@example.com")).toBeTruthy();
		expect(screen.queryByText(tEmail.unconfirmed)).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: tEmail.submit }));
		expect(requestSettingsTab).toHaveBeenCalledExactlyOnceWith("account");
	});

	it("marks an address that is not confirmed", async () => {
		renderCard({ emailConfirmed: false });

		expect(await screen.findByText(tEmail.unconfirmed)).toBeTruthy();
	});

	it("says so when the user is in no shared workspace", async () => {
		vi.mocked(getEmailNotifications).mockResolvedValue([]);
		renderCard();

		expect(await screen.findByText(t.empty)).toBeTruthy();
		expect(screen.queryByText("a****@example.com")).toBeNull();
	});

	it("says so when the list cannot be loaded", async () => {
		vi.mocked(getEmailNotifications).mockRejectedValue(new Error("down"));
		renderCard();

		expect(await screen.findByText(t.loadFailed)).toBeTruthy();
	});

	it("is hidden, and loads nothing, when this Kunbord cannot send email", () => {
		renderCard({ emailEnabled: false });

		expect(screen.queryByText(t.title)).toBeNull();
		expect(getEmailNotifications).not.toHaveBeenCalled();
		expect(getUserWorkspaces).not.toHaveBeenCalled();
	});
});
