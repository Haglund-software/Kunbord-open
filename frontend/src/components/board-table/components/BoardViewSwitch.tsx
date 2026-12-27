import { Button, HStack } from "@chakra-ui/react";
import { useAtomValue, useSetAtom } from "jotai";
import { SquareKanban, Table2 } from "lucide-react";
import { startTransition } from "react";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";
import type { BoardViewMode } from "@/utils/jotai/PrivateBoards";
import { boardViewModeAtom } from "@/utils/jotai/PrivateBoards";

/** In-page Board | Table switch. Only rendered in a workspace where the user turned it on. */
export function BoardViewSwitch({ current }: { current: BoardViewMode }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.nav;
	const setBoardViewMode = useSetAtom(boardViewModeAtom);

	const select = (mode: BoardViewMode) => {
		startTransition(() => setBoardViewMode(mode));
	};

	return (
		<HStack
			role="group"
			aria-label={t.boardLayoutSwitcherAria}
			gap="0"
			flex="none"
			minW="max-content"
			borderWidth="1px"
			borderColor="border"
			rounded="md"
			overflow="hidden"
		>
			<Button
				variant={current === "board" ? "subtle" : "ghost"}
				size="sm"
				rounded="none"
				px="2"
				aria-pressed={current === "board"}
				onClick={() => select("board")}
			>
				<SquareKanban />
				{t.viewBoard}
			</Button>
			<Button
				variant={current === "table" ? "subtle" : "ghost"}
				size="sm"
				rounded="none"
				px="2"
				aria-pressed={current === "table"}
				onClick={() => select("table")}
			>
				<Table2 />
				{t.viewTable}
			</Button>
		</HStack>
	);
}
