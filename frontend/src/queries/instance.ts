import type { QueryClient } from "@tanstack/react-query";
import { mutationOptions, queryOptions } from "@tanstack/react-query";
import {
	getInstancePermissions,
	setInstanceAi,
	setInstanceRole,
	updateInstancePermissions,
} from "@/api/instance";
import type { InstancePermissions } from "@/lib/types/instance";
import type { InstanceUser } from "@/lib/types/userInfo";
import { queryKeys } from "./keys";

/** What every account may do. Always stale: other admins' changes send no realtime event. */
export const instancePermissionsQuery = (enabled: boolean) =>
	queryOptions({
		queryKey: queryKeys.instancePermissions,
		queryFn: getInstancePermissions,
		enabled,
		staleTime: 0,
	});

/** Roles decide what the page shows and allows, so a change or a refusal refetches all of it. */
async function refetchInstance(queryClient: QueryClient) {
	await Promise.all([
		queryClient.invalidateQueries({ queryKey: queryKeys.allUsers }),
		queryClient.invalidateQueries({ queryKey: queryKeys.instancePermissions }),
		queryClient.invalidateQueries({ queryKey: queryKeys.session }),
	]);
}

export const updateInstancePermissionsMutation = mutationOptions({
	mutationKey: ["updateInstancePermissions"],
	mutationFn: updateInstancePermissions,
	onSuccess: async (saved, _change, _onMutateResult, { client }) => {
		// A list requested before the save would put the old value back.
		await client.cancelQueries({ queryKey: queryKeys.instancePermissions });
		client.setQueryData<Array<InstancePermissions>>(
			queryKeys.instancePermissions,
			(all) =>
				all?.map((entry) => (entry.userId === saved.userId ? saved : entry)),
		);
	},
	// Not onError, which the component uses for its toast.
	onSettled: (_saved, error, _change, _onMutateResult, { client }) =>
		error ? refetchInstance(client) : undefined,
});

export const setInstanceRoleMutation = mutationOptions({
	mutationKey: ["setInstanceRole"],
	mutationFn: setInstanceRole,
	// Written here too, so the old role doesn't come back when the refetch fails.
	onSuccess: async (_result, { userId, role }, _onMutateResult, { client }) => {
		await client.cancelQueries({ queryKey: queryKeys.allUsers });
		client.setQueryData<Array<InstanceUser>>(queryKeys.allUsers, (all) =>
			all?.map((user) => (user.id === userId ? { ...user, role } : user)),
		);
	},
	onSettled: (_result, _error, _change, _onMutateResult, { client }) =>
		refetchInstance(client),
});

/** Pending until the session has the new value, so the switch doesn't jump back in between. */
export const setInstanceAiMutation = mutationOptions({
	mutationKey: ["setInstanceAi"],
	mutationFn: setInstanceAi,
	onSettled: (_result, _error, _enabled, _onMutateResult, { client }) =>
		client.invalidateQueries({ queryKey: queryKeys.session }),
});
