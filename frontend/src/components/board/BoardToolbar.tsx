import { Flex } from "@chakra-ui/react";
import { BoardViewSwitch } from "@/components/board-table/components/BoardViewSwitch";
import { useBoardTableViewEnabled } from "@/components/board-table/hooks/useBoardViewMode";
import { useWorkspaceItemAccess } from "@/utils/hooks/useWorkspaceItemAccess";
import { MultiselectToolbar } from "./multiselect/MultiselectActions";

/** Above the board on desktop: multiselect, and the board/table switch. */
export function BoardToolbar({ view }: { view: "kanban" | "table" }) {
	const { canEditItems } = useWorkspaceItemAccess();
	const tableViewEnabled = useBoardTableViewEnabled();
	const showMultiselect = view !== "table" && canEditItems;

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
			{showMultiselect ? <MultiselectToolbar /> : null}
			{tableViewEnabled ? (
				<BoardViewSwitch current={view === "table" ? "table" : "board"} />
			) : null}
		</Flex>
	);
}
