import type {
	DraggableProvided,
	DraggableStateSnapshot,
} from "@hello-pangea/dnd";
import { Draggable } from "@hello-pangea/dnd";
import { useSetAtom } from "jotai";
import type { Item } from "@/lib/types/item";
import { useBoardSettings } from "../BoardSettings";
import type { CardInteraction } from "../state/cardInteraction";
import { noteGrabPointerAtom, useIsItemInDrag } from "../state/itemDrag";
import { KanbanCardContent } from "./KanbanCardContent";
import { KanbanCardFrame } from "./KanbanCardFrame";
import { useCardSelection } from "./useCardSelection";
import { rememberGrabPoint, useLandingSlide } from "./useDragMorph";

const CARD_CURSOR: Record<CardInteraction, string> = {
	select: "pointer",
	drag: "grab",
	static: "default",
};

interface KanbanCardProps {
	item: Item;
	index: number;
	color: string;
	/** The same for every card (see useCardInteraction). */
	interaction: CardInteraction;
	striped: boolean;
}

/** One card on a board, which can be dragged. */
export function KanbanCard(props: KanbanCardProps) {
	return (
		<Draggable
			draggableId={props.item.id}
			index={props.index}
			isDragDisabled={props.interaction === "static"}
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
	item,
	color,
	interaction,
	striped,
}: KanbanListCardProps) {
	const { cardDensity } = useBoardSettings();
	const selection = useCardSelection(item.id);
	const isInDrag = useIsItemInDrag(item.id);
	const noteGrabPointer = useSetAtom(noteGrabPointerAtom);
	const landingRef = useLandingSlide(item.id);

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
			// It goes where the dragged card is dropped.
			faded={isInDrag && !snapshot.isDragging}
			onPointerDown={(event) => {
				rememberGrabPoint(event);
				noteGrabPointer(event.pointerType);
			}}
			onClick={(event) => {
				// The library cancels the click that ends a drag.
				if (!event.defaultPrevented) selection?.toggle();
			}}
		>
			<KanbanCardContent item={item} color={color} selection={selection} />
		</KanbanCardFrame>
	);
}
