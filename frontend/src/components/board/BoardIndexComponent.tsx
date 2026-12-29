import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { ViewTransition } from "react";
import { ArchiveIndexPage } from "@/components/archive/ArchiveIndexPage";
import { RedirectToSignInPage } from "@/components/ui/auth/RedirectToSignInPage";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import { BoardItemsQueries } from "@/lib/hooks/BoardItemsQueries";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import {
	boardNamesQuery,
	userPreferencesQuery,
	userWorkspaceSettingsQuery,
	userWorkspacesQuery,
	workspaceSettingsQuery,
} from "@/queries";
import { useApplyAppDocumentPrefs } from "@/utils/hooks/useApplyAppDocumentPrefs";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { appViewSelectorAtom } from "@/utils/jotai/PrivateBoards";
import { BoardPane } from "./BoardPane";
import { getBoardPaneState } from "./boardPaneState";
import { useApplyBoardTemplate } from "./templates/useApplyBoardTemplate";

export default function BoardIndexComponent() {
	const locale = useAtomValue(LocaleAtom);
	const mode = useAtomValue(appViewSelectorAtom);
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);
	const { isLoaded: authLoaded, isSignedIn, userId } = useAuth();
	const enabled = isSignedIn === true;

	const preferences = useQuery(userPreferencesQuery(userId, enabled));
	useApplyAppDocumentPrefs(preferences.data, userId);

	const workspaces = useQuery(userWorkspacesQuery(enabled));
	const settings = useQuery(
		workspaceSettingsQuery(workspaceId ?? undefined, enabled),
	);
	const view = useQuery(
		userWorkspaceSettingsQuery(workspaceId ?? undefined, enabled),
	);
	const completedOnboarding = settings.data?.completedOnboarding === true;
	// Without their items: each board shows its own as soon as they load.
	const boards = useQuery(
		boardNamesQuery(workspaceId, enabled && completedOnboarding),
	);

	// Here, not in the pane: the pane changes while a template is applied.
	const applyTemplate = useApplyBoardTemplate();

	if (!authLoaded)
		return (
			<SimpleLoader text={translations[locale].common.signingIn} flex="1" />
		);

	if (!isSignedIn) {
		return <RedirectToSignInPage />;
	}

	const pane = getBoardPaneState({
		// The view too, or the board would show for a moment before the table. If
		// it fails, the boards show with the defaults.
		settingPending: settings.isPending || view.isPending,
		workspacePending: workspaces.isPending,
		boardsAwaitingData: completedOnboarding && boards.isPending,
		failed: settings.isError || boards.isError || workspaces.isError,
		needsOnboarding: !completedOnboarding || boards.data?.length === 0,
	});

	const retry = () => {
		void settings.refetch();
		void workspaces.refetch();
		void boards.refetch();
	};

	// Board or archive, switched by selectAppView inside a transition so it slides.
	return (
		<>
			<BoardItemsQueries
				workspaceId={workspaceId}
				boardIds={boards.data?.map((board) => board.id)}
				enabled={completedOnboarding}
			/>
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
						pane={pane}
						settings={settings.data}
						isApplyingTemplate={applyTemplate.isPending}
						onSelectTemplate={(choice) =>
							applyTemplate.mutateAsync({
								choice,
								workspaceId: workspaceId ?? "",
							})
						}
						onRetry={retry}
					/>
				)}
			</ViewTransition>
		</>
	);
}
