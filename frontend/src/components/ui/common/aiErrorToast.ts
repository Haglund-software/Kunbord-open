import { toaster } from "@/components/ui/common/toaster";
import type { Locale } from "@/i18n/translations";
import { translations } from "@/i18n/translations";
import {
	AI_DISABLED_CODE,
	AI_INSTANCE_DISABLED_CODE,
	AI_MEMBER_CAP_REACHED_CODE,
	AI_NOT_PERMITTED_CODE,
	AI_QUOTA_EXCEEDED_CODE,
	AI_RATE_LIMITED_CODE,
	aiUsageResetDate,
	formatAiResetDate,
	readAiErrorCode,
} from "@/lib/aiUsage";

/**
 * Toast for a failed AI suggestion request. A used-up pool, a reached cap, the rate limit and AI
 * turned off (in the workspace, for the user or for everyone) each say what happened and when it
 * clears; anything else shows the fallback. Returns the error code ("" when there was none) so the
 * caller can react, e.g. with `refetchIfAiTurnedOff`.
 */
export async function aiErrorToast(
	error: unknown,
	{
		locale,
		fallbackTitle,
		fallbackDescription,
		viewerIsOwner,
		onViewUsage,
	}: {
		locale: Locale;
		fallbackTitle: string;
		fallbackDescription: string;
		/** The owner's pool is their own; anyone else draws from the owner's. */
		viewerIsOwner: boolean;
		/** Opens the AI usage settings; adds a "View usage" button to quota toasts. */
		onViewUsage?: () => void;
	},
): Promise<string> {
	const t = translations[locale].settings.aiUsage.errors;
	const code = await readAiErrorCode(error);
	const resetsOn = formatAiResetDate(aiUsageResetDate(), locale);
	const viewUsage = onViewUsage
		? { label: t.viewUsage, onClick: onViewUsage }
		: undefined;

	const show = (
		title: string,
		description: string,
		type: "error" | "warning",
		action?: { label: string; onClick: () => void },
	) => toaster.create({ title, description, type, closable: true, action });

	switch (code) {
		case AI_QUOTA_EXCEEDED_CODE:
			if (viewerIsOwner) {
				show(
					t.quotaExceededTitle,
					t.quotaExceeded(resetsOn),
					"error",
					viewUsage,
				);
			} else {
				show(
					t.quotaExceededSharedTitle,
					t.quotaExceededShared(resetsOn),
					"error",
					viewUsage,
				);
			}
			break;
		case AI_MEMBER_CAP_REACHED_CODE:
			show(t.memberCapTitle, t.memberCap(resetsOn), "error", viewUsage);
			break;
		case AI_RATE_LIMITED_CODE:
			show(t.rateLimitedTitle, t.rateLimited, "warning");
			break;
		case AI_DISABLED_CODE:
			show(t.disabledTitle, t.disabled, "warning");
			break;
		case AI_INSTANCE_DISABLED_CODE:
			show(t.disabledTitle, t.instanceDisabled, "warning");
			break;
		case AI_NOT_PERMITTED_CODE:
			show(t.notPermittedTitle, t.notPermitted, "warning");
			break;
		default:
			show(fallbackTitle, fallbackDescription, "error");
	}
	return code;
}
