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
import { getWorkspaceAiUsage, setAiLimit } from "@/api/ai";
import type { Session } from "@/api/auth";
import { getUserInfo } from "@/api/users";
import { getUserWorkspaces, getWorkspaceAccessList } from "@/api/workspaces";
import { successToast, toaster } from "@/components/ui/common/toaster";
import { en } from "@/i18n/english";
import { intlLocale } from "@/i18n/intlLocale";
import type { AiMemberUsage } from "@/lib/types/aiUsage";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries/keys";
import { makeWorkspace } from "@/test/fixtures/workspace";
import { WorkspaceAiUsageTab } from "./WorkspaceAiUsageTab";

vi.mock("@/api/ai", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/ai")>()),
	getWorkspaceAiUsage: vi.fn(),
	setAiLimit: vi.fn(),
}));

vi.mock("@/api/users", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/users")>()),
	getUserInfo: vi.fn(),
}));

vi.mock("@/api/workspaces", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/workspaces")>()),
	getUserWorkspaces: vi.fn(),
	getWorkspaceAccessList: vi.fn(),
}));

vi.mock("@/components/ui/common/toaster", () => ({
	errorToast: vi.fn(),
	successToast: vi.fn(),
	toaster: { create: vi.fn() },
}));

const t = en.settings.aiUsage;
const WORKSPACE_ID = "ws-a";
const TEN_K = t.limitOption("10,000");
/** A limit as the closed select shows it. */
const short = (limit: number) =>
	t.limitShort(
		new Intl.NumberFormat(intlLocale("en"), { notation: "compact" }).format(
			limit,
		),
	);

const member = (
	name: string,
	monthlyTokenLimit: number | null,
	canSetLimit = true,
): AiMemberUsage => ({
	userId: `user-${name}`,
	inputTokens: 0,
	outputTokens: 0,
	totalTokens: 0,
	monthlyTokenLimit,
	canSetLimit,
});

const access = (
	name: string,
	permission: WorkspaceAccess["permission"],
): WorkspaceAccess => ({
	id: `access-${name}`,
	userId: `user-${name}`,
	workspaceId: WORKSPACE_ID,
	username: name,
	permission,
	avatarColor: null,
});

let queryClient: QueryClient;
/** What the API has stored. */
let server: Array<AiMemberUsage>;

function saveOnServer(userId: string, monthlyTokenLimit: number | null) {
	server = server.map((row) =>
		row.userId === userId ? { ...row, monthlyTokenLimit } : row,
	);
	return { userId, monthlyTokenLimit };
}

function renderTab() {
	const store = createStore();
	store.set(SelectedWorkspaceIdAtom, WORKSPACE_ID);
	render(
		<QueryClientProvider client={queryClient}>
			<JotaiProvider store={store}>
				<ChakraProvider value={defaultSystem}>
					<WorkspaceAiUsageTab />
				</ChakraProvider>
			</JotaiProvider>
		</QueryClientProvider>,
	);
}

const selectOf = (name: string) =>
	screen.findByRole<HTMLButtonElement>("combobox", {
		name: t.limitSelectAriaLabel(name),
	});

async function openLimits(name: string) {
	const trigger = await selectOf(name);
	fireEvent.click(trigger);
	await waitFor(() =>
		expect(trigger.getAttribute("aria-expanded")).toBe("true"),
	);
	const list = document.getElementById(
		trigger.getAttribute("aria-controls") ?? "",
	);
	if (!list) throw new Error(`${name} has no list of limits`);
	return within(list);
}

async function pick(name: string, option: string) {
	const list = await openLimits(name);
	fireEvent.click(list.getByRole("option", { name: option }));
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
	vi.resetAllMocks();
	queryClient = new QueryClient({
		// The usage query sets its own number of retries.
		defaultOptions: { queries: { retry: false, retryDelay: 0 } },
	});
	queryClient.setQueryData<Session>(queryKeys.session, {
		signedIn: true,
		userId: "user-Ada",
		maskedEmail: "a****@example.com",
		emailConfirmed: true,
		role: "Member",
		aiEnabled: true,
		canUseAi: true,
		canCreateWorkspaces: true,
	});
	server = [
		member("Ada", null, false),
		member("Bo", null),
		member("Cy", 50_000),
	];
	vi.mocked(getWorkspaceAiUsage).mockImplementation(async () => ({
		periodStart: "2027-01-01",
		poolLimit: 200_000,
		used: 0,
		canSeeMembers: true,
		members: server,
		othersTokens: null,
	}));
	vi.mocked(getUserInfo).mockResolvedValue({
		id: "user-Ada",
		username: "Ada",
		avatarColor: null,
	} as Awaited<ReturnType<typeof getUserInfo>>);
	vi.mocked(getUserWorkspaces).mockResolvedValue([
		makeWorkspace({ id: WORKSPACE_ID, name: "Alpha", publicity: "shared" }),
	]);
	vi.mocked(getWorkspaceAccessList).mockResolvedValue([
		access("Ada", "owner"),
		access("Bo", "edit"),
		access("Cy", "edit"),
	]);
	vi.mocked(setAiLimit).mockImplementation(
		async (_workspaceId, userId, limit) => saveOnServer(userId, limit),
	);
});

afterEach(() => {
	// Vitest runs without globals, so Testing Library does not clean up itself.
	cleanup();
	queryClient.clear();
	localStorage.clear();
	vi.unstubAllGlobals();
});

describe("a member's AI limit", () => {
	it("is saved as soon as it is picked, and shown while it is saved", async () => {
		let save = () => {};
		vi.mocked(setAiLimit).mockImplementation(
			(_workspaceId, userId, limit) =>
				new Promise((resolve) => {
					save = () => resolve(saveOnServer(userId, limit));
				}),
		);
		renderTab();

		await pick("Bo", TEN_K);
		const trigger = await selectOf("Bo");
		await waitFor(() => expect(trigger.getAttribute("aria-busy")).toBe("true"));
		expect(trigger.textContent).toBe(short(10_000));
		expect(setAiLimit).toHaveBeenCalledExactlyOnceWith(
			WORKSPACE_ID,
			"user-Bo",
			10_000,
		);
		expect(successToast).not.toHaveBeenCalled();
		save();

		await waitFor(() =>
			expect(trigger.getAttribute("aria-busy")).toBe("false"),
		);
		expect(trigger.textContent).toBe(short(10_000));
		expect(successToast).toHaveBeenCalledExactlyOnceWith(t.limitUpdated);
		expect((await selectOf("Cy")).textContent).toBe(short(50_000));
	});

	it("can be taken away", async () => {
		renderTab();

		await pick("Cy", t.limitUnlimited);

		await waitFor(() =>
			expect(setAiLimit).toHaveBeenCalledExactlyOnceWith(
				WORKSPACE_ID,
				"user-Cy",
				null,
			),
		);
		const trigger = await selectOf("Cy");
		await waitFor(() =>
			expect(trigger.getAttribute("aria-busy")).toBe("false"),
		);
		expect(trigger.textContent).toBe(t.limitUnlimited);
	});

	it("stays when it is saved but the usage can't be refetched", async () => {
		renderTab();

		const limits = await openLimits("Cy");
		vi.mocked(getWorkspaceAiUsage).mockRejectedValue(new Error("down"));
		fireEvent.click(limits.getByRole("option", { name: TEN_K }));

		await waitFor(() =>
			expect(successToast).toHaveBeenCalledExactlyOnceWith(t.limitUpdated),
		);
		const trigger = await selectOf("Cy");
		await waitFor(() =>
			expect(trigger.getAttribute("aria-busy")).toBe("false"),
		);
		expect(trigger.textContent).toBe(short(10_000));
	});

	it("goes back to the saved limit when saving fails", async () => {
		vi.mocked(setAiLimit).mockRejectedValue(new Error("down"));
		renderTab();

		await pick("Cy", TEN_K);

		await waitFor(() =>
			expect(toaster.create).toHaveBeenCalledWith(
				expect.objectContaining({ title: t.limitSaveFailed, type: "error" }),
			),
		);
		const trigger = await selectOf("Cy");
		await waitFor(() =>
			expect(trigger.getAttribute("aria-busy")).toBe("false"),
		);
		expect(trigger.textContent).toBe(short(50_000));
		expect(successToast).not.toHaveBeenCalled();
	});

	it("is not saved when it is the same", async () => {
		renderTab();

		await pick("Cy", t.limitOption("50,000"));
		const trigger = await selectOf("Cy");
		await waitFor(() =>
			expect(trigger.getAttribute("aria-expanded")).toBe("false"),
		);

		expect(setAiLimit).not.toHaveBeenCalled();
	});
});
