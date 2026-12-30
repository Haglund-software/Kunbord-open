import { mergeRefs } from "@chakra-ui/react";
import { Badge } from "@chakra-ui/react/badge";
import { Box } from "@chakra-ui/react/box";
import { Float } from "@chakra-ui/react/float";
import type {
	DraggableProvided,
	DraggableStateSnapshot,
} from "@hello-pangea/dnd";
import type {
	CSSProperties,
	MouseEvent,
	PointerEvent,
	ReactNode,
	Ref,
} from "react";
import { useDropFinish } from "@/lib/hooks/useDropFinish";
import type { CardDensity } from "@/lib/types/workspaceSettings";
import { useItemDragCount } from "../state/itemDrag";
import { CARD_DENSITY_STYLES, restingCardBg } from "./cardStyles";

/**
 * The dragged card's lifted look. card-lift (app.css) animates it in from the
 * resting look when the drag starts; it settles back during the drop.
 */
const LIFT_TRANSFORM = "scale(1.03) rotate(1.5deg)";
const LIFT_ANIMATION = "card-lift 20ms cubic-bezier(0.2, 0, 0, 1)";

interface KanbanCardFrameProps {
	provided: DraggableProvided;
	snapshot: DraggableStateSnapshot;
	/** The li's style: the library's, or for the drag preview, useDragMorph's. */
	style: CSSProperties | undefined;
	/** Put on the li along with the library's ref. */
	cardRef?: Ref<HTMLElement>;
	cardDensity: CardDensity;
	color: string;
	/** Every other card in the list. */
	striped: boolean;
	cursor: string;
	/** In the list still, while a drag of another card moves it too. */
	faded?: boolean;
	onClick?: (event: MouseEvent<HTMLElement>) => void;
	onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
	children: ReactNode;
}

/** A card's look, for the card in the list and its drag preview alike. */
export function KanbanCardFrame({
	provided,
	snapshot,
	style,
	cardRef,
	cardDensity,
	color,
	striped,
	cursor,
	faded = false,
	onClick,
	onPointerDown,
	children,
}: KanbanCardFrameProps) {
	useDropFinish(provided, snapshot);
	const density = CARD_DENSITY_STYLES[cardDensity];
	const { isDragging, isDropAnimating, dropAnimation } = snapshot;
	// Lifted while dragged, and settling back in the drop's own time.
	const isLifted = isDragging && !isDropAnimating;
	const settle =
		isDragging && dropAnimation
			? `${dropAnimation.duration}s ${dropAnimation.curve}`
			: undefined;
	const restingBg = restingCardBg(color, striped);
	const liftedBg = striped ? `${color}10` : `${color}25`;
	const restingOpacity = faded ? 0.5 : 1;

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
				minH="14"
				rounded="md"
				bg={isLifted ? liftedBg : restingBg}
				// Where card-lift starts from.
				css={{ "--card-rest-bg": restingBg }}
				opacity={isLifted ? 0.85 : restingOpacity}
				boxShadow={isLifted ? `0 6px 20px ${color}30` : "none"}
				// On this inner box, never the li: the library owns the li's transform.
				transform={isLifted ? LIFT_TRANSFORM : undefined}
				animation={isDragging ? LIFT_ANIMATION : undefined}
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
					isDragging
						? undefined
						: {
								bg: `color-mix(in srgb, ${color} 16%, var(--chakra-colors-bg))`,
							}
				}
			>
				{children}
			</Box>
			{isDragging && <DragCountBadge />}
		</Box>
	);
}

/** On the dragged card: how many cards it moves, when others go with it. */
function DragCountBadge() {
	const count = useItemDragCount();
	if (count < 2) return null;

	return (
		// In the corner of the li, which is `position: fixed` during a drag.
		<Float placement="top-start" offset="0.5">
			<Badge
				variant="solid"
				rounded="full"
				minW="6"
				minH="6"
				justifyContent="center"
				boxShadow="sm"
			>
				{count}
			</Badge>
		</Float>
	);
}
