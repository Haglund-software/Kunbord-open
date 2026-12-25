import { mergeRefs } from "@chakra-ui/react";
import { Box } from "@chakra-ui/react/box";
import type {
	DraggableProvided,
	DraggableStateSnapshot,
} from "@hello-pangea/dnd";
import type { CSSProperties, PointerEvent, ReactNode, Ref } from "react";
import { CardDensity } from "@/lib/types/workspaceSettings";

const CARD_DENSITY_STYLES = {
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
	onClick?: () => void;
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
	onClick,
	onPointerDown,
	children,
}: KanbanCardFrameProps) {
	const density = CARD_DENSITY_STYLES[cardDensity];
	const { isDragging, isDropAnimating, dropAnimation } = snapshot;
	// Lifted while dragged, and settling back in the drop's own time.
	const isLifted = isDragging && !isDropAnimating;
	const settle =
		isDragging && dropAnimation
			? `${dropAnimation.duration}s ${dropAnimation.curve}`
			: undefined;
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
				minH="14"
				rounded="md"
				bg={isLifted ? liftedBg : restingBg}
				// Where card-lift starts from.
				css={{ "--card-rest-bg": restingBg }}
				opacity={isLifted ? 0.85 : 1}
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
		</Box>
	);
}
