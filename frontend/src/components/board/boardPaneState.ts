export type BoardPaneState = "loading" | "failed" | "onboarding" | "ready";

interface BoardPaneInput {
	settingPending: boolean;
	workspacePending: boolean;
	boardsAwaitingData: boolean;
	failed: boolean;
	needsOnboarding: boolean;
}

/** What the board page shows, from the state of the queries behind it. */
export function getBoardPaneState({
	settingPending,
	workspacePending,
	boardsAwaitingData,
	failed,
	needsOnboarding,
}: BoardPaneInput): BoardPaneState {
	if (settingPending || workspacePending || boardsAwaitingData) {
		return "loading";
	}
	if (failed) return "failed";
	return needsOnboarding ? "onboarding" : "ready";
}
