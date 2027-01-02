import { Button, HStack, Icon, Progress, Stack, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { CalendarClock } from "lucide-react";
import type { ReactNode } from "react";
import { PreferenceCard } from "@/components/settings/UserPreferences";
import { InfoTip } from "@/components/ui/common/toggle-tip";
import { intlLocale } from "@/i18n/intlLocale";
import { translations } from "@/i18n/translations";
import { aiUsageLevel, aiUsagePercent } from "@/lib/aiUsage";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * A month's tokens against a limit: the bar, a line under it and when the tokens reset. The global AI tab and each
 * workspace's AI usage tab both show one; `children` go under it. With no limit (null) there is no bar, only "No
 * monthly limit" beside the label.
 */
export function AiTokenMeter({
	used,
	limit,
	label,
	info,
	infoAriaLabel,
	primary,
	secondary,
	resetsOn,
	children,
}: {
	used: number;
	limit: number | null;
	label: string;
	info: string;
	infoAriaLabel: string;
	primary: string;
	secondary?: string;
	/** Already formatted. */
	resetsOn: string;
	children?: ReactNode;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const level = aiUsageLevel(used, limit);
	const infoTip = (
		<InfoTip aria-label={infoAriaLabel} contentProps={{ maxW: "xs" }}>
			{info}
		</InfoTip>
	);

	return (
		<Stack gap="3">
			{limit === null ? (
				// A bar with no value would read as loading, so there is none.
				<HStack justify="space-between" gap="3" wrap="wrap">
					<HStack
						gap="0.5"
						textStyle="sm"
						fontWeight="medium"
						whiteSpace="nowrap"
					>
						{label}
						{infoTip}
					</HStack>
					<Text fontSize="sm" color="fg.muted">
						{t.noMonthlyLimit}
					</Text>
				</HStack>
			) : (
				<Progress.Root
					size="md"
					value={aiUsagePercent(used, limit)}
					locale={intlLocale(locale)}
					colorPalette={
						level === "exhausted" ? "red" : level === "low" ? "orange" : "green"
					}
				>
					<HStack gap="3">
						<Progress.Label
							display="flex"
							alignItems="center"
							gap="0.5"
							whiteSpace="nowrap"
						>
							{label}
							{infoTip}
						</Progress.Label>
						<Progress.Track flex="1">
							<Progress.Range />
						</Progress.Track>
						<Progress.ValueText />
					</HStack>
				</Progress.Root>
			)}

			<HStack justify="space-between" gap="1" wrap="wrap">
				<Text fontSize="sm" fontWeight="medium">
					{primary}
				</Text>
				{secondary ? (
					<Text fontSize="sm" color="fg.muted">
						{secondary}
					</Text>
				) : null}
			</HStack>
			<HStack gap="1.5" color="fg.muted">
				<Icon size="sm">
					<CalendarClock />
				</Icon>
				<Text fontSize="sm">{t.resetsOn(resetsOn)}</Text>
			</HStack>

			{children}
		</Stack>
	);
}

/** The card a usage query fills, while it loads or after it failed. */
export function AiUsageCardFallback({
	title,
	isPending,
	onRetry,
}: {
	title: string;
	isPending: boolean;
	onRetry: () => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;

	return (
		<PreferenceCard title={title}>
			{isPending ? (
				<Text fontSize="sm" color="fg.muted">
					{t.loading}
				</Text>
			) : (
				<LoadFailed message={t.loadFailed} onRetry={onRetry} />
			)}
		</PreferenceCard>
	);
}

/** What could not be loaded, with a button to try again. */
export function LoadFailed({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;

	return (
		<Stack gap="3">
			<Text fontSize="sm" color="fg.muted">
				{message}
			</Text>
			<Button alignSelf="start" size="sm" variant="outline" onClick={onRetry}>
				{t.tryAgain}
			</Button>
		</Stack>
	);
}
