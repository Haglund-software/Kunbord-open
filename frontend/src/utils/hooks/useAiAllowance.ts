import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { translations } from "@/i18n/translations";
import {
	AI_MEMBER_CAP_REACHED_CODE,
	aiUsageResetDate,
	formatAiResetDate,
} from "@/lib/aiUsage";
import { aiAllowanceQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * Whether the signed-in user can still use AI in the workspace, checked before an AI call. `pausedMessage` says
 * why not, with the reset date. While the check loads, or if it fails, AI stays available: the call itself is
 * checked on the server, and a refusal there is handled as before.
 */
export function useAiAllowance(
	workspaceId: string | null | undefined,
	enabled: boolean,
) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const { data } = useQuery({
		...aiAllowanceQuery(workspaceId),
		enabled: enabled && !!workspaceId,
	});

	if (!enabled || data == null || data.allowed) {
		return { paused: false, pausedMessage: undefined } as const;
	}

	const resetsOn = formatAiResetDate(aiUsageResetDate(), locale);
	return {
		paused: true,
		pausedMessage:
			data.denial === AI_MEMBER_CAP_REACHED_CODE
				? t.pausedMember(resetsOn)
				: t.pausedPool(resetsOn),
	} as const;
}
