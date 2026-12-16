import { queryOptions } from "@tanstack/react-query";
import { getCategories } from "@/api/categories";
import { queryKeys } from "./keys";
import { requireWorkspaceId } from "./shared";

export const categoriesQuery = (workspaceId: string | null, enabled: boolean) =>
	queryOptions({
		queryKey: queryKeys.categories(workspaceId),
		queryFn: () => getCategories(requireWorkspaceId(workspaceId)),
		// Instant refresh on tab switch.
		refetchOnWindowFocus: true,
		enabled: enabled && !!workspaceId,
		retry: 3,
	});
