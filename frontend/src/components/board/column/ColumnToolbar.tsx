import { Stack } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Maximize2, Minimize2, Plus } from "lucide-react";
import { translations } from "@/i18n/translations";
import { useOpenNewItem } from "@/utils/hooks/useOpenNewItem";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { useBoardMultiselect, useBoardSettings } from "../BoardSettings";
import type { BoardFocusControl } from "../useBoardFocus";
import { ColumnIconButton } from "./ColumnIconButton";
import { SelectAllButton } from "./SelectAllButton";

interface ColumnToolbarProps {
	boardId: string;
	boardColor: string;
	/** The focus button. Without it the button is hidden. */
	focus: BoardFocusControl | undefined;
}

/** The buttons above a column's cards. */
export function ColumnToolbar({
	boardId,
	boardColor,
	focus,
}: ColumnToolbarProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].itemContainer;
	const openNewItem = useOpenNewItem();
	const { canEditItems } = useBoardSettings();
	const multiselect = useBoardMultiselect();

	return (
		<Stack
			mb={2}
			direction="row"
			w="full"
			justify="end"
			gap={1}
			flexWrap="wrap"
		>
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
