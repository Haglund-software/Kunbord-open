import { Box, Container } from "@chakra-ui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { isHTTPError } from "ky";
import { Fragment, ViewTransition } from "react";
import {
	createBoardsFromTemplate,
	renameWorkspace,
	updateUserPreferences,
	updateWorkspacePreferences,
} from "@/api";
import { ArchiveIndexPage } from "@/components/archive/ArchiveIndexPage";
import { BoardOverlayViewports } from "@/components/board/BoardOverlayViewports";
import { BoardSettingsProvider } from "@/components/board/BoardSettings";
import { BoardToolbar } from "@/components/board/BoardToolbar";
import { KanbanBoard } from "@/components/board/KanbanBoard";
import { MultiselectActionHost } from "@/components/board/multiselect/MultiselectActions";
import type { BoardTemplateChoice } from "@/components/board/SelectBoardTemplates.tsx";
import { SelectBoardTemplates } from "@/components/board/SelectBoardTemplates.tsx";
import { BoardTableView } from "@/components/board-table/BoardTableView";
import { useBoardViewMode } from "@/components/board-table/hooks/useBoardViewMode";
import { RedirectToSignInPage } from "@/components/ui/auth/RedirectToSignInPage";
import { DefaultError } from "@/components/ui/common/DefaultError.tsx";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader.tsx";
import { errorToast } from "@/components/ui/common/toaster";
import type { Locale } from "@/i18n/translations";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import type { UserPreferences } from "@/lib/types/userPreferences.ts";
import type { Workspace } from "@/lib/types/workspace.ts";
import type { WorkspaceSettings } from "@/lib/types/workspaceSettings.ts";
import {
	SelectedWorkspaceIdAtom,
	useSelectedWorkspace,
} from "@/lib/workspace/selectedWorkspace";
import {
	canManageWorkspaceBoards,
	isWorkspaceAccountOwner,
	resolveWorkspacePermission,
} from "@/lib/workspaceAccess";
import { isSharedWorkspace } from "@/lib/workspacePublicity";
import {
	boardsQuery,
	mergeWorkspaceInCache,
	queryKeys,
	syncBoardCachesAfterTemplate,
	userPreferencesQuery,
	userWorkspacesQuery,
	workspaceSettingsQuery,
} from "@/queries";
import { useApplyAppDocumentPrefs } from "@/utils/hooks/useApplyAppDocumentPrefs";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { appViewSelectorAtom } from "@/utils/jotai/PrivateBoards.ts";

type BoardPaneState = "loading" | "failed" | "onboarding" | "ready";

/** The owner already has a workspace with the chosen name (409 on rename). */
class WorkspaceNameTakenError extends Error {}

function classifyBoardPane(input: {
	settingPending: boolean;
	workspacePending: boolean;
	boardsAwaitingData: boolean;
	failed: boolean;
	needsOnboarding: boolean;
}): BoardPaneState {
	if (
		input.settingPending ||
		input.workspacePending ||
		input.boardsAwaitingData
	) {
		return "loading";
	}
	if (input.failed) return "failed";
	if (input.needsOnboarding) return "onboarding";
	return "ready";
}

export default function BoardIndexComponent() {
	const locale = useAtomValue(LocaleAtom);
	const mode = useAtomValue(appViewSelectorAtom);
	const boardView = useBoardViewMode();
	const { isLoaded: authLoaded, isSignedIn, userId } = useAuth();

	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const selectedWorkspace = useSelectedWorkspace();

	const queryClient = useQueryClient();

	const {
		data: settingData,
		isPending: settingPending,
		isError: settingError,
		refetch: refetchSettings,
	} = useQuery(
		workspaceSettingsQuery(selectedWorkspaceId, isSignedIn === true),
	);

	const { data: userPreferences } = useQuery(
		userPreferencesQuery(userId, isSignedIn === true),
	);

	useApplyAppDocumentPrefs(userPreferences, userId);

	const {
		isPending: workspacePending,
		isError: workspaceError,
		refetch: refetchWorkspaces,
	} = useQuery(userWorkspacesQuery(isSignedIn === true));

	const boardsResult = useQuery(
		boardsQuery(
			selectedWorkspaceId ?? null,
			isSignedIn === true && settingData?.completedOnboarding === true,
		),
	);

	const { mutateAsync: selectTemplate, isPending: selectTemplatePending } =
		useMutation({
			mutationFn: async ({
				choice,
				workspaceId,
			}: {
				choice: BoardTemplateChoice;
				workspaceId: string;
			}) => {
				const settingsKey = queryKeys.workspaceSettings(workspaceId);

				// Save the choices before the template: applying it completes
				// onboarding and replaces this pane with the boards. Each step is
				// skipped once saved, so a retry only repeats what failed.
				// The language goes first: once the name is no longer the default,
				// the screen follows the app language.
				const preferencesKey = queryKeys.userPreferences(userId);
				const preferences =
					queryClient.getQueryData<UserPreferences>(preferencesKey);
				if (choice.locale !== (preferences?.locale ?? locale)) {
					// useApplyAppDocumentPrefs switches the app to the chosen language.
					queryClient.setQueryData(
						preferencesKey,
						await updateUserPreferences({ locale: choice.locale }),
					);
				}

				if (choice.setup) {
					const current = queryClient
						.getQueryData<Array<Workspace>>(queryKeys.userWorkspaces)
						?.find((w) => w.id === workspaceId);
					if (current?.name !== choice.setup.name) {
						const renamed = await renameWorkspace(
							workspaceId,
							choice.setup.name,
						).catch((error: unknown) => {
							if (isHTTPError(error) && error.response.status === 409)
								throw new WorkspaceNameTakenError();
							throw error;
						});
						mergeWorkspaceInCache(queryClient, workspaceId, renamed);
					}

					const settings =
						queryClient.getQueryData<WorkspaceSettings>(settingsKey);
					const aiEnabled =
						settings?.preferences.isAiTextSuggestionsEnabled ?? false;
					if (choice.setup.aiEnabled !== aiEnabled) {
						const updated = await updateWorkspacePreferences(
							{ isAiTextSuggestionsEnabled: choice.setup.aiEnabled },
							workspaceId,
						);
						queryClient.setQueryData(settingsKey, updated);
					}
				}

				const boards = await createBoardsFromTemplate({
					templateId: choice.templateId,
					workspaceId: workspaceId,
					locale: choice.locale,
				});

				const hadSettings =
					queryClient.getQueryData<WorkspaceSettings>(settingsKey);

				if (hadSettings) {
					queryClient.setQueryData(settingsKey, {
						...hadSettings,
						completedOnboarding: true,
					});
				} else {
					void queryClient.invalidateQueries({ queryKey: settingsKey });
				}

				const settings =
					queryClient.getQueryData<WorkspaceSettings>(settingsKey);
				if (!settings?.completedOnboarding) {
					await queryClient.refetchQueries({ queryKey: settingsKey });
				}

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

	if (!authLoaded)
		return (
			<SimpleLoader text={translations[locale].common.signingIn} flex="1" />
		);

	if (!isSignedIn) {
		return <RedirectToSignInPage />;
	}

	const boardsAwaitingData =
		settingData?.completedOnboarding === true && boardsResult.isPending;
	const boardPane = classifyBoardPane({
		settingPending,
		workspacePending,
		boardsAwaitingData,
		failed: settingError || boardsResult.isError || workspaceError,
		needsOnboarding:
			!settingData?.completedOnboarding || boardsResult.data?.length === 0,
	});

	const retryBoardPane = () => {
		void refetchSettings();
		void refetchWorkspaces();
		void boardsResult.refetch();
	};

	// UI guard only; the backend enforces ManageBoards on POST /api/board/template.
	const canManageBoards =
		selectedWorkspace != null &&
		canManageWorkspaceBoards(
			isSharedWorkspace(selectedWorkspace.publicity),
			resolveWorkspacePermission(selectedWorkspace),
		);

	// Board or archive, switched by selectAppView inside a transition so it slides.
	return (
		<ViewTransition
			update={{
				"to-right": "slide-to-right",
				"to-left": "slide-to-left",
				default: "none",
			}}
		>
			{mode === "archive" ? (
				<ArchiveIndexPage key="archive" />
			) : (
				<BoardPane
					key="board"
					pane={boardPane}
					locale={locale}
					view={boardView}
					settings={settingData}
					selectedWorkspaceId={selectedWorkspaceId}
					selectedWorkspace={selectedWorkspace}
					applyingTemplate={selectTemplatePending}
					canManageBoards={canManageBoards}
					onSelectTemplate={(choice) =>
						selectTemplate({
							choice,
							workspaceId: selectedWorkspaceId ?? "",
						})
					}
					onRetry={retryBoardPane}
				/>
			)}
		</ViewTransition>
	);
}

/** The board side of the board/archive switch: loading, error, templates or the board itself. */
function BoardPane({
	pane,
	locale,
	view,
	settings,
	selectedWorkspaceId,
	selectedWorkspace,
	applyingTemplate,
	canManageBoards,
	onSelectTemplate,
	onRetry,
}: {
	pane: BoardPaneState;
	locale: Locale;
	view: "kanban" | "table";
	settings: WorkspaceSettings | undefined;
	selectedWorkspaceId: string | undefined;
	selectedWorkspace: Workspace | null;
	applyingTemplate: boolean;
	canManageBoards: boolean;
	onSelectTemplate: (choice: BoardTemplateChoice) => Promise<unknown>;
	onRetry: () => void;
}) {
	if (pane === "loading") {
		return (
			<SimpleLoader text={translations[locale].common.loadingBoards} flex="1" />
		);
	}

	if (pane === "failed") return <DefaultError showRetry onRetry={onRetry} />;

	if (pane === "onboarding") {
		const applyingLabel = translations[locale].boardTemplates.applyingTemplate;
		return (
			<Box position="relative" flex="1">
				<Box
					{...(applyingTemplate
						? ({
								"aria-hidden": true,
								inert: true,
							} as const)
						: {})}
				>
					<Container>
						<SelectBoardTemplates
							// A new workspace starts with fresh choices.
							key={selectedWorkspaceId}
							locale={locale}
							canSelect={canManageBoards}
							// Renaming and the AI setting are the owner's.
							showSetup={
								canManageBoards && isWorkspaceAccountOwner(selectedWorkspace)
							}
							workspaceName={selectedWorkspace?.name ?? ""}
							aiEnabled={
								settings?.preferences.isAiTextSuggestionsEnabled ?? false
							}
							completedOnboarding={settings?.completedOnboarding === true}
							onSelect={onSelectTemplate}
						/>
					</Container>
				</Box>
				{applyingTemplate ? (
					<Box
						role="dialog"
						aria-modal="true"
						aria-label={applyingLabel}
						position="absolute"
						inset="0"
						zIndex="modal"
						display="flex"
						alignItems="center"
						justifyContent="center"
						bg="blackAlpha.600"
						pointerEvents="auto"
						aria-busy="true"
						aria-live="polite"
					>
						<SimpleLoader text={applyingLabel} minH="auto" />
					</Box>
				) : null}
			</Box>
		);
	}

	return (
		<Box
			as="main"
			bg="bg"
			pt={4}
			pe={2}
			ps={2}
			flex="1"
			minH="0"
			display="flex"
			flexDirection="column"
		>
			<BoardOverlayViewports />
			{/* Starts over per workspace, e.g. out of focus mode. */}
			<Fragment key={selectedWorkspaceId}>
				<BoardToolbar view={view} />
				{view === "table" ? (
					<BoardTableView />
				) : (
					<BoardSettingsProvider>
						<KanbanBoard />
						<MultiselectActionHost />
					</BoardSettingsProvider>
				)}
			</Fragment>
		</Box>
	);
}
