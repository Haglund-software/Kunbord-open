import type { QueryClient } from "@tanstack/react-query";
import { queryOptions } from "@tanstack/react-query";
import { getArchivedItems } from "@/api/archive";
import { queryKeys } from "./keys";
import { requireWorkspaceId } from "./shared";

export const archivedItemsQuery = (
	workspaceId: string | null,
	enabled: boolean,
) =>
	queryOptions({
		queryKey: queryKeys.archivedItems(workspaceId ?? ""),
		queryFn: () => getArchivedItems(requireWorkspaceId(workspaceId)),
		refetchOnWindowFocus: true,
		retry: 3,
		enabled: enabled && !!workspaceId,
	});

export function invalidateArchivedItems(
	queryClient: QueryClient,
	workspaceId: string,
) {
	void queryClient.invalidateQueries({
		queryKey: queryKeys.archivedItems(workspaceId),
	});
}
