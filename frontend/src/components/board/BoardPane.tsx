import { Box } from "@chakra-ui/react/box";
import { useAtomValue } from "jotai";
import { BoardTableView } from "@/components/board-table/BoardTableView";
import { useBoardViewMode } from "@/components/board-table/hooks/useBoardViewMode";
import { DefaultError } from "@/components/ui/common/DefaultError";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import type { WorkspaceSettings } from "@/lib/types/workspaceSettings";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { BoardOverlayViewports } from "./BoardOverlayViewports";
import { BoardSettingsProvider } from "./BoardSettings";
import { BoardToolbar } from "./BoardToolbar";
import type { BoardPaneState } from "./boardPaneState";
import { KanbanBoard } from "./KanbanBoard";
import { MultiselectActionHost } from "./multiselect/MultiselectActionHost";
import type { BoardTemplateChoice } from "./templates/boardTemplateChoice";
import { OnboardingPane } from "./templates/OnboardingPane";

interface BoardPaneProps {
	pane: BoardPaneState;
	settings: WorkspaceSettings | undefined;
	isApplyingTemplate: boolean;
	onSelectTemplate: (choice: BoardTemplateChoice) => Promise<unknown>;
	onRetry: () => void;
}

/** The board side of the board/archive switch: loading, error, templates or the board itself. */
export function BoardPane({
	pane,
	settings,
	isApplyingTemplate,
	onSelectTemplate,
	onRetry,
}: BoardPaneProps) {
	const locale = useAtomValue(LocaleAtom);

	switch (pane) {
		case "loading":
			return (
				<SimpleLoader
					text={translations[locale].common.loadingBoards}
					flex="1"
				/>
			);
		case "failed":
			return <DefaultError showRetry onRetry={onRetry} />;
		case "onboarding":
			return (
				<OnboardingPane
					settings={settings}
					isApplying={isApplyingTemplate}
					onSelect={onSelectTemplate}
				/>
			);
		case "ready":
			return <WorkspaceBoards />;
	}
}

/** The selected workspace's boards, as a kanban board or a table. */
function WorkspaceBoards() {
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);
	const view = useBoardViewMode();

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
			<BoardSettingsProvider key={workspaceId}>
				<BoardToolbar view={view} />
				{view === "table" ? (
					<BoardTableView />
				) : (
					<>
						<KanbanBoard />
						<MultiselectActionHost />
					</>
				)}
			</BoardSettingsProvider>
		</Box>
	);
}
