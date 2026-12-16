import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { updateUserPreferences } from "@/api";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import type { UserPreferences } from "@/lib/types/userPreferences";
import { queryKeys, userPreferencesQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

export function useUserPreferences() {
	const { isSignedIn, userId } = useAuth();
	const queryClient = useQueryClient();
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.userPreferences;
	const queryKey = queryKeys.userPreferences(userId);

	const query = useQuery(userPreferencesQuery(userId, isSignedIn === true));

	const mutation = useMutation({
		mutationFn: async (preferences: Partial<UserPreferences>) => {
			return updateUserPreferences(preferences);
		},
		onMutate: async (preferences) => {
			await queryClient.cancelQueries({ queryKey });
			const previous = queryClient.getQueryData<UserPreferences>(queryKey);
			if (previous) {
				queryClient.setQueryData<UserPreferences>(queryKey, {
					...previous,
					...preferences,
				});
			}
			return { previous };
		},
		onSuccess: (result) => {
			queryClient.setQueryData(queryKey, result);
			successToast(t.saved);
		},
		onError: (_, __, context) => {
			if (context?.previous !== undefined) {
				queryClient.setQueryData(queryKey, context.previous);
			}
			errorToast(t.saveFailed, t.tryAgain, locale);
		},
		retry: 0,
	});

	return {
		...query,
		mutation,
	};
}
