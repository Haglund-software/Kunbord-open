import { Flex, Icon, mergeRefs, VStack } from "@chakra-ui/react";
import { Box } from "@chakra-ui/react/box";
import { Checkbox } from "@chakra-ui/react/checkbox";
import { Text } from "@chakra-ui/react/text";
import type {
	DraggableProvided,
	DraggableStateSnapshot,
	DroppableProvided,
	DroppableStateSnapshot,
} from "@hello-pangea/dnd";
import { Draggable } from "@hello-pangea/dnd";
import { useAtomValue, useSetAtom } from "jotai";
import { Archive } from "lucide-react";
import type { CSSProperties, PointerEvent, ReactNode, Ref } from "react";
import {
	useBoardMultiselect,
	useBoardSettings,
} from "@/components/board/BoardSettings";
import { useIsBoardSearchOpen } from "@/components/board/state/boardSearch";
import { noteGrabPointerAtom } from "@/components/board/state/itemDrag";
import { useVisibleItems } from "@/components/board/state/visibleItems";
import { ItemAssigneeChip } from "@/components/ui/board/AssigneePicker";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import { translations } from "@/i18n/translations";
import { useBoard } from "@/lib/hooks/boardsStore";
import type { Item } from "@/lib/types/item";
import { Priorities } from "@/lib/types/item";
import { CardDensity } from "@/lib/types/workspaceSettings";
import type { CardInteraction } from "@/lib/utils/boardDrop";
import { cardInteraction } from "@/lib/utils/boardDrop";
import { LocaleAtom } from "@/utils/jotai/Locale";
import {
	toggleItemSelectionAtom,
	useIsItemSelected,
} from "@/utils/jotai/Multiselect";
import { ColorDotChip, ItemPriorityChip } from "./ItemChips";
import { ItemMenu } from "./ItemMenu";
import {
	rememberGrabPoint,
	useDragMorph,
	useLandingSlide,
} from "./useDragMorph";

const ITEM_DENSITY_STYLES = {
	[CardDensity.Compact]: { mb: "1px", mt: 0, p: 2 },
	[CardDensity.Default]: { mb: 0.5, mt: 0, p: 3 },
	[CardDensity.Comfortable]: { mb: 0.5, mt: 0, p: 4 },
};

/**
 * The dragged card's lifted look. card-lift (app.css) animates it in from the
 * resting look when the drag starts; it settles back during the drop.
 */
const LIFT_TRANSFORM = "scale(1.03) rotate(1.5deg)";
const LIFT_ANIMATION = "card-lift 20ms cubic-bezier(0.2, 0, 0, 1)";

const CONTAINER_DENSITY_STYLES = {
	[CardDensity.Compact]: { p: 0, me: -2, ms: -2 },
	[CardDensity.Default]: { p: 0.5, me: -1, ms: -1 },
	[CardDensity.Comfortable]: { p: 2, me: 0, ms: 0 },
};

const CARD_CURSOR: Record<CardInteraction, string> = {
	select: "pointer",
	paused: "not-allowed",
	drag: "grab",
	static: "default",
};

/** A card's check box, while multiselect is on. */
interface CardSelection {
	isChecked: boolean;
	toggle: () => void;
}

interface KanbanItemBoxProps {
	provided: DraggableProvided;
	/** The li's style: the library's, or for the drag preview, useDragMorph's. */
	style: CSSProperties | undefined;
	/** Put on the li along with the library's ref. */
	cardRef?: Ref<HTMLElement>;
	cardDensity: CardDensity;
	color: string;
	/** Every other card in the list. */
	striped: boolean;
	cursor: string;
	onClick?: () => void;
	onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
	/**
	 * The dragged card's look (see dragLift). Left out for a card that isn't
	 * dragged.
	 */
	lift?: CardLift;
	children: ReactNode;
}

interface CardLift {
	isLifted: boolean;
	/** The drop's timing, while the card settles back in. */
	settle: string | undefined;
}

/** Lifted while dragged, and settling back in the drop's own time. */
function dragLift(snapshot: DraggableStateSnapshot): CardLift | undefined {
	if (!snapshot.isDragging) return undefined;
	const drop = snapshot.dropAnimation;
	return {
		isLifted: !snapshot.isDropAnimating,
		settle: drop ? `${drop.duration}s ${drop.curve}` : undefined,
	};
}

/** A card's look, for the card in the list and its drag preview alike. */
function KanbanItemBox({
	provided,
	style,
	cardRef,
	cardDensity,
	color,
	striped,
	cursor,
	onClick,
	onPointerDown,
	lift,
	children,
}: KanbanItemBoxProps) {
	const density = ITEM_DENSITY_STYLES[cardDensity];
	const isLifted = lift?.isLifted === true;
	const settle = lift?.settle;
	const restingBg = `color-mix(in srgb, ${color} ${striped ? 12 : 6}%, var(--chakra-colors-bg))`;
	const liftedBg = striped ? `${color}10` : `${color}25`;

	return (
		<Box
			as="li"
			ref={mergeRefs(provided.innerRef, cardRef)}
			{...provided.draggableProps}
			{...provided.dragHandleProps}
			// Never set transform/transition as props here: @hello-pangea/dnd owns
			// those for positioning and drop end, and useDragMorph only adds to
			// them.
			style={style}
			onPointerDown={onPointerDown}
			// Margins only on the measured node.
			mt={density.mt}
			mb={density.mb}
			listStyleType="none"
			onClick={onClick}
			userSelect="none"
			cursor={cursor}
		>
			<Box
				p={density.p}
				minH={"14"}
				rounded="md"
				bg={isLifted ? liftedBg : restingBg}
				// Where card-lift starts from.
				css={{ "--card-rest-bg": restingBg }}
				opacity={isLifted ? 0.85 : 1}
				boxShadow={isLifted ? `0 6px 20px ${color}30` : "none"}
				// On this inner box, never the li: the library owns the li's transform.
				transform={isLifted ? LIFT_TRANSFORM : undefined}
				animation={lift ? LIFT_ANIMATION : undefined}
				transition={
					settle
						? `background-color ${settle}, opacity ${settle}, box-shadow ${settle}, transform ${settle}`
						: undefined
				}
				// The library ends the drop on the first `transform` transitionend that
				// reaches the li, wherever it came from. Keep this box's own (and its
				// content's) from ending the drop early.
				onTransitionEnd={(event) => event.stopPropagation()}
				_hover={
					lift
						? undefined
						: {
								bg: `color-mix(in srgb, ${color} 16%, var(--chakra-colors-bg))`,
							}
				}
			>
				{children}
			</Box>
		</Box>
	);
}

interface KanbanItemProps {
	boardId: string;
	item: Item;
	index: number;
	color: string;
	/** The same for every card on the board (see cardInteraction). */
	interaction: CardInteraction;
	striped: boolean;
}

/** Individual draggable kanban item card */
function KanbanItem(props: KanbanItemProps) {
	return (
		<Draggable
			draggableId={props.item.id}
			index={props.index}
			isDragDisabled={props.interaction !== "drag"}
		>
			{(provided, snapshot) => (
				<KanbanListCard provided={provided} snapshot={snapshot} {...props} />
			)}
		</Draggable>
	);
}

/**
 * The card in the list. A mouse drags its preview (renderClone): this renders
 * nothing meanwhile, and mounts again where the card lands. A touch drag moves
 * this card itself (see useIsTouchGrab).
 */
function KanbanListCard({
	provided,
	snapshot,
	boardId,
	item,
	color,
	interaction,
	striped,
}: KanbanItemProps & {
	provided: DraggableProvided;
	snapshot: DraggableStateSnapshot;
}) {
	const { cardDensity } = useBoardSettings();
	const isChecked = useIsItemSelected(boardId, item.id);
	const toggleSelection = useSetAtom(toggleItemSelectionAtom);
	const noteGrabPointer = useSetAtom(noteGrabPointerAtom);
	const landingRef = useLandingSlide(item.id);

	const toggle = () => toggleSelection(boardId, item.id);
	const selection =
		interaction === "select" ? { isChecked, toggle } : undefined;

	return (
		<KanbanItemBox
			provided={provided}
			style={provided.draggableProps.style}
			cardRef={landingRef}
			cardDensity={cardDensity}
			color={color}
			striped={striped}
			cursor={CARD_CURSOR[interaction]}
			onPointerDown={(event) => {
				rememberGrabPoint(event);
				noteGrabPointer(event.pointerType);
			}}
			onClick={selection?.toggle}
			lift={dragLift(snapshot)}
		>
			<KanbanItemContent item={item} color={color} selection={selection} />
		</KanbanItemBox>
	);
}

/** What a card shows: shared by the card in the list and its drag preview. */
function KanbanItemContent({
	item,
	color,
	selection,
}: {
	item: Item;
	color: string;
	selection: CardSelection | undefined;
}) {
	const { categories, isSharedWorkspace, collaborators, collaboratorsPending } =
		useBoardSettings();
	const selectedCategory = categories.find((q) => q.id === item.categoryId);
	const selectedCategoryColor = STATIC_BOARD_COLORS.find(
		(c) => c.id === selectedCategory?.colorTagId,
	);
	const showPriority = item.priority !== Priorities.None;
	const showAssignee =
		isSharedWorkspace &&
		(item.assigneeUserId != null || item.assigneeIsFormer === true);

	return (
		<>
			{selection ? (
				<Box float={"right"} m={"1"}>
					<Checkbox.Root
						onClick={() => {
							selection.toggle();
						}}
						checked={selection.isChecked}
						size={"lg"}
						colorPalette={color}
						variant={"outline"}
					>
						<Checkbox.HiddenInput />
						<Checkbox.Control>
							<Checkbox.Indicator />
						</Checkbox.Control>
						<Checkbox.Label />
					</Checkbox.Root>
				</Box>
			) : (
				<ItemMenu
					boardId={item.boardId}
					itemId={item.id}
					categories={categories}
				/>
			)}
			<Text
				textWrap={"stable"}
				lineHeight={"tall"}
				fontWeight="medium"
				fontSize="clamp(0.8125rem, 0.7128rem + 0.3191vw, 1rem);"
			>
				{item.name}
			</Text>
			{item.description && (
				<Text
					color="fg/85"
					fontSize="clamp(0.75rem, 0.6503rem + 0.3191vw, 0.9375rem);"
					mt={1}
					lineHeight={"tall"}
					textWrap={"stable"}
				>
					{item.description}
				</Text>
			)}
			{(showPriority || selectedCategory || showAssignee) && (
				<Flex pt="2" mt={2} gap={1} wrap="wrap" align="center" w="full">
					{showPriority && <ItemPriorityChip itemPriority={item.priority} />}
					{selectedCategory && (
						<ColorDotChip
							name={selectedCategory.name}
							hexCode={selectedCategoryColor?.hexCode}
						/>
					)}
					{showAssignee && (
						<ItemAssigneeChip
							color={color}
							assigneeUserId={item.assigneeUserId}
							isFormer={item.assigneeIsFormer}
							collaborators={collaborators}
							accessPending={collaboratorsPending}
						/>
					)}
				</Flex>
			)}
		</>
	);
}

/**
 * The card under the pointer during a drag, rendered by the board's
 * `renderClone` into a portal. Unlike the card in the list, its height can
 * follow its content when it resizes to another board.
 */
export function KanbanItemClone({
	provided,
	snapshot,
	boardId,
	itemId,
}: {
	provided: DraggableProvided;
	snapshot: DraggableStateSnapshot;
	boardId: string;
	itemId: string;
}) {
	const board = useBoard(boardId);
	const item = board?.items.find((i) => i.id === itemId);
	const { cardDensity } = useBoardSettings();
	// Resized to the board under the pointer.
	const style = useDragMorph(provided, snapshot);
	const color = board?.boardColor.hexCode ?? "";

	return (
		<KanbanItemBox
			provided={provided}
			style={style}
			cardDensity={cardDensity}
			color={color}
			striped={false}
			cursor={CARD_CURSOR.drag}
			lift={dragLift(snapshot)}
		>
			{item ? (
				<KanbanItemContent item={item} color={color} selection={undefined} />
			) : null}
		</KanbanItemBox>
	);
}

function EmptyBoard() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].itemContainer;
	return (
		<VStack
			h={"sm"}
			py={10}
			px={4}
			gap={4}
			align="center"
			borderWidth="2px"
			borderStyle="dashed"
			borderColor="border.emphasized"
			rounded="lg"
			mx={2}
			mt={2}
			transition="border-color 0.2s ease"
			_hover={{ borderColor: "border.emphasized" }}
		>
			<Icon size="xl" color="fg/65">
				<Archive />
			</Icon>
			<VStack gap={1} textAlign="center">
				<Text fontWeight="semibold" fontSize="lg" color="fg/80">
					{t.emptyHeading}
				</Text>
				<Text fontSize="md" color="fg/75">
					{t.emptyBody}
				</Text>
			</VStack>
		</VStack>
	);
}

function SearchNoMatches() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].itemContainer;
	return (
		<VStack
			h={"sm"}
			py={10}
			px={4}
			gap={4}
			align="center"
			borderWidth="2px"
			borderStyle="dashed"
			borderColor="border.emphasized"
			rounded="lg"
			mx={2}
			mt={2}
			transition="border-color 0.2s ease"
			_hover={{ borderColor: "border.emphasized" }}
		>
			<Icon size="xl" color="fg/65">
				<Archive />
			</Icon>
			<VStack gap={1} textAlign="center">
				<Text fontWeight="semibold" fontSize="lg" color="fg/80">
					{t.searchNoMatchesHeading}
				</Text>
				<Text fontSize="md" color="fg/75">
					{t.searchNoMatchesBody}
				</Text>
			</VStack>
		</VStack>
	);
}

interface ItemContainerProps {
	boardId: string;
	provided: DroppableProvided;
	snapshot: DroppableStateSnapshot;
}
/** Renders a droppable list of draggable kanban items */
export default function ItemContainer({
	boardId,
	provided,
	snapshot,
}: ItemContainerProps) {
	const locale = useAtomValue(LocaleAtom);
	const tContainer = translations[locale].itemContainer;

	const board = useBoard(boardId);
	const visibleItems = useVisibleItems(boardId);
	const { canEditItems, cardDensity, stripedBoards } = useBoardSettings();
	const multiselect = useBoardMultiselect();
	const searchOpen = useIsBoardSearchOpen(boardId);
	const interaction = cardInteraction({
		multiselect,
		searchOpen,
		canEditItems,
	});
	const boardColor = board?.boardColor.hexCode ?? "";

	const hasNoItemsInBoard = (board?.items.length ?? 0) === 0;
	const isEmpty = board && hasNoItemsInBoard;
	// The board's search filters out every card.
	const isSearchNoMatches =
		board && !hasNoItemsInBoard && visibleItems.length === 0;

	return (
		<Box
			ref={provided.innerRef}
			{...provided.droppableProps}
			rounded="md"
			{...CONTAINER_DENSITY_STYLES[cardDensity]}
			minH="calc(100dvh - 12rem)"
			h={"full"}
			// Instant bg avoids a flash when isDraggingOver clears on drop (esp. mobile).
			bg={snapshot.isDraggingOver && boardColor ? `${boardColor}10` : undefined}
			css={{
				"& li": {
					listStyle: "none",
				},
			}}
		>
			{!board && (
				<Box color="red.500" fontSize="lg" textAlign="center" py={8}>
					{tContainer.boardNotFound}
				</Box>
			)}

			{isEmpty && (
				<Box listStyleType="none">
					<EmptyBoard />
				</Box>
			)}
			{isSearchNoMatches && (
				<Box listStyleType="none">
					<SearchNoMatches />
				</Box>
			)}
			{board &&
				visibleItems.map((item, index) => (
					<KanbanItem
						key={item.id}
						boardId={boardId}
						item={item}
						index={index}
						color={boardColor}
						interaction={interaction}
						// From the index, not the DOM position: the dragged card's li
						// leaves the list while its drag preview is shown.
						striped={stripedBoards && index % 2 === 1}
					/>
				))}

			<Box listStyleType="none" aria-hidden="true">
				{provided.placeholder}
			</Box>
		</Box>
	);
}
