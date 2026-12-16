import { atom } from "jotai";

// workspaceId → distinct connected user count from last WorkspacePresence event
export const workspacePresenceByIdAtom = atom<Map<string, number>>(new Map());

export function applyWorkspacePresence(
	prev: Map<string, number>,
	workspaceId: string,
	count: number,
): Map<string, number> {
	const existing = prev.get(workspaceId);
	if (count > 0) {
		if (existing === count) return prev;
		const next = new Map(prev);
		next.set(workspaceId, count);
		return next;
	}

	if (existing === undefined) return prev;
	const next = new Map(prev);
	next.delete(workspaceId);
	return next;
}
