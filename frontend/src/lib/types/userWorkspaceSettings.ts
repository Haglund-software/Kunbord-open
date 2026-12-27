/**
 * What one workspace's boards show the signed-in user. Their own choice, made
 * per workspace: it changes nothing for the other members.
 */
export interface UserWorkspaceSettings {
	showItemCount: boolean;
	showBoardDescriptions: boolean;
	stripedBoards: boolean;
	/** The Board | Table switch above the boards. */
	showBoardTableSwitch: boolean;
}

/** The same as the backend's (UserWorkspaceSettings.cs). */
export const DEFAULT_USER_WORKSPACE_SETTINGS: UserWorkspaceSettings = {
	showItemCount: true,
	showBoardDescriptions: true,
	stripedBoards: true,
	showBoardTableSwitch: false,
};
