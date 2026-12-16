import {
	Badge,
	Button,
	Heading,
	IconButton,
	Input,
	Presence,
	Separator,
	Stack,
	Text,
} from "@chakra-ui/react";
import { Box } from "@chakra-ui/react/box";
import type {
	DroppableProvided,
	DroppableStateSnapshot,
} from "@hello-pangea/dnd";
import { useAtomValue } from "jotai/react";
import {
	ListChecks,
	ListX,
	Maximize2,
	Minimize2,
	Plus,
	Search,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { translations } from "@/i18n/translations";
import { useOpenNewItem } from "@/utils/hooks/useOpenNewItem";
import { LocaleAtom } from "@/utils/jotai/Locale";
import ItemContainer from "../../item/ItemContainer";
import { useBoardSettings } from "../BoardSettings";
import type { BoardFocusControl } from "../useBoardFocus";
import { useBoardColumn } from "./useBoardColumn";

interface KanbanColumnProps {
	boardId: string;
	snapshot: DroppableStateSnapshot;
	provided: DroppableProvided;
	/** The focus button. Without it the button is hidden. */
	focus: BoardFocusControl | undefined;
}

function DragPausedHint({ children }: { children: ReactNode }) {
	return (
		<Text
			border="solid"
			borderWidth="thin"
			rounded="lg"
			p="1"
			borderColor="border.warning/80"
			fontSize="xs"
			color="fg.muted"
			lineHeight="moderate"
		>
			{children}
		</Text>
	);
}

/** A single kanban board column with header and draggable items */
export function KanbanColumn({
	boardId,
	snapshot,
	provided,
	focus,
}: KanbanColumnProps) {
	const locale = useAtomValue(LocaleAtom);
	const tItemContainer = translations[locale].itemContainer;
	const tItem = translations[locale].item;
	const openNewItem = useOpenNewItem();
	const { showItemCount, showBoardDescription } = useBoardSettings();
	const {
		board,
		color: boardColor,
		canAddItems,
		search,
		visibleCount,
		selectAll,
		isDragActive,
		muted,
		hints,
	} = useBoardColumn(boardId);

	const searchInputRef = useRef<HTMLInputElement | null>(null);
	useEffect(() => {
		if (!search.isOpen) return;
		queueMicrotask(() => searchInputRef.current?.focus());
	}, [search.isOpen]);

	return (
		<Box
			borderWidth="1px"
			rounded="lg"
			borderStyle="solid"
			borderColor={snapshot.isDraggingOver ? boardColor : `${boardColor}60`}
			overflow="hidden"
			p={1}
			opacity={muted ? 0.45 : 1}
			// Instant opacity/border avoids board flash on drag start/end (esp. mobile).
			_hover={
				isDragActive
					? undefined
					: {
							borderColor: boardColor,
						}
			}
		>
			<Heading
				as="h3"
				w="full"
				mt={2}
				mb={showBoardDescription && board?.description ? 1 : 2}
				textAlign="start"
				fontSize="clamp(1.25rem, 1.053rem + 0.789vw, 2rem)"
				fontWeight="semibold"
				color="fg"
				display="flex"
				alignItems="center"
				gap="2"
			>
				<Box as="span" minW="0">
					{board?.name ?? ""}
				</Box>
			</Heading>
			<Presence
				present={showBoardDescription && !!board?.description}
				lazyMount
				unmountOnExit
			>
				<Text
					fontSize="clamp(0.8125rem, 0.7822rem + 0.0971vw, 0.9375rem)"
					color="fg.muted"
					mb={2}
					lineClamp={2}
				>
					{board?.description}
				</Text>
			</Presence>

			<Separator color={boardColor} mb={3} />

			<Presence present={showItemCount} lazyMount unmountOnExit>
				<Badge
					float={"right"}
					mb={"2"}
					variant="subtle"
					size="md"
					fontVariantNumeric="tabular-nums"
					color="fg.muted"
					title={tItemContainer.itemCountBadgeTitle}
				>
					{visibleCount}
				</Badge>
			</Presence>

			<Stack
				mb={2}
				direction="row"
				w="full"
				justify="end"
				gap={1}
				flexWrap="wrap"
			>
				<Presence present={hints.searchBlocksDrop} lazyMount unmountOnExit>
					<Badge variant="subtle" colorPalette="orange" size="md">
						{tItemContainer.searchBlocksDropBadge}
					</Badge>
				</Presence>
				{selectAll ? (
					<Button
						variant="outline"
						size={{ mdDown: "sm", md: "md", xl: "lg" }}
						disabled={selectAll.disabled}
						borderColor={selectAll.allSelected ? boardColor : undefined}
						color={selectAll.allSelected ? boardColor : undefined}
						bg={
							selectAll.allSelected && boardColor
								? `${boardColor}15`
								: undefined
						}
						onClick={selectAll.toggle}
					>
						{selectAll.allSelected ? <ListX /> : <ListChecks />}
						{selectAll.allSelected
							? tItem.multiselect.deselectAll
							: tItem.multiselect.selectAll}
					</Button>
				) : (
					canAddItems && (
						<IconButton
							variant="outline"
							aria-label={tItemContainer.addNewItemButtonAria}
							size={{ mdDown: "sm", md: "md", xl: "lg" }}
							onClick={() => openNewItem(boardId)}
						>
							<Plus />
						</IconButton>
					)
				)}

				<IconButton
					variant="outline"
					aria-label={
						search.isOpen
							? tItemContainer.searchItemsExitAria
							: tItemContainer.searchItemsEnterAria
					}
					size={{ mdDown: "sm", md: "md", xl: "lg" }}
					borderColor={search.isOpen ? boardColor : undefined}
					color={search.isOpen ? boardColor : undefined}
					bg={search.isOpen && boardColor ? `${boardColor}15` : undefined}
					onClick={search.isOpen ? search.close : search.open}
				>
					<Search />
				</IconButton>

				{focus ? (
					<IconButton
						variant="outline"
						aria-label={
							focus.isFocused
								? tItemContainer.exitFocusBoardAria
								: tItemContainer.focusBoardAria
						}
						aria-pressed={focus.isFocused}
						size={{ mdDown: "sm", md: "md", xl: "lg" }}
						borderColor={focus.isFocused ? boardColor : undefined}
						color={focus.isFocused ? boardColor : undefined}
						bg={focus.isFocused && boardColor ? `${boardColor}15` : undefined}
						onClick={focus.toggle}
					>
						{focus.isFocused ? <Minimize2 /> : <Maximize2 />}
					</IconButton>
				) : null}
			</Stack>

			<Presence
				animationName={{ _open: "fade-in", _closed: "fade-out" }}
				animationDuration="moderate"
				present={hints.dragPaused}
				lazyMount
				unmountOnExit
			>
				<Box px={1} mb={2} transformOrigin="top center">
					<DragPausedHint>
						{tItemContainer.searchPanelDragPausedHint}
					</DragPausedHint>
				</Box>
			</Presence>

			<Presence
				animationName={{ _open: "fade-in", _closed: "fade-out" }}
				animationDuration="moderate"
				present={search.isOpen}
				lazyMount
				unmountOnExit
			>
				<Box px={1} mb={2} transformOrigin="top center">
					<Input
						ref={searchInputRef}
						size={{ mdDown: "sm", md: "md", xl: "md" }}
						placeholder={tItemContainer.itemSearchPlaceholder}
						value={search.query}
						onChange={(e) => search.setQuery(e.target.value)}
					/>
				</Box>
			</Presence>

			<ItemContainer
				snapshot={snapshot}
				provided={provided}
				boardId={boardId}
			/>
		</Box>
	);
}
