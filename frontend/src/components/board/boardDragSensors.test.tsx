// @vitest-environment jsdom

import type { SensorAPI } from "@hello-pangea/dnd";
import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOARD_DRAG_SENSORS } from "./boardDragSensors";

const [, useKeyboard] = BOARD_DRAG_SENSORS;

const SCREEN = 1000;
const BOARD = 500.5;

const SPACE = 32;
const LEFT = 37;
const RIGHT = 39;
const DOWN = 40;

/** What the library saw, in order. */
let seen: Array<string>;
let scroller: HTMLElement;

const at = (left: number, width: number) =>
	({ left, right: left + width }) as DOMRect;

/** Three boards, two to a screen, with the card over board `over`. */
function showBoards({ over, scrolls }: { over: number; scrolls: boolean }) {
	document.body.innerHTML = `
		<div ${scrolls ? "data-board-scroller" : ""}>
			${[0, 1, 2].map((i) => `<div data-board-panel><div id="b${i}"></div></div>`).join("")}
		</div>`;
	scroller = document.body.firstElementChild as HTMLElement;
	// jsdom lays nothing out, so the boards say where they would be.
	scroller.getBoundingClientRect = () => at(0, SCREEN);
	for (const [i, panel] of [...scroller.children].entries()) {
		panel.getBoundingClientRect = () =>
			at(i * BOARD - scroller.scrollLeft, BOARD);
	}
	scroller.addEventListener("scroll", () =>
		seen.push(`scroll ${scroller.scrollLeft}`),
	);
	putCardOver(over);
}

function putCardOver(board: number) {
	document.querySelector("[data-drag-over]")?.removeAttribute("data-drag-over");
	document.getElementById(`b${board}`)?.setAttribute("data-drag-over", "");
}

/** The library's side: it moves the card, unless it `refuses`. */
function liftCard({ refuses = false } = {}) {
	const move = (name: string, step: number) => () => {
		seen.push(name);
		const current = document.querySelector("[data-drag-over]");
		if (!refuses) putCardOver(Number(current?.id.slice(1)) + step);
	};
	const api: SensorAPI = {
		canGetLock: () => true,
		isLockClaimed: () => false,
		tryReleaseLock: () => {},
		findClosestDraggableId: () => "card",
		findOptionsForDraggable: () => null,
		tryGetLock: () => ({
			isActive: () => true,
			shouldRespectForcePress: () => false,
			abort: () => {},
			fluidLift: () => {
				throw new Error("The keyboard never lifts like a pointer");
			},
			snapLift: () => ({
				isActive: () => true,
				shouldRespectForcePress: () => false,
				drop: () => seen.push("drop"),
				cancel: () => seen.push("cancel"),
				moveUp: () => seen.push("up"),
				moveDown: () => seen.push("down"),
				moveLeft: move("left", -1),
				moveRight: move("right", 1),
			}),
		}),
	};
	renderHook(() => useKeyboard(api));
	press(SPACE);
}

const press = (keyCode: number) => fireEvent.keyDown(window, { keyCode });
const nextFrame = () => new Promise(requestAnimationFrame);

beforeEach(() => {
	seen = [];
});

afterEach(() => {
	cleanup();
	document.body.innerHTML = "";
	vi.restoreAllMocks();
});

describe("arrow keys with a lifted card", () => {
	it("scroll the next board into view before the card moves", async () => {
		showBoards({ over: 0, scrolls: true });
		liftCard();

		// Board 1 ends one pixel past the edge, board 2 is off screen.
		press(RIGHT);
		press(RIGHT);
		await nextFrame();
		expect(seen).toEqual(["scroll 1", "right", "scroll 502", "right"]);
		expect(scroller.scrollLeft).toBe(502);

		press(LEFT);
		press(LEFT);
		press(SPACE);
		await nextFrame();
		expect(seen.slice(4)).toEqual([
			"scroll 500",
			"left",
			"scroll 0",
			"left",
			"drop",
		]);
	});

	it("scroll back when the library doesn't move the card", async () => {
		showBoards({ over: 1, scrolls: true });
		liftCard({ refuses: true });

		press(RIGHT);
		expect(scroller.scrollLeft).toBe(502);
		await nextFrame();
		expect(scroller.scrollLeft).toBe(0);
	});

	it("leave the scroll position alone at the ends and within a board", () => {
		showBoards({ over: 2, scrolls: true });
		liftCard();
		press(DOWN);
		press(RIGHT);
		expect(seen).toEqual(["down", "right"]);
	});

	it("only move the card where the boards don't scroll sideways", () => {
		showBoards({ over: 0, scrolls: false });
		liftCard();
		press(RIGHT);
		expect(seen).toEqual(["right"]);
		expect(scroller.scrollLeft).toBe(0);
	});
});
