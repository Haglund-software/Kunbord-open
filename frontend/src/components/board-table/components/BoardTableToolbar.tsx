import {
	Button,
	CloseButton,
	Grid,
	Input,
	InputGroup,
	NativeSelect,
	Stack,
} from "@chakra-ui/react";
import { Plus, Search } from "lucide-react";
import type { Locale } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import type { Board } from "@/lib/types/board";
import type { BoardTableSort } from "../lib/boardTableList";
import { ALL_BOARDS, BOARD_TABLE_SORTS } from "../lib/boardTableList";

interface BoardTableToolbarProps {
	locale: Locale;
	boards: ReadonlyArray<Board>;
	search: string;
	onSearchChange: (value: string) => void;
	boardId: string;
	onBoardChange: (boardId: string) => void;
	sort: BoardTableSort;
	onSortChange: (sort: BoardTableSort) => void;
	/** Desktop only; on mobile the dock's Add button does this. */
	onNewItem?: () => void;
}

export function BoardTableToolbar({
	locale,
	boards,
	search,
	onSearchChange,
	boardId,
	onBoardChange,
	sort,
	onSortChange,
	onNewItem,
}: BoardTableToolbarProps) {
	const t = translations[locale].boardTable;
	const sortLabels: Record<BoardTableSort, string> = {
		board: t.sortBoard,
		name: t.sortName,
		priority: t.sortPriority,
	};

	return (
		<Stack direction={{ base: "column", lg: "row" }} gap="2">
			<InputGroup
				flex="1"
				maxW={{ lg: "sm" }}
				startElement={<Search size={16} />}
				endElement={
					search ? (
						<CloseButton
							size="xs"
							me="-2"
							aria-label={t.clearSearch}
							onClick={() => onSearchChange("")}
						/>
					) : undefined
				}
			>
				<Input
					size="sm"
					value={search}
					enterKeyHint="search"
					placeholder={t.searchPlaceholder}
					aria-label={t.searchPlaceholder}
					onChange={(event) => onSearchChange(event.currentTarget.value)}
				/>
			</InputGroup>

			<Grid
				templateColumns={{ base: "1fr 1fr", lg: "11rem 11rem auto" }}
				gap="2"
				ms={{ lg: "auto" }}
			>
				<NativeSelect.Root size="sm">
					<NativeSelect.Field
						aria-label={t.boardFilterLabel}
						value={boardId}
						onChange={(event) => onBoardChange(event.currentTarget.value)}
					>
						<option value={ALL_BOARDS}>{t.allBoards}</option>
						{boards.map((board) => (
							<option key={board.id} value={board.id}>
								{board.name}
							</option>
						))}
					</NativeSelect.Field>
					<NativeSelect.Indicator />
				</NativeSelect.Root>
				<NativeSelect.Root size="sm">
					<NativeSelect.Field
						aria-label={t.sortLabel}
						value={sort}
						onChange={(event) => {
							const { value } = event.currentTarget;
							const next = BOARD_TABLE_SORTS.find((option) => option === value);
							if (next) onSortChange(next);
						}}
					>
						{BOARD_TABLE_SORTS.map((value) => (
							<option key={value} value={value}>
								{sortLabels[value]}
							</option>
						))}
					</NativeSelect.Field>
					<NativeSelect.Indicator />
				</NativeSelect.Root>
				{onNewItem && (
					<Button size="sm" hideBelow="lg" onClick={onNewItem}>
						<Plus />
						{t.newItem}
					</Button>
				)}
			</Grid>
		</Stack>
	);
}
