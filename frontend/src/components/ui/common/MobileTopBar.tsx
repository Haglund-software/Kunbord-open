import { Box, Flex } from "@chakra-ui/react";
import { BoardViewSwitch } from "@/components/board-table/components/BoardViewSwitch";
import {
	useBoardTableViewEnabled,
	useBoardViewMode,
} from "@/components/board-table/hooks/useBoardViewMode";
import { Show } from "@/lib/auth/session";
import { NotificationBell } from "../notifications/NotificationBell";
import { WorkspaceCombobox } from "../workspace/WorkspaceCombobox";
import { useCurrentAppView } from "./ViewModeSwitch";

/** Mobile app top bar: workspace selector, the Board | Table switch and notifications. Scrolls with the page. */
export function MobileTopBar() {
	const appView = useCurrentAppView();
	const boardView = useBoardViewMode();
	const tableEnabled = useBoardTableViewEnabled();

	return (
		<Flex
			hideFrom="lg"
			as="nav"
			align="center"
			gap="2"
			px="2"
			minH="12"
			w="full"
			maxW="dvw"
			bg="bg"
			borderBottomWidth="thin"
		>
			<Show when="signed-in">
				<Flex flex="1" minW="0" justify="flex-start">
					<WorkspaceCombobox isMobile={true} />
				</Flex>
				{tableEnabled ? (
					// Hidden, not removed, off the board: the bar keeps its layout.
					<Box
						flex="none"
						visibility={appView === "kanban" ? undefined : "hidden"}
					>
						<BoardViewSwitch
							current={boardView === "table" ? "table" : "board"}
						/>
					</Box>
				) : null}
				<Box flex="none">
					<NotificationBell isMobile />
				</Box>
			</Show>
		</Flex>
	);
}
