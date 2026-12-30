import {
	Badge,
	Flex,
	Heading,
	Icon,
	Separator,
	Stack,
	Text,
	useBreakpointValue,
} from "@chakra-ui/react";
import { Box } from "@chakra-ui/react/box";
import type {
	DraggableProvided,
	DraggableStateSnapshot,
} from "@hello-pangea/dnd";
import { DragDropContext, Draggable, Droppable } from "@hello-pangea/dnd";
import { useAtomValue } from "jotai";
import { GripVertical } from "lucide-react";
import {
	AUTO_MAX_BOARDS_PER_ROW,
	arrangeBoards,
} from "@/components/board/boardLayout";
import { translations } from "@/i18n/translations";
import { useDropFinish } from "@/lib/hooks/useDropFinish";
import type { BoardSummary } from "@/lib/types/board";
import type { UserWorkspaceSettings } from "@/lib/types/userWorkspaceSettings";
import type {
	CardDensity,
	WorkspacePreferences,
} from "@/lib/types/workspaceSettings";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { type BoardMove, rowDroppableId, toBoardMove } from "./boardMove";
import { ExampleCards } from "./ExampleCards";

/** Chakra's gray, for a board without a colour. */
const NO_COLOR = "#71717a";

interface LayoutPreviewProps {
	boards: Array<BoardSummary>;
	preferences: WorkspacePreferences;
	view: UserWorkspaceSettings;
	readOnly: boolean;
	/** The board whose move is being saved. The others wait for it. */
	savingBoardId: string | null;
	/** Has to change `boards` before it returns, or the drop snaps back first. */
	onMove: (move: BoardMove) => void;
}

/**
 * The board page in small: the workspace's boards in the rows its settings give
 * them (KanbanBoard), dragged into the order they show in.
 */
export function LayoutPreview({
	boards,
	preferences,
	view,
	readOnly,
	savingBoardId,
	onMove,
}: LayoutPreviewProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.board.layout;
	const canReorder = !readOnly && boards.length > 1;

	const breakpointCap =
		useBreakpointValue(AUTO_MAX_BOARDS_PER_ROW, { ssr: false }) ?? 1;
	// Phones show one board per row whatever the settings are, which would leave
	// nothing to preview.
	const isPhone = breakpointCap <= 1;
	const boardIds = boards.map((board) => board.id);
	const { perRow, rows } = arrangeBoards(boardIds, {
		layout: preferences.columnLayout,
		wrap: preferences.wrapColumns,
		breakpointCap: isPhone ? AUTO_MAX_BOARDS_PER_ROW.lg : breakpointCap,
		focusedId: undefined,
	});

	return (
		<Stack gap="2">
			{isPhone && (
				<Text color="fg.muted" fontSize="xs">
					{t.phoneNote}
				</Text>
			)}
			<DragDropContext
				dragHandleUsageInstructions={t.dragInstructions}
				onDragEnd={(drop) => {
					// Not perRow: a row that scrolls has more boards than fit.
					const move = toBoardMove(drop, boardIds, rows[0].ids.length);
					if (move !== null) onMove(move);
				}}
			>
				{/* The screen. Shorter than the settings page, because a drag scrolls
				    this box but not the page around it. */}
				<Box
					w="full"
					maxW="800px"
					maxH="min(34rem, 60dvh)"
					overflow="auto"
					p="1"
					borderWidth="1px"
					rounded="lg"
					bg="bg.subtle"
				>
					{/* Wide enough for four boards side by side. */}
					<Box minW="35rem">
						{rows.map((row, rowIndex) => (
							// A list per row: the library can't drag in one that wraps.
							<PreviewRow
								key={rowDroppableId(rowIndex)}
								droppableId={rowDroppableId(rowIndex)}
								boards={boards.slice(
									rowIndex * perRow,
									rowIndex * perRow + row.ids.length,
								)}
								perRow={perRow}
								density={preferences.cardDensity}
								view={view}
								canReorder={canReorder}
								savingBoardId={savingBoardId}
							/>
						))}
					</Box>
				</Box>
			</DragDropContext>
		</Stack>
	);
}

function PreviewRow({
	droppableId,
	boards,
	perRow,
	density,
	view,
	canReorder,
	savingBoardId,
}: {
	droppableId: string;
	boards: Array<BoardSummary>;
	/** Boards that fit on screen; a row with more is wider and scrolls. */
	perRow: number;
	density: CardDensity;
	view: UserWorkspaceSettings;
	canReorder: boolean;
	savingBoardId: string | null;
}) {
	const slots = Math.max(boards.length, perRow);

	return (
		<Droppable droppableId={droppableId} direction="horizontal">
			{(provided) => (
				<Flex
					ref={provided.innerRef}
					{...provided.droppableProps}
					w={`${(slots / perRow) * 100}%`}
					// Clips the board that a dragged one pushes out of a full row.
					// Not hidden or auto, which would make the row a scroll container.
					overflow="clip"
					// Room for the boards' focus rings.
					py="1"
				>
					{boards.map((board, index) => (
						<Draggable
							key={board.id}
							draggableId={board.id}
							index={index}
							// Never the board just dropped: the library finds it by its
							// drag handle to put the keyboard focus back on it. Moving
							// it again is safe, since only its last spot counts.
							isDragDisabled={
								!canReorder ||
								(savingBoardId !== null && savingBoardId !== board.id)
							}
						>
							{(provided, snapshot) => (
								<BoardTile
									board={board}
									width={`${100 / slots}%`}
									density={density}
									view={view}
									canReorder={canReorder}
									provided={provided}
									snapshot={snapshot}
								/>
							)}
						</Draggable>
					))}
					{provided.placeholder}
				</Flex>
			)}
		</Droppable>
	);
}

/** One board, looking like its column on the board page (KanbanColumn). */
function BoardTile({
	board,
	width,
	density,
	view,
	canReorder,
	provided,
	snapshot,
}: {
	board: BoardSummary;
	/** Its share of the row, with the space around it. */
	width: string;
	density: CardDensity;
	view: UserWorkspaceSettings;
	canReorder: boolean;
	provided: DraggableProvided;
	snapshot: DraggableStateSnapshot;
}) {
	useDropFinish(provided, snapshot);
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.board.layout;
	const { itemCountBadgeTitle } = translations[locale].itemContainer;
	const color = board.boardColor?.hexCode ?? NO_COLOR;
	const isLifted = snapshot.isDragging && !snapshot.isDropAnimating;

	return (
		<Box
			ref={provided.innerRef}
			{...provided.draggableProps}
			{...provided.dragHandleProps}
			// Also while dragging is off for another board's move, so a focused
			// board keeps the focus.
			tabIndex={canReorder ? 0 : undefined}
			aria-label={canReorder ? t.reorderBoard(board.name) : undefined}
			// Never set transform/transition here: @hello-pangea/dnd owns those.
			// Spaced with margins, since it doesn't count a flex gap.
			mx="1"
			flex={`0 0 calc(${width} - var(--chakra-spacing-2))`}
			minW="0"
			p="1"
			bg="bg.panel"
			borderWidth="1px"
			rounded="lg"
			borderColor={snapshot.isDragging ? color : `${color}60`}
			boxShadow={isLifted ? `0 6px 20px ${color}30` : undefined}
			cursor={canReorder ? "grab" : undefined}
			userSelect="none"
			_hover={{ borderColor: color }}
			_focusVisible={{
				outline: "2px solid",
				outlineColor: "colorPalette.focusRing",
				outlineOffset: "1px",
			}}
		>
			<Heading
				as="h3"
				size="sm"
				fontWeight="semibold"
				px="1"
				my="1.5"
				display="flex"
				alignItems="center"
				gap="1"
			>
				{canReorder && (
					<Icon size="sm" color="fg.muted" flexShrink={0}>
						<GripVertical />
					</Icon>
				)}
				<Box as="span" minW="0" overflowWrap="anywhere">
					{board.name}
				</Box>
			</Heading>
			{view.showBoardDescriptions && board.description && (
				<Text px="1" mb="1.5" fontSize="xs" color="fg.muted" lineClamp={2}>
					{board.description}
				</Text>
			)}
			<Separator borderColor={color} mb="3" />
			{view.showItemCount && (
				<Flex justify="flex-end" mb="2">
					<Badge
						variant="subtle"
						size="sm"
						fontVariantNumeric="tabular-nums"
						color="fg.muted"
						title={itemCountBadgeTitle}
					>
						{board.itemCount}
					</Badge>
				</Flex>
			)}
			{/* The list's negative margins reach the board's edge, as on the board
			    page, where the column's round corners clip the cards too. */}
			<Box overflow="hidden" mx="-1" px="1" roundedBottom="lg">
				<ExampleCards
					color={color}
					density={density}
					striped={view.stripedBoards}
				/>
			</Box>
		</Box>
	);
}
