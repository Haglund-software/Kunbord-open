import { Separator, Skeleton, Stack, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { translations } from "@/i18n/translations";
import type { BoardSummary } from "@/lib/types/board";
import { DEFAULT_USER_WORKSPACE_SETTINGS } from "@/lib/types/userWorkspaceSettings";
import { DEFAULT_WORKSPACE_PREFERENCES } from "@/lib/types/workspaceSettings";
import { useSelectedWorkspace } from "@/lib/workspace/selectedWorkspace";
import { useUserWorkspaceSettings } from "@/utils/hooks/useUserWorkspaceSettings";
import { useWorkspaceAttributeManagementAccess } from "@/utils/hooks/useWorkspaceAttributeManagementAccess";
import { useWorkspacePreferences } from "@/utils/hooks/useWorkspacePreferences";
import { LocaleAtom } from "@/utils/jotai/Locale";
import type { BoardMove } from "./boardMove";
import { LayoutPreview } from "./LayoutPreview";
import { LayoutSettings } from "./LayoutSettings";
import { ViewSettings } from "./ViewSettings";

/** The workspace's layout settings and the user's own, above a preview of what they do. */
export function LayoutEditor({
	boards,
	boardsReadOnly,
	savingBoardId,
	onMove,
}: {
	boards: Array<BoardSummary>;
	/** Can't reorder boards. Admins can, but only the owner changes settings. */
	boardsReadOnly: boolean;
	savingBoardId: string | null;
	onMove: (move: BoardMove) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.userPreferences;
	const workspace = useSelectedWorkspace();
	const { readOnly } = useWorkspaceAttributeManagementAccess(
		workspace ?? undefined,
	);
	const { data, isPending, mutation } = useWorkspacePreferences();
	const view = useUserWorkspaceSettings();

	if (isPending || view.isPending) return <Skeleton h="56" />;

	// The boards can still be reordered when the settings didn't load.
	const preferences = data?.preferences ?? DEFAULT_WORKSPACE_PREFERENCES;

	return (
		<Stack gap="4">
			{data ? (
				<LayoutSettings
					preferences={preferences}
					readOnly={readOnly}
					onChange={(change) => mutation.mutate(change)}
				/>
			) : (
				<Text color="fg.muted">{t.loadFailed}</Text>
			)}
			<Separator />
			{view.data ? (
				<ViewSettings
					settings={view.data}
					onChange={(change) => view.mutation.mutate(change)}
				/>
			) : (
				<Text color="fg.muted">{t.loadFailed}</Text>
			)}
			{boards.length > 0 && (
				<LayoutPreview
					boards={boards}
					preferences={preferences}
					view={view.data ?? DEFAULT_USER_WORKSPACE_SETTINGS}
					readOnly={boardsReadOnly}
					savingBoardId={savingBoardId}
					onMove={onMove}
				/>
			)}
		</Stack>
	);
}
