import {
	Box,
	HStack,
	Progress,
	Stack,
	StackSeparator,
	Text,
} from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import { translations } from "@/i18n/translations";
import { aiUsagePercent, formatTokenCount } from "@/lib/aiUsage";
import { LocaleAtom } from "@/utils/jotai/Locale";

export type UsageBreakdownRow = {
	key: string;
	/** The row's name; also the bar's accessible name. */
	label: string;
	/** Shown in place of `label`, such as a person's avatar, name and badges. */
	identity?: ReactNode;
	totalTokens: number;
	/** A line under the bar, such as a member's limit. */
	note?: string;
	/** A control at the end of the row, such as the member's limit select. */
	action?: ReactNode;
};

/**
 * One row per person or workspace: their tokens and a bar for their share of `limit`. With no limit (null) there is
 * no share to show, so only the tokens.
 */
export function UsageBreakdownList({
	rows,
	limit,
}: {
	rows: Array<UsageBreakdownRow>;
	limit: number | null;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;

	return (
		<Stack gap="0" separator={<StackSeparator />}>
			{rows.map((row) => (
				<Stack key={row.key} gap="1.5" py="2.5">
					{/* The name and the control share the top line, so the control gets the room the count had. */}
					<HStack justify="space-between" gap="3" minH="8">
						<Box flex="1" minW="0">
							{row.identity ?? (
								<Text fontSize="sm" fontWeight="medium" truncate>
									{row.label}
								</Text>
							)}
						</Box>
						{row.action}
					</HStack>
					<HStack gap="3">
						{limit === null ? null : (
							<Progress.Root
								flex="1"
								size="xs"
								value={aiUsagePercent(row.totalTokens, limit)}
								colorPalette="gray"
								aria-label={row.label}
							>
								<Progress.Track>
									<Progress.Range />
								</Progress.Track>
							</Progress.Root>
						)}
						<Text fontSize="xs" color="fg.muted" flexShrink={0}>
							{t.memberUsage(formatTokenCount(row.totalTokens, locale))}
						</Text>
					</HStack>
					{row.note ? (
						<Text fontSize="xs" color="fg.muted">
							{row.note}
						</Text>
					) : null}
				</Stack>
			))}
		</Stack>
	);
}
