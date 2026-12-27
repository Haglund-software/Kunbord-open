import type { Mutation, QueryKey } from "@tanstack/react-query";
import {
	useMutation,
	useMutationState,
	useQueryClient,
} from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { toaster } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * Saves changes to the settings under `queryKey`, one at a time and in order.
 * `save` answers with all of them as they are now.
 */
export function useSaveSettings<TSettings, TChange extends object>({
	mutationKey,
	queryKey,
	save,
}: {
	/** One per set of settings, so per workspace too. */
	mutationKey: ReadonlyArray<string | undefined>;
	queryKey: QueryKey;
	save: (change: TChange) => Promise<TSettings>;
}) {
	const queryClient = useQueryClient();
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.userPreferences;

	const mutation = useMutation({
		mutationKey,
		// In order, so quick changes can't overtake each other.
		scope: { id: mutationKey.join() },
		mutationFn: save,
		onSuccess: async (result) => {
			// A read that started before the save would put the old ones back.
			await queryClient.cancelQueries({ queryKey });
			queryClient.setQueryData(queryKey, result);
			// One message for a row of quick changes.
			if (queryClient.isMutating({ mutationKey }) > 1) return;
			toaster.create({
				title: t.saved,
				type: "success",
				closable: true,
			});
		},
		onError: () => {
			toaster.create({
				title: t.saveFailed,
				description: t.tryAgain,
				type: "error",
				closable: true,
			});
		},
		retry: 0,
	});

	// To lay over the saved settings instead of writing them into the query's
	// data, so a failed change needs no undo and a refetch can't hide one.
	const unsavedChanges = useMutationState<
		Partial<TChange>,
		Mutation<TSettings, Error, TChange>
	>({
		filters: { mutationKey, status: "pending" },
		select: ({ state }) => state.variables ?? {},
	});

	return { mutation, unsavedChanges };
}
