import { Badge, Presence, Stack } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Maximize2, Minimize2, Plus, Search } from "lucide-react";
import { translations } from "@/i18n/translations";
import { useOpenNewItem } from "@/utils/hooks/useOpenNewItem";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { useBoardMultiselect, useBoardSettings } from "../BoardSettings";
import { useBoardSearch } from "../state/boardSearch";
import type { BoardFocusControl } from "../useBoardFocus";
import { ColumnIconButton } from "./ColumnIconButton";
import { SelectAllButton } from "./SelectAllButton";

interface ColumnToolbarProps {
	boardId: string;
	boardColor: string;
	/** The focus button. Without it the button is hidden. */
	focus: BoardFocusControl | undefined;
	/** A card is being dragged, and this board doesn't take it. */
	isDropBlocked: boolean;
}

/** The buttons above a column's cards. */
export function ColumnToolbar({
	boardId,
	boardColor,
	focus,
	isDropBlocked,
}: ColumnToolbarProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].itemContainer;
	const openNewItem = useOpenNewItem();
	const { canEditItems } = useBoardSettings();
	const multiselect = useBoardMultiselect();
	const search = useBoardSearch(boardId);

	return (
		<Stack
			mb={2}
			direction="row"
			w="full"
			justify="end"
			gap={1}
			flexWrap="wrap"
		>
			<Presence present={isDropBlocked} lazyMount unmountOnExit>
				<Badge variant="subtle" colorPalette="orange" size="md">
					{t.searchBlocksDropBadge}
				</Badge>
			</Presence>

			{multiselect && (
				<SelectAllButton boardId={boardId} boardColor={boardColor} />
			)}
			{canEditItems && !multiselect && (
				<ColumnIconButton
					aria-label={t.addNewItemButtonAria}
					boardColor={boardColor}
					onClick={() => openNewItem(boardId)}
				>
					<Plus />
				</ColumnIconButton>
			)}

			<ColumnIconButton
				aria-label={
					search.isOpen ? t.searchItemsExitAria : t.searchItemsEnterAria
				}
				boardColor={boardColor}
				isActive={search.isOpen}
				onClick={search.isOpen ? search.close : search.open}
			>
				<Search />
			</ColumnIconButton>

			{focus && (
				<ColumnIconButton
					aria-label={focus.isFocused ? t.exitFocusBoardAria : t.focusBoardAria}
					aria-pressed={focus.isFocused}
					boardColor={boardColor}
					isActive={focus.isFocused}
					onClick={focus.toggle}
				>
					{focus.isFocused ? <Minimize2 /> : <Maximize2 />}
				</ColumnIconButton>
			)}
		</Stack>
	);
}
