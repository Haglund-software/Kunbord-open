import { atom, useSetAtom } from "jotai";
import { useEffect } from "react";

/** How many parts of the open settings page have changes that aren't saved. */
const unsavedPartsAtom = atom(0);

/** What the user started on that would lose those changes. Waits for their answer. */
export const waitingToLeaveAtom = atom<ReadonlyArray<() => void>>([]);

const countUnsavedPartAtom = atom(null, (get, set, change: 1 | -1) => {
	set(unsavedPartsAtom, (parts) => parts + change);
	// Nothing left to lose, so nothing to ask about.
	if (get(unsavedPartsAtom) === 0) set(waitingToLeaveAtom, []);
});

/** Does something that closes the page, after asking first when changes on it would be lost. */
export const leavePageAtom = atom(null, (get, set, leave: () => void) => {
	if (get(unsavedPartsAtom) === 0) {
		leave();
		return;
	}
	// One click in the menu does two things, and both have to wait.
	set(waitingToLeaveAtom, (waiting) => [...waiting, leave]);
});

/** Marks a part of a settings page as changed but not saved. */
export function useUnsavedChanges(isUnsaved: boolean) {
	const countUnsavedPart = useSetAtom(countUnsavedPartAtom);
	useEffect(() => {
		if (!isUnsaved) return;
		countUnsavedPart(1);
		return () => countUnsavedPart(-1);
	}, [isUnsaved, countUnsavedPart]);
}
