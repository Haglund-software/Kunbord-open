import type {
	DraggableStateSnapshot,
	DraggingStyle,
	NotDraggingStyle,
} from "@hello-pangea/dnd";
import { describe, expect, it } from "vitest";
import {
	getDragMorphStyle,
	rememberLandingHeight,
	takeLandingHeight,
} from "@/components/item/useDragMorph";

const dragging: DraggingStyle = {
	position: "fixed",
	top: 100,
	left: 50,
	boxSizing: "border-box",
	width: 400,
	height: 80,
	transition: "opacity 0.2s ease",
	transform: "translate(10px, 20px)",
	zIndex: 5000,
	pointerEvents: "none",
};

function snapshot(
	overrides: Partial<DraggableStateSnapshot> = {},
): DraggableStateSnapshot {
	return {
		isDragging: true,
		isDropAnimating: false,
		isClone: false,
		dropAnimation: null,
		draggingOver: "board-b",
		combineWith: null,
		combineTargetFor: null,
		mode: "FLUID",
		...overrides,
	};
}

describe("getDragMorphStyle", () => {
	it("leaves cards that are not being dragged alone", () => {
		const resting: NotDraggingStyle = { transform: undefined };
		expect(
			getDragMorphStyle(resting, snapshot({ isDragging: false }), 200, 1),
		).toBe(resting);
		expect(getDragMorphStyle(undefined, snapshot(), 200, 1)).toBeUndefined();
	});

	it("takes the width of the board under the pointer, with the content's height", () => {
		const style = getDragMorphStyle(dragging, snapshot(), 200, 0);
		expect(style).toMatchObject({ width: 200, left: 50, height: "auto" });
	});

	it("keeps the grabbed point under the pointer", () => {
		// Grabbed at the right edge: the card shrinks towards the pointer.
		expect(getDragMorphStyle(dragging, snapshot(), 200, 1)).toMatchObject({
			width: 200,
			left: 250,
		});
		expect(getDragMorphStyle(dragging, snapshot(), 200, 0.5)).toMatchObject({
			left: 150,
		});
	});

	it("keeps the start size over its own board or outside any board", () => {
		expect(getDragMorphStyle(dragging, snapshot(), 400.4, 1)).toMatchObject({
			width: 400,
			left: 50,
		});
		expect(
			getDragMorphStyle(
				dragging,
				snapshot({ draggingOver: null }),
				undefined,
				1,
			),
		).toMatchObject({ width: 400, left: 50 });
	});

	it("animates width and left next to the library's transition", () => {
		const style = getDragMorphStyle(dragging, snapshot(), 200, 0);
		expect(style?.transition).toMatch(
			/^opacity 0\.2s ease, width .+, left .+$/,
		);
	});

	it("does not shift keyboard drags", () => {
		expect(
			getDragMorphStyle(dragging, snapshot({ mode: "SNAP" }), 200, 1),
		).toMatchObject({ width: 200, left: 50 });
	});

	it("lands at the destination width with the drop timing", () => {
		const style = getDragMorphStyle(
			dragging,
			snapshot({
				isDropAnimating: true,
				dropAnimation: {
					duration: 0.33,
					curve: "ease-out",
					moveTo: { x: 0, y: 0 },
					opacity: null,
					scale: null,
				},
			}),
			200,
			1,
		);
		expect(style).toMatchObject({ width: 200, left: 50 });
		expect(style?.transition).toContain("width 0.33s ease-out");
		expect(style?.transition).toContain("left 0.33s ease-out");
	});
});

describe("landing height hand-off", () => {
	it("gives the drag-start height to the card that lands, once", () => {
		rememberLandingHeight("item-1", 80);
		expect(takeLandingHeight("item-1")).toBe(80);
		expect(takeLandingHeight("item-1")).toBeUndefined();
	});

	it("keeps only the latest drag", () => {
		rememberLandingHeight("item-1", 80);
		rememberLandingHeight("item-2", 60);
		expect(takeLandingHeight("item-1")).toBeUndefined();
		expect(takeLandingHeight("item-2")).toBe(60);
	});
});
