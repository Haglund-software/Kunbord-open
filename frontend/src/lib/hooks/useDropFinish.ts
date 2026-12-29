import type {
	DraggableProvided,
	DraggableStateSnapshot,
} from "@hello-pangea/dnd";
import type { TransitionEvent } from "react";
import { useEffect, useEffectEvent } from "react";

/** How long after its animation a drop may still end by itself. */
const GRACE_MS = 100;

/**
 * Ends a drop whose animation the browser never reports as finished.
 *
 * @hello-pangea/dnd ends a drop on the dragged element's `transitionend` and on
 * nothing else. Without that event, e.g. because a theme change turns every
 * transition off for a moment, the element stays on top of the page and
 * `onDragEnd` waits for the next drag.
 */
export function useDropFinish(
	provided: DraggableProvided,
	snapshot: DraggableStateSnapshot,
) {
	const duration = snapshot.dropAnimation?.duration;
	const finish = useEffectEvent(() => {
		provided.draggableProps.onTransitionEnd?.({
			propertyName: "transform",
		} as TransitionEvent<HTMLElement>);
	});

	useEffect(() => {
		if (duration === undefined) return;
		const timer = setTimeout(finish, duration * 1000 + GRACE_MS);
		return () => clearTimeout(timer);
	}, [duration]);
}
