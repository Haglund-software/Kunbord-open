import { Button } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { ListChecks, ListX } from "lucide-react";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { activeButtonTint, COLUMN_BUTTON_SIZE } from "./columnButtonStyles";
import { useSelectAll } from "./useSelectAll";

interface SelectAllButtonProps {
	boardId: string;
	boardColor: string;
}

/** Selects every card a column shows, or none of them. */
export function SelectAllButton({ boardId, boardColor }: SelectAllButtonProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.multiselect;
	const { isEmpty, allSelected, toggle } = useSelectAll(boardId);

	return (
		<Button
			variant="outline"
			size={COLUMN_BUTTON_SIZE}
			disabled={isEmpty}
			onClick={toggle}
			{...activeButtonTint(allSelected, boardColor)}
		>
			{allSelected ? <ListX /> : <ListChecks />}
			{allSelected ? t.deselectAll : t.selectAll}
		</Button>
	);
}
