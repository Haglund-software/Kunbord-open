import { Flex } from "@chakra-ui/react";
import { BoardViewSwitch } from "@/components/board-table/components/BoardViewSwitch";
import { useBoardTableViewEnabled } from "@/components/board-table/hooks/useBoardViewMode";
import type { BoardViewMode } from "@/utils/jotai/PrivateBoards";
import { useBoardSettings } from "./BoardSettings";
import { MultiselectToolbar } from "./multiselect/MultiselectActions";

interface BoardToolbarProps {
	view: BoardViewMode;
}

/**
 * Above the board on desktop: multiselect, and the board/table switch. Inside
 * a `BoardSettingsProvider`.
 */
export function BoardToolbar({ view }: BoardToolbarProps) {
	const { canEditItems } = useBoardSettings();
	const tableViewEnabled = useBoardTableViewEnabled();
	const showMultiselect = view === "board" && canEditItems;

	if (!showMultiselect && !tableViewEnabled) return null;

	return (
		<Flex
			justify="flex-end"
			align="center"
			gap="2"
			px="1"
			pb="1"
			hideBelow="lg"
		>
			{showMultiselect && <MultiselectToolbar />}
			{tableViewEnabled && <BoardViewSwitch current={view} />}
		</Flex>
	);
}
