// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { NormalizedOptions } from "ky";
import { HTTPError } from "ky";
import type { ReactNode } from "react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createBoardsFromTemplate,
	renameWorkspace,
	updateUserPreferences,
	updateWorkspacePreferences,
} from "@/api";
import { errorToast } from "@/components/ui/common/toaster";
import { en } from "@/i18n/english";
import { no } from "@/i18n/norsk";
import { BoardTemplateId } from "@/lib/types/board";
import { DEFAULT_USER_PREFERENCES } from "@/lib/types/userPreferences";
import type { Workspace } from "@/lib/types/workspace";
import type { WorkspaceSettings } from "@/lib/types/workspaceSettings";
import { DEFAULT_WORKSPACE_PREFERENCES } from "@/lib/types/workspaceSettings";
import { queryKeys } from "@/queries";
import type { BoardTemplateChoice } from "../SelectBoardTemplates";
import { makeBoard } from "../state/testBoards";
import { useApplyBoardTemplate } from "./useApplyBoardTemplate";

vi.mock("@/lib/auth/session", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user-1" }),
}));
vi.mock("@/components/ui/common/toaster", () => ({ errorToast: vi.fn() }));
vi.mock("@/api", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api")>()),
	createBoardsFromTemplate: vi.fn(),
	renameWorkspace: vi.fn(),
	updateUserPreferences: vi.fn(),
	updateWorkspacePreferences: vi.fn(),
}));

const WORKSPACE = "ws-1";
const settingsKey = queryKeys.workspaceSettings(WORKSPACE);
const preferencesKey = queryKeys.userPreferences("user-1");

const workspace: Workspace = {
	id: WORKSPACE,
	name: "Mine",
	boardCount: 0,
	numberOfMembers: 1,
	createdAt: "2026-01-01T00:00:00Z",
	updatedAt: "2026-01-01T00:00:00Z",
	publicity: "private",
};
const settings: WorkspaceSettings = {
	id: "settings-1",
	completedOnboarding: false,
	preferences: DEFAULT_WORKSPACE_PREFERENCES,
	logRetentionDays: 0,
};
const boards = [makeBoard("todo", [])];

/** Nothing here differs from what the workspace and the user already have. */
const sameAsNow: BoardTemplateChoice = {
	templateId: BoardTemplateId.three,
	locale: "en",
	setup: { name: "Mine", aiEnabled: false },
};

const nameTaken = () =>
	new HTTPError(
		new Response(null, { status: 409 }),
		new Request("http://localhost/"),
		{} as NormalizedOptions,
	);

let queryClient: QueryClient;

function apply(choice: BoardTemplateChoice) {
	const store = createStore();
	const { result } = renderHook(useApplyBoardTemplate, {
		wrapper: ({ children }: { children: ReactNode }) =>
			createElement(
				QueryClientProvider,
				{ client: queryClient },
				createElement(JotaiProvider, { store }, children),
			),
	});
	return act(() =>
		result.current
			.mutateAsync({ choice, workspaceId: WORKSPACE })
			.catch((error: unknown) => error),
	);
}

beforeEach(() => {
	vi.clearAllMocks();
	queryClient = new QueryClient({
		defaultOptions: { mutations: { retryDelay: 0 } },
	});
	queryClient.setQueryData(preferencesKey, DEFAULT_USER_PREFERENCES);
	queryClient.setQueryData(settingsKey, settings);
	queryClient.setQueryData(queryKeys.userWorkspaces, [workspace]);
	vi.mocked(renameWorkspace).mockImplementation(async (_id, name) => ({
		...workspace,
		name,
	}));
	vi.mocked(createBoardsFromTemplate).mockResolvedValue(boards);
});

afterEach(() => {
	queryClient.clear();
	localStorage.clear();
});

describe("useApplyBoardTemplate", () => {
	it("makes the boards and completes onboarding", async () => {
		await apply(sameAsNow);

		expect(createBoardsFromTemplate).toHaveBeenCalledWith({
			templateId: BoardTemplateId.three,
			workspaceId: WORKSPACE,
			locale: "en",
		});
		expect(queryClient.getQueryData(settingsKey)).toEqual({
			...settings,
			completedOnboarding: true,
		});
		expect(queryClient.getQueryData(queryKeys.boards(WORKSPACE))).toEqual(
			boards,
		);
	});

	it("saves only the choices that differ", async () => {
		await apply(sameAsNow);
		expect(updateUserPreferences).not.toHaveBeenCalled();
		expect(renameWorkspace).not.toHaveBeenCalled();
		expect(updateWorkspacePreferences).not.toHaveBeenCalled();
	});

	it("saves the language, name and AI choices before it makes the boards", async () => {
		const calls: Array<string> = [];
		vi.mocked(updateUserPreferences).mockImplementation(async (patch) => {
			calls.push("language");
			return { ...DEFAULT_USER_PREFERENCES, ...patch };
		});
		vi.mocked(renameWorkspace).mockImplementation(async (_id, name) => {
			calls.push("name");
			return { ...workspace, name };
		});
		vi.mocked(updateWorkspacePreferences).mockImplementation(async (patch) => {
			calls.push("ai");
			return {
				...settings,
				preferences: { ...settings.preferences, ...patch },
			};
		});
		vi.mocked(createBoardsFromTemplate).mockImplementation(async () => {
			calls.push("boards");
			return boards;
		});

		await apply({
			...sameAsNow,
			locale: "no",
			setup: { name: "Ny", aiEnabled: true },
		});

		expect(calls).toEqual(["language", "name", "ai", "boards"]);
		expect(queryClient.getQueryData(preferencesKey)).toMatchObject({
			locale: "no",
		});
		expect(queryClient.getQueryData(queryKeys.userWorkspaces)).toMatchObject([
			{ id: WORKSPACE, name: "Ny" },
		]);
		expect(queryClient.getQueryData(settingsKey)).toMatchObject({
			completedOnboarding: true,
			preferences: { isAiTextSuggestionsEnabled: true },
		});
	});

	it("leaves the name and AI setting alone without the setup choices", async () => {
		await apply({ templateId: BoardTemplateId.four, locale: "en" });
		expect(renameWorkspace).not.toHaveBeenCalled();
		expect(updateWorkspacePreferences).not.toHaveBeenCalled();
		expect(createBoardsFromTemplate).toHaveBeenCalledTimes(1);
	});

	it("stops at once when the name is taken, and says so in the chosen language", async () => {
		vi.mocked(updateUserPreferences).mockResolvedValue({
			...DEFAULT_USER_PREFERENCES,
			locale: "no",
		});
		vi.mocked(renameWorkspace).mockRejectedValue(nameTaken());

		await apply({
			...sameAsNow,
			locale: "no",
			setup: { name: "Taken", aiEnabled: false },
		});

		expect(renameWorkspace).toHaveBeenCalledTimes(1);
		expect(createBoardsFromTemplate).not.toHaveBeenCalled();
		const s = no.boardTemplates.setup;
		expect(errorToast).toHaveBeenCalledWith(s.nameTaken, s.tryAgain, "no");
	});

	it("retries another failure three times, repeating only what failed", async () => {
		vi.mocked(createBoardsFromTemplate).mockRejectedValue(new Error("down"));

		await apply({ ...sameAsNow, setup: { name: "Ny", aiEnabled: false } });

		expect(renameWorkspace).toHaveBeenCalledTimes(1);
		expect(createBoardsFromTemplate).toHaveBeenCalledTimes(4);
		expect(queryClient.getQueryData(settingsKey)).toEqual(settings);
		const s = en.boardTemplates.setup;
		expect(errorToast).toHaveBeenCalledWith(s.saveFailed, s.tryAgain, "en");
	});

	it("fetches the settings when they failed to load before", async () => {
		queryClient.removeQueries({ queryKey: settingsKey });
		const queryFn = vi
			.fn(async () => ({ ...settings, completedOnboarding: true }))
			.mockRejectedValueOnce(new Error("offline"));
		await queryClient.prefetchQuery({ queryKey: settingsKey, queryFn });
		expect(queryClient.getQueryData(settingsKey)).toBeUndefined();

		await apply({ ...sameAsNow, setup: undefined });
		expect(queryClient.getQueryData(settingsKey)).toMatchObject({
			completedOnboarding: true,
		});
	});
});
