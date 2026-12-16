import { CloseButton, Flex, HStack, Text } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { MOBILE_APP_DOCK_HEIGHT } from "@/components/ui/common/mobileAppDock";

interface SelectionBarProps {
	/** For example "3 selected". Also names the region for screen readers. */
	label: string;
	clearLabel: string;
	onClear: () => void;
	/** Shown instead of the actions, for example when over a bulk limit. */
	warning?: string | null;
	/** Action buttons. */
	children: ReactNode;
}

/** Floats above the mobile dock (or the page bottom on desktop) while list items are selected. */
export function SelectionBar({
	label,
	clearLabel,
	onClear,
	warning,
	children,
}: SelectionBarProps) {
	return (
		<Flex
			role="region"
			aria-label={label}
			position="sticky"
			bottom={{
				base: `calc(${MOBILE_APP_DOCK_HEIGHT} + env(safe-area-inset-bottom, 0px) + 0.5rem)`,
				lg: "4",
			}}
			zIndex="sticky"
			align="center"
			gap="2"
			ps="2"
			pe="3"
			py="2"
			rounded="lg"
			borderWidth="1px"
			borderColor="border"
			bg="bg.panel"
			shadow="md"
			animationName="fade-in, slide-from-bottom"
			animationDuration="fast"
		>
			<CloseButton size="sm" aria-label={clearLabel} onClick={onClear} />
			<Text
				fontSize="sm"
				fontWeight="medium"
				fontVariantNumeric="tabular-nums"
				flex="1"
				minW="0"
				truncate
			>
				{label}
			</Text>
			{warning ? (
				<Text fontSize="xs" color="fg.muted" textAlign="end">
					{warning}
				</Text>
			) : (
				<HStack gap="2">{children}</HStack>
			)}
		</Flex>
	);
}
