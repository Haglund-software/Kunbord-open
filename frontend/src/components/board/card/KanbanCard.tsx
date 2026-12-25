import type {
	DraggableProvided,
	DraggableStateSnapshot,
} from "@hello-pangea/dnd";
import { Draggable } from "@hello-pangea/dnd";
import { useSetAtom } from "jotai";
import type { Item } from "@/lib/types/item";
import {
	toggleItemSelectionAtom,
	useIsItemSelected,
} from "@/utils/jotai/Multiselect";
import { useBoardSettings } from "../BoardSettings";
import type { CardInteraction } from "../state/cardInteraction";
import { noteGrabPointerAtom } from "../state/itemDrag";
import { KanbanCardContent } from "./KanbanCardContent";
import { KanbanCardFrame } from "./KanbanCardFrame";
import { rememberGrabPoint, useLandingSlide } from "./useDragMorph";

const CARD_CURSOR: Record<CardInteraction, string> = {
	select: "pointer",
	paused: "not-allowed",
	drag: "grab",
	static: "default",
};

interface KanbanCardProps {
	boardId: string;
	item: Item;
	index: number;
	color: string;
	/** The same for every card on the board (see useCardInteraction). */
	interaction: CardInteraction;
	striped: boolean;
}

/** One card on a board, which can be dragged. */
export function KanbanCard(props: KanbanCardProps) {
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

interface KanbanListCardProps extends KanbanCardProps {
	provided: DraggableProvided;
	snapshot: DraggableStateSnapshot;
}

/**
 * The card in the list. A mouse drags its preview (KanbanCardPreview): this
 * renders nothing meanwhile, and mounts again where the card lands. A touch
 * drag moves this card itself (see useIsTouchGrab).
 */
function KanbanListCard({
	provided,
	snapshot,
	boardId,
	item,
	color,
	interaction,
	striped,
}: KanbanListCardProps) {
	const { cardDensity } = useBoardSettings();
	const isChecked = useIsItemSelected(boardId, item.id);
	const toggleSelection = useSetAtom(toggleItemSelectionAtom);
	const noteGrabPointer = useSetAtom(noteGrabPointerAtom);
	const landingRef = useLandingSlide(item.id);

	const toggle = () => toggleSelection(boardId, item.id);
	const selection =
		interaction === "select" ? { isChecked, toggle } : undefined;

	return (
		<KanbanCardFrame
			provided={provided}
			snapshot={snapshot}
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
		>
			<KanbanCardContent item={item} color={color} selection={selection} />
		</KanbanCardFrame>
	);
}
