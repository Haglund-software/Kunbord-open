import type { QueryClient } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { isHTTPError } from "ky";
import {
	createBoardsFromTemplate,
	renameWorkspace,
	updateUserPreferences,
	updateWorkspacePreferences,
} from "@/api";
import { errorToast } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import type { UserPreferences } from "@/lib/types/userPreferences";
import type { Workspace } from "@/lib/types/workspace";
import type { WorkspaceSettings } from "@/lib/types/workspaceSettings";
import {
	mergeWorkspaceInCache,
	queryKeys,
	syncBoardCachesAfterTemplate,
} from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";
import type {
	BoardTemplateChoice,
	WorkspaceSetup,
} from "../SelectBoardTemplates";

/** The owner already has a workspace with the chosen name (409 on rename). */
class WorkspaceNameTakenError extends Error {}

/** Renames the workspace, unless it has the name already. */
async function saveName(
	queryClient: QueryClient,
	workspaceId: string,
	name: string,
) {
	const current = queryClient
		.getQueryData<Array<Workspace>>(queryKeys.userWorkspaces)
		?.find((workspace) => workspace.id === workspaceId);
	if (current?.name === name) return;

	try {
		const renamed = await renameWorkspace(workspaceId, name);
		mergeWorkspaceInCache(queryClient, workspaceId, renamed);
	} catch (error) {
		const isTaken = isHTTPError(error) && error.response.status === 409;
		throw isTaken ? new WorkspaceNameTakenError() : error;
	}
}

/** Turns AI suggestions on or off, unless they are already. */
async function saveAiEnabled(
	queryClient: QueryClient,
	workspaceId: string,
	aiEnabled: boolean,
) {
	const settingsKey = queryKeys.workspaceSettings(workspaceId);
	const settings = queryClient.getQueryData<WorkspaceSettings>(settingsKey);
	const current = settings?.preferences.isAiTextSuggestionsEnabled ?? false;
	if (current === aiEnabled) return;

	const updated = await updateWorkspacePreferences(
		{ isAiTextSuggestionsEnabled: aiEnabled },
		workspaceId,
	);
	queryClient.setQueryData(settingsKey, updated);
}

async function saveSetup(
	queryClient: QueryClient,
	workspaceId: string,
	setup: WorkspaceSetup,
) {
	await saveName(queryClient, workspaceId, setup.name);
	await saveAiEnabled(queryClient, workspaceId, setup.aiEnabled);
}

/** Applying a template completes onboarding on the server; show it here too. */
async function completeOnboarding(
	queryClient: QueryClient,
	workspaceId: string,
) {
	const settingsKey = queryKeys.workspaceSettings(workspaceId);
	const settings = queryClient.getQueryData<WorkspaceSettings>(settingsKey);
	if (settings) {
		queryClient.setQueryData(settingsKey, {
			...settings,
			completedOnboarding: true,
		});
		return;
	}
	await queryClient.invalidateQueries({
		queryKey: settingsKey,
		refetchType: "all",
	});
}

interface ApplyTemplateInput {
	choice: BoardTemplateChoice;
	workspaceId: string;
}

/**
 * Sets up a workspace from the template screen: saves the language, name and
 * AI choices, then makes the template's boards.
 */
export function useApplyBoardTemplate() {
	const queryClient = useQueryClient();
	const appLocale = useAtomValue(LocaleAtom);
	const { userId } = useAuth();

	const saveLanguage = async (locale: BoardTemplateChoice["locale"]) => {
		const preferencesKey = queryKeys.userPreferences(userId);
		const preferences =
			queryClient.getQueryData<UserPreferences>(preferencesKey);
		if (locale === (preferences?.locale ?? appLocale)) return;

		// useApplyAppDocumentPrefs switches the app to the chosen language.
		const updated = await updateUserPreferences({ locale });
		queryClient.setQueryData(preferencesKey, updated);
	};

	return useMutation({
		mutationFn: async ({ choice, workspaceId }: ApplyTemplateInput) => {
			// Save the choices before the template: applying it completes
			// onboarding and replaces this pane with the boards. Each step is
			// skipped once saved, so a retry only repeats what failed.
			// The language goes first: once the name is no longer the default,
			// the screen follows the app language.
			await saveLanguage(choice.locale);
			if (choice.setup) await saveSetup(queryClient, workspaceId, choice.setup);

			const boards = await createBoardsFromTemplate({
				templateId: choice.templateId,
				workspaceId,
				locale: choice.locale,
			});
			await completeOnboarding(queryClient, workspaceId);
			syncBoardCachesAfterTemplate(queryClient, workspaceId, boards);
			return boards;
		},
		retry: (failureCount, error) =>
			!(error instanceof WorkspaceNameTakenError) && failureCount < 3,
		onError: (error, { choice }) => {
			const s = translations[choice.locale].boardTemplates.setup;
			errorToast(
				error instanceof WorkspaceNameTakenError ? s.nameTaken : s.saveFailed,
				s.tryAgain,
				choice.locale,
			);
		},
	});
}
