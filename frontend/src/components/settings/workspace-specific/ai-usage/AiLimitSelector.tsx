import { useAtomValue } from "jotai";
import { SaveOnPickSelect } from "@/components/ui/settings/SaveOnPickSelect";
import { intlLocale } from "@/i18n/intlLocale";
import { translations } from "@/i18n/translations";
import { AI_LIMIT_PRESETS, formatTokenCount } from "@/lib/aiUsage";
import { LocaleAtom } from "@/utils/jotai/Locale";

const UNLIMITED = "unlimited";

/** The select's value for a limit: a preset as a string, or Unlimited. */
function toOptionValue(limit: number | null): string {
	return limit == null ? UNLIMITED : String(limit);
}

function fromOptionValue(value: string): number | null {
	return value === UNLIMITED ? null : Number(value);
}

/** A member's monthly AI token limit in the workspace. Picking another limit saves it. */
export function AiLimitSelector({
	name,
	value,
	isSaving,
	onPick,
}: {
	/** The member's name, for the select's accessible name. */
	name: string;
	value: number | null;
	isSaving: boolean;
	onPick: (limit: number | null) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const compact = new Intl.NumberFormat(intlLocale(locale), {
		notation: "compact",
	});
	const full = (limit: number | null) =>
		limit == null
			? t.limitUnlimited
			: t.limitOption(formatTokenCount(limit, locale));
	const short = (limit: number | null) =>
		limit == null ? t.limitUnlimited : t.limitShort(compact.format(limit));

	return (
		<SaveOnPickSelect
			label={t.limitSelectAriaLabel(name)}
			value={toOptionValue(value)}
			options={[...AI_LIMIT_PRESETS, null].map((limit) => ({
				value: toOptionValue(limit),
				label: full(limit),
			}))}
			renderValue={(option) => short(fromOptionValue(option))}
			renderOption={(option) => full(fromOptionValue(option))}
			isSaving={isSaving}
			onPick={(option) => onPick(fromOptionValue(option))}
		/>
	);
}
