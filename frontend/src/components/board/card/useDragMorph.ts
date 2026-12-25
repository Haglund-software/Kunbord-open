import type {
	DraggableProvided,
	DraggableStateSnapshot,
	DraggableStyle,
	DraggingStyle,
} from "@hello-pangea/dnd";
import {
	type CSSProperties,
	type PointerEvent,
	type RefObject,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

/** The library's "out of the way" curve, so the resize matches its motion. */
const CURVE = "cubic-bezier(0.2, 0, 0, 1)";
const MORPH_TIMING = `50ms ${CURVE}`;
const LANDING_MS = 50;

// ─── Hand-offs between the card, its drag preview and where it lands ──────
// The preview (renderClone) only exists once the drag has started, and the card
// that lands is a new element in another list, so they meet here. One drag at a
// time, so module state is enough.

let grabRatio = 0.5;
const landingHeights = new Map<string, number>();

/** On the card in the list: where the pointer went down, as a share of its
 * width. */
export function rememberGrabPoint(event: PointerEvent<HTMLElement>) {
	const rect = event.currentTarget.getBoundingClientRect();
	if (rect.width <= 0) return;
	const ratio = (event.clientX - rect.left) / rect.width;
	grabRatio = Math.min(1, Math.max(0, ratio));
}

/** On the drag preview: the height the library uses for the gaps it opens. */
export function rememberLandingHeight(draggableId: string, height: number) {
	landingHeights.clear();
	landingHeights.set(draggableId, height);
}

/** On the card that lands: that height, once. */
export function takeLandingHeight(draggableId: string): number | undefined {
	const height = landingHeights.get(draggableId);
	landingHeights.delete(draggableId);
	return height;
}

// ─── Drag preview ─────────────────────────────────────────────────────────

function isDraggingStyle(style: DraggableStyle): style is DraggingStyle {
	return "position" in style && style.position === "fixed";
}

/**
 * The library's style for a drag preview, resized to the board under the
 * pointer.
 *
 * @hello-pangea/dnd measures the card once at drag start and keeps that size
 * until release. This swaps in `targetWidth` (the board under the pointer) and
 * lets the height follow the content. `left` shifts so the grabbed point stays
 * under the pointer; during the drop it goes back to the original, since the
 * library's drop transform aims for the slot from there.
 */
export function getDragMorphStyle(
	style: DraggableStyle | undefined,
	snapshot: DraggableStateSnapshot,
	targetWidth: number | undefined,
	ratio: number,
): CSSProperties | undefined {
	if (style === undefined || !snapshot.isDragging || !isDraggingStyle(style)) {
		return style;
	}

	const drop = snapshot.dropAnimation;
	const timing = drop ? `${drop.duration}s ${drop.curve}` : MORPH_TIMING;
	const width =
		targetWidth !== undefined && Math.abs(targetWidth - style.width) >= 1
			? targetWidth
			: style.width;
	// Keyboard drags (SNAP) have no pointer to stay under.
	const anchor = drop || snapshot.mode === "SNAP" ? 0 : ratio;

	return {
		...style,
		width,
		// The gaps keep the drag-start height; the preview shows the real card.
		height: "auto",
		left: style.left + anchor * (style.width - width),
		// Always listed while dragging, so going back to the start size animates
		// too.
		transition: `${style.transition}, width ${timing}, left ${timing}`,
	};
}

/** Content width of a board's item list: the width a card gets in it. */
function measureListWidth(
	contextId: string,
	droppableId: string,
): number | undefined {
	const list = document.querySelector<HTMLElement>(
		`[data-rfd-droppable-context-id="${CSS.escape(contextId)}"][data-rfd-droppable-id="${CSS.escape(droppableId)}"]`,
	);
	if (list === null) return undefined;
	const css = getComputedStyle(list);
	return (
		list.clientWidth -
		Number.parseFloat(css.paddingLeft) -
		Number.parseFloat(css.paddingRight)
	);
}

/**
 * Style for the drag preview rendered by `renderClone`: resized to the board
 * under the pointer, and to the destination board while it drops. Cards in the
 * list get the library's style back untouched.
 */
export function useDragMorph(
	provided: DraggableProvided,
	snapshot: DraggableStateSnapshot,
): CSSProperties | undefined {
	const [ratio, setRatio] = useState(0.5);
	const [targetWidth, setTargetWidth] = useState<number | undefined>();
	const style = provided.draggableProps.style;
	const contextId = provided.draggableProps["data-rfd-draggable-context-id"];
	const draggableId = provided.draggableProps["data-rfd-draggable-id"];
	const { isClone, isDragging, draggingOver } = snapshot;
	const startHeight =
		isClone && style !== undefined && isDraggingStyle(style)
			? style.height
			: undefined;

	// The preview mounts as the drag starts.
	useLayoutEffect(() => {
		if (!isClone) return;
		setRatio(grabRatio);
	}, [isClone]);

	useLayoutEffect(() => {
		if (startHeight === undefined) return;
		rememberLandingHeight(draggableId, startHeight);
	}, [draggableId, startHeight]);

	// Board widths can't change mid-drag: the resize handles are off while an
	// item is dragged.
	useLayoutEffect(() => {
		setTargetWidth(
			isClone && isDragging && draggingOver !== null
				? measureListWidth(contextId, draggingOver)
				: undefined,
		);
	}, [isClone, isDragging, draggingOver, contextId]);

	return getDragMorphStyle(style, snapshot, targetWidth, ratio);
}

// ─── Landing ──────────────────────────────────────────────────────────────

function prefersNoMotion() {
	return (
		document.documentElement.hasAttribute("data-no-animations") ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/**
 * For the card in the list. The library opened the gap at the drag-start
 * height, so a card that lands taller or shorter would push the cards below it
 * in one jump. This starts the card's bottom margin at the gap and slides it to
 * its own height, keeping the card above its neighbours meanwhile, as the
 * preview was. Returns the ref to put on the card.
 */
export function useLandingSlide(
	draggableId: string,
): RefObject<HTMLElement | null> {
	const ref = useRef<HTMLElement | null>(null);

	useLayoutEffect(() => {
		const startHeight = takeLandingHeight(draggableId);
		const card = ref.current;
		if (startHeight === undefined || card === null || prefersNoMotion()) {
			return;
		}
		const difference = card.getBoundingClientRect().height - startHeight;
		if (Math.abs(difference) < 1) return;

		const margin = Number.parseFloat(getComputedStyle(card).marginBottom);
		// Not cancelled on cleanup: the height is taken once, so StrictMode's
		// second run would find nothing to restart.
		card.animate(
			[
				{
					marginBottom: `${margin - difference}px`,
					position: "relative",
					zIndex: 1,
				},
				{ marginBottom: `${margin}px`, position: "relative", zIndex: 1 },
			],
			{ duration: LANDING_MS, easing: CURVE },
		);
	}, [draggableId]);

	return ref;
}
