import type { Sensor, SensorAPI } from "@hello-pangea/dnd";
import {
	useKeyboardSensor,
	useMouseSensor,
	useTouchSensor,
} from "@hello-pangea/dnd";
import { useMemo } from "react";

// Boards that don't wrap sit on one row that scrolls sideways (BoardRowsFrame).
// With the arrow keys the library only moves a card to a board whose cards are
// fully on screen, so a lifted card could not reach the boards past the edge.
// These sensors scroll the next board into view first.

/** The library's own sensors, with that one change to the keyboard's. */
export const BOARD_DRAG_SENSORS: Array<Sensor> = [
	useMouseSensor,
	useScrollingKeyboardSensor,
	useTouchSensor,
];

function useScrollingKeyboardSensor(api: SensorAPI) {
	// Not for speed: a new api object makes the library's sensor bind its
	// listeners again, which would drop the keys of the drag in progress.
	const scrollingApi = useMemo(() => withScrollingMoves(api), [api]);
	useKeyboardSensor(scrollingApi);
}

function withScrollingMoves(api: SensorAPI): SensorAPI {
	return {
		...api,
		tryGetLock: (...args) => {
			const preDrag = api.tryGetLock(...args);
			if (preDrag === null) return null;
			return {
				...preDrag,
				snapLift: () => {
					const drag = preDrag.snapLift();
					return {
						...drag,
						moveLeft: () => moveToNextBoard(-1, drag.moveLeft),
						moveRight: () => moveToNextBoard(1, drag.moveRight),
					};
				},
			};
		},
	};
}

/**
 * Runs `move`, the library's move to the board `step` places along, with that
 * board scrolled into view. Just `move` where the boards don't scroll sideways.
 */
function moveToNextBoard(step: 1 | -1, move: () => void) {
	const current = document.querySelector("[data-drag-over]");
	const scroller = current?.closest("[data-board-scroller]");
	if (!current || !scroller) return move();

	const panels = [...scroller.querySelectorAll("[data-board-panel]")];
	const next =
		panels[panels.findIndex((panel) => panel.contains(current)) + step];
	if (next === undefined) return move();

	const before = scroller.scrollLeft;
	scroller.scrollLeft += distanceOutOfView(next, scroller);
	// The library reads the new position when this event reaches its listener.
	// The browser sends its own a frame later, which is after the move.
	scroller.dispatchEvent(new Event("scroll"));
	move();

	// The library can still refuse, for one when the board's cards are scrolled
	// off the top of the screen. Then go back to the card, before anything paints.
	requestAnimationFrame(() => {
		if (current.matches("[data-drag-over]")) scroller.scrollLeft = before;
	});
}

/** How far to scroll right (left when negative) to show all of `panel`. */
function distanceOutOfView(panel: Element, scroller: Element): number {
	const board = panel.getBoundingClientRect();
	const view = scroller.getBoundingClientRect();
	// Whole pixels, since the browser may round a fraction down.
	if (board.left < view.left) return Math.floor(board.left - view.left);
	if (board.right > view.right) return Math.ceil(board.right - view.right);
	return 0;
}
