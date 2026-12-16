import type {
	AiAllowance,
	AiUsageSummary,
	AiWorkspaceUsage,
} from "@/lib/types/aiUsage";
import type { GeneratedItem } from "@/lib/types/category";
import { api, TIMEOUT } from "./client";

/** `exclude` lists suggestions the user has already seen, so asking again gives new ones. */
export const generateCategories = (
	prompt: string,
	exclude: Array<string>,
	workspaceId: string,
) =>
	api
		.post("api/ai/categories", {
			json: { prompt, exclude },
			searchParams: { workspaceId },
			timeout: TIMEOUT.external,
		})
		.json<{
			categories: Array<{ name: string; colorTagId: string | null }>;
		}>();

/** Drafts whole items for a board. `exclude` lists draft names the user has already seen. */
export const generateItems = (
	prompt: string,
	boardId: string,
	exclude: Array<string>,
	workspaceId: string,
) =>
	api
		.post("api/ai/items", {
			json: { prompt, boardId, exclude },
			searchParams: { workspaceId },
			timeout: TIMEOUT.external,
		})
		.json<{ items: Array<GeneratedItem> }>();

/** `exclude` lists suggestions the user has already seen, so asking again gives new ones. */
export const generateNames = (
	prompt: string,
	exclude: Array<string>,
	workspaceId: string,
) =>
	api
		.post("api/ai/name", {
			json: { prompt, exclude },
			searchParams: { workspaceId },
			timeout: TIMEOUT.external,
		})
		.json<{ names: Array<string> }>();

export const generateDescriptions = (
	prompt: string,
	cardTitle: string,
	exclude: Array<string>,
	workspaceId: string,
) =>
	api
		.post("api/ai/description", {
			json: { prompt, cardTitle, exclude },
			searchParams: { workspaceId },
			timeout: TIMEOUT.external,
		})
		.json<{ descriptions: Array<string> }>();

/** This month's AI token usage: the caller's own pool and the other owners' pools they drew from. */
export const getAiUsage = () => api.get("api/ai/usage").json<AiUsageSummary>();

/**
 * This month's AI token usage in one workspace. POST so the workspace id travels in the body and stays out of
 * URLs (and so out of error reports and proxy logs).
 */
export const getWorkspaceAiUsage = (workspaceId: string) =>
	api
		.post("api/ai/usage/workspace", { json: { workspaceId } })
		.json<AiWorkspaceUsage>();

/** Whether the signed-in user can use AI in the workspace now. Ids in the body, like the usage. */
export const getAiAllowance = (workspaceId: string) =>
	api.post("api/ai/allowance", { json: { workspaceId } }).json<AiAllowance>();

/** Sets a member's monthly AI token limit in a workspace; null is Unlimited. */
export const setAiLimit = (
	workspaceId: string,
	userId: string,
	monthlyTokenLimit: number | null,
) =>
	api
		.put("api/ai/limit", { json: { workspaceId, userId, monthlyTokenLimit } })
		.json<{ userId: string; monthlyTokenLimit: number | null }>();
