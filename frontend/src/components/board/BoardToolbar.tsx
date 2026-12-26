import { Flex } from "@chakra-ui/react";
import { BoardViewSwitch } from "@/components/board-table/components/BoardViewSwitch";
import { useBoardTableViewEnabled } from "@/components/board-table/hooks/useBoardViewMode";
import type { BoardViewMode } from "@/utils/jotai/PrivateBoards";
import { BoardSearch } from "./BoardSearch";
import { useBoardSettings } from "./BoardSettings";
import { MultiselectToolbar } from "./multiselect/MultiselectToolbar";

interface BoardToolbarProps {
	view: BoardViewMode;
}

/**
 * Above the board: the search, and on desktop also multiselect and the
 * board/table switch. The table has its own search. Inside a
 * `BoardSettingsProvider`.
 */
export function BoardToolbar({ view }: BoardToolbarProps) {
	const { canEditItems } = useBoardSettings();
	const tableViewEnabled = useBoardTableViewEnabled();
	const isBoard = view === "board";

	return (
		<Flex
			align="center"
			gap="2"
			px="1"
			pb={{ base: "2", lg: "1" }}
			hideBelow={isBoard ? undefined : "lg"}
		>
			{isBoard && <BoardSearch />}
			<Flex align="center" gap="2" ms="auto" flex="none" hideBelow="lg">
				{isBoard && canEditItems && <MultiselectToolbar />}
				{tableViewEnabled && <BoardViewSwitch current={view} />}
			</Flex>
		</Flex>
	);
}
