/** One person's tokens from a workspace owner's AI pool this month, in one workspace. */
export type AiMemberUsage = {
	/**
	 * `AI_DELETED_ACCOUNTS_USER_ID` for the row that combines deleted accounts. Null for everyone no longer in the
	 * workspace, combined: the server withholds their ids, and the tab shows former collaborators.
	 */
	userId: string | null;
	inputTokens: number;
	outputTokens: number;
	totalTokens: number;
	/** The person's monthly limit in this workspace; null for Unlimited. */
	monthlyTokenLimit: number | null;
	/** Whether the signed-in user may change this person's limit. */
	canSetLimit: boolean;
};

/** Tokens one of the signed-in owner's workspaces used this month. */
export type AiWorkspaceTotal = {
	/** Null for the owner's deleted workspaces, combined. */
	workspaceId: string | null;
	inputTokens: number;
	outputTokens: number;
	totalTokens: number;
};

/** Tokens the signed-in user drew this month from another owner's pool, as a collaborator. */
export type AiSharedPoolUsage = {
	ownerUserId: string;
	inputTokens: number;
	outputTokens: number;
	totalTokens: number;
};

/**
 * This month's AI token usage. The pool is the signed-in user's own, shared by every workspace they own
 * and sized by the instance's monthly limit per owner; `sharedPools` are other owners' pools they used.
 */
export type AiUsageSummary = {
	/** First day of the month the totals cover, as yyyy-mm-dd (UTC). Usage resets a month later. */
	periodStart: string;
	pool: {
		/** The monthly pool; null when the instance sets no limit. */
		limit: number | null;
		used: number;
		/** Most tokens first. */
		workspaces: Array<AiWorkspaceTotal>;
	};
	sharedPools: Array<AiSharedPoolUsage>;
};

/** This month's AI usage in one workspace, from its owner's pool. */
export type AiWorkspaceUsage = {
	/** First day of the month the totals cover, as yyyy-mm-dd (UTC). */
	periodStart: string;
	/** The owner's monthly tokens, shared by all their workspaces; null when the pool has no limit. */
	poolLimit: number | null;
	/** Tokens used in this workspace this month, by everyone. */
	used: number;
	/**
	 * True for the owner and admins: `members` lists everyone. Otherwise `members` holds only the signed-in user
	 * and `othersTokens` combines everyone else.
	 */
	canSeeMembers: boolean;
	/**
	 * Most tokens first. For owners and admins, every current member (with or without usage) plus combined rows
	 * for people who left and for deleted accounts.
	 */
	members: Array<AiMemberUsage>;
	othersTokens: number | null;
};

/** Whether the signed-in user can use AI in a workspace now. Checked before an AI call; the call checks again. */
export type AiAllowance = {
	allowed: boolean;
	/** The code a refused call would return; null while allowed. */
	denial: "ai_quota_exceeded" | "ai_member_cap_reached" | null;
	/**
	 * Tokens left for the user here: the pool's, or their limit's when that is less. Null when neither has a
	 * limit.
	 */
	remaining: number | null;
	/** The user's limit in this workspace; null for Unlimited. */
	monthlyTokenLimit: number | null;
};
