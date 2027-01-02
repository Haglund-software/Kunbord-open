import type {
	MutationFunctionContext,
	QueryClient,
} from "@tanstack/react-query";
import { mutationOptions, queryOptions } from "@tanstack/react-query";
import {
	generateCategories,
	generateDescriptions,
	generateItems,
	generateNames,
	getAiAllowance,
	getAiUsage,
	getWorkspaceAiUsage,
	setAiLimit,
} from "@/api/ai";
import {
	AI_DISABLED_CODE,
	AI_INSTANCE_DISABLED_CODE,
	AI_NOT_PERMITTED_CODE,
} from "@/lib/aiUsage";
import type { AiWorkspaceUsage } from "@/lib/types/aiUsage";
import type { GeneratedCategory, GeneratedItem } from "@/lib/types/category";
import { queryKeys } from "./keys";
import { requireWorkspaceId } from "./shared";

/** This month's AI token usage. Always stale: every suggestion changes it, so each visit refetches. */
export const aiUsageQuery = (enabled: boolean) =>
	queryOptions({
		queryKey: queryKeys.aiUsage,
		queryFn: getAiUsage,
		enabled,
		staleTime: 0,
		retry: 3,
	});

/** This month's AI token usage in one workspace. Always stale, like `aiUsageQuery`. */
export const workspaceAiUsageQuery = (workspaceId: string | undefined) =>
	queryOptions({
		queryKey: queryKeys.workspaceAiUsage(workspaceId),
		queryFn: () => getWorkspaceAiUsage(requireWorkspaceId(workspaceId)),
		enabled: !!workspaceId,
		staleTime: 0,
		retry: 3,
	});

/**
 * Whether the signed-in user can use AI in the workspace now. Checked before an AI call so a used-up limit shows
 * before anything is sent; every AI call refreshes it, and the call itself is checked again on the server.
 */
export const aiAllowanceQuery = (workspaceId: string | null | undefined) =>
	queryOptions({
		queryKey: queryKeys.aiAllowance(workspaceId),
		queryFn: () => getAiAllowance(requireWorkspaceId(workspaceId)),
		enabled: !!workspaceId,
		staleTime: 30_000,
		refetchOnWindowFocus: true,
		retry: 1,
	});

/**
 * After an AI call was refused because AI was turned off since the page loaded, in the workspace, for the user or for
 * everyone: refetches what said it was on, which hides the AI buttons. False for any other error code.
 */
export function refetchIfAiTurnedOff(
	queryClient: QueryClient,
	code: string,
	workspaceId: string | undefined,
): boolean {
	switch (code) {
		case AI_DISABLED_CODE:
			void queryClient.invalidateQueries({
				queryKey: queryKeys.workspaceSettings(workspaceId),
			});
			return true;
		case AI_INSTANCE_DISABLED_CODE:
		case AI_NOT_PERMITTED_CODE:
			void queryClient.invalidateQueries({ queryKey: queryKeys.session });
			return true;
		default:
			return false;
	}
}

/** Every AI call uses tokens, or was refused for lack of them, so what's left has changed either way. */
function refreshAiAllowance(
	_data: unknown,
	_error: Error | null,
	_variables: unknown,
	_onMutateResult: unknown,
	{ client }: MutationFunctionContext,
) {
	return client.invalidateQueries({ queryKey: queryKeys.aiAllowanceAll });
}

/** Sets a member's monthly AI token limit in the workspace; null is Unlimited. */
export const setAiLimitMutation = (workspaceId: string | undefined) =>
	mutationOptions({
		mutationKey: ["setAiLimit", workspaceId],
		mutationFn: ({
			userId,
			monthlyTokenLimit,
		}: {
			userId: string;
			monthlyTokenLimit: number | null;
		}) =>
			setAiLimit(requireWorkspaceId(workspaceId), userId, monthlyTokenLimit),
		// Written here too, so the old limit doesn't come back when the refetch fails.
		onSuccess: async (
			_result,
			{ userId, monthlyTokenLimit },
			_onMutateResult,
			{ client },
		) => {
			const queryKey = queryKeys.workspaceAiUsage(workspaceId);
			await client.cancelQueries({ queryKey });
			client.setQueryData<AiWorkspaceUsage>(
				queryKey,
				(usage) =>
					usage && {
						...usage,
						members: usage.members.map((member) =>
							member.userId === userId
								? { ...member, monthlyTokenLimit }
								: member,
						),
					},
			);
		},
		// Refetch after a refusal too: the member's level, and so who can change it, may have changed.
		onSettled: async (
			_result,
			_error,
			_variables,
			_onMutateResult,
			{ client },
		) => {
			await client.invalidateQueries({
				queryKey: queryKeys.workspaceAiUsage(workspaceId),
			});
			await client.invalidateQueries({
				queryKey: queryKeys.aiAllowance(workspaceId),
			});
		},
	});

export const generateCategoriesMutation = (workspaceId: string | null) =>
	mutationOptions({
		mutationKey: ["generateCategories", workspaceId],
		onSettled: refreshAiAllowance,
		mutationFn: async ({
			prompt,
			exclude,
		}: {
			prompt: string;
			exclude: Array<string>;
		}): Promise<Array<GeneratedCategory>> => {
			const data = await generateCategories(
				prompt,
				exclude,
				requireWorkspaceId(workspaceId),
			);
			return data.categories;
		},
	});

export const generateItemsMutation = (workspaceId: string | null) =>
	mutationOptions({
		mutationKey: ["generateItems", workspaceId],
		onSettled: refreshAiAllowance,
		mutationFn: async ({
			prompt,
			boardId,
			exclude,
		}: {
			prompt: string;
			boardId: string;
			exclude: Array<string>;
		}): Promise<Array<GeneratedItem>> => {
			const data = await generateItems(
				prompt,
				boardId,
				exclude,
				requireWorkspaceId(workspaceId),
			);
			return data.items;
		},
	});

export const generateNamesMutation = (workspaceId: string | null) =>
	mutationOptions({
		mutationKey: ["generateNames", workspaceId],
		onSettled: refreshAiAllowance,
		mutationFn: async ({
			prompt,
			exclude,
		}: {
			prompt: string;
			exclude: Array<string>;
		}): Promise<Array<string>> => {
			const data = await generateNames(
				prompt,
				exclude,
				requireWorkspaceId(workspaceId),
			);
			return data.names;
		},
	});

export const generateDescriptionsMutation = (workspaceId: string | null) =>
	mutationOptions({
		mutationKey: ["generateDescriptions", workspaceId],
		onSettled: refreshAiAllowance,
		mutationFn: async ({
			prompt,
			cardTitle,
			exclude,
		}: {
			prompt: string;
			cardTitle: string;
			exclude: Array<string>;
		}): Promise<Array<string>> => {
			const data = await generateDescriptions(
				prompt,
				cardTitle,
				exclude,
				requireWorkspaceId(workspaceId),
			);
			return data.descriptions;
		},
	});
