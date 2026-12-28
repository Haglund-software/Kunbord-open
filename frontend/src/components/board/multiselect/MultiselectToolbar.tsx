import {
	Box,
	Button,
	Flex,
	HStack,
	Icon,
	Select,
	Text,
} from "@chakra-ui/react";
import { useAtomValue, useSetAtom } from "jotai";
import type { LucideIcon } from "lucide-react";
import { Archive, ListChecks, X } from "lucide-react";
import { translations } from "@/i18n/translations";
import {
	useMultiselectMode,
	useSelectedItemIds,
} from "@/utils/hooks/useMultiselectMode";
import { useWorkspaceItemAccess } from "@/utils/hooks/useWorkspaceItemAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { archiveSelectedOpenAtom } from "@/utils/jotai/Multiselect";
import type { BulkPropertyTrigger } from "./BulkPropertySelects";
import { BulkPropertySelects } from "./BulkPropertySelects";

/** Shows the value the selected items share, or else the property's name. */
function ToolbarSelectTrigger({
	icon: Glyph,
	label,
	value,
}: BulkPropertyTrigger) {
	return (
		<>
			<Select.Trigger
				aria-label={label}
				_placeholderShown={{ color: "fg" }}
				_hover={{ bg: "bg.subtle" }}
			>
				{/* Clear of the chevron. */}
				<Box flex="1" minW="0" pe="5">
					{value ?? (
						<HStack gap="2">
							<Icon size="sm" color="fg.muted">
								<Glyph />
							</Icon>
							{label}
						</HStack>
					)}
				</Box>
			</Select.Trigger>
			<Select.IndicatorGroup>
				<Select.Indicator />
			</Select.IndicatorGroup>
		</>
	);
}

/** Hidden on narrower screens, where the search needs the space. */
function ActionIcon({ icon: Glyph }: { icon: LucideIcon }) {
	return (
		<Icon hideBelow="xl">
			<Glyph />
		</Icon>
	);
}

/** Desktop entry point for multiselect, for users who can edit items. The mobile dock has its own. */
export function MultiselectToolbar() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.multiselect;
	const { isActive, setActive } = useMultiselectMode();
	const count = useSelectedItemIds().size;
	const setArchiveOpen = useSetAtom(archiveSelectedOpenAtom);
	const { canDeleteItems } = useWorkspaceItemAccess();

	if (!isActive) {
		return (
			<Button
				size="sm"
				variant="outline"
				aria-label={t.enterAria}
				onClick={() => setActive(true)}
			>
				<ListChecks />
				{translations[locale].common.nav.dockSelect}
			</Button>
		);
	}

	return (
		<Flex
			role="toolbar"
			aria-label={t.toolbarAria}
			align="center"
			gap="2"
			animationName="fade-in, slide-from-right"
			animationDuration="moderate"
		>
			<Text
				fontSize="sm"
				color="fg.muted"
				fontVariantNumeric="tabular-nums"
				me="1"
			>
				{t.itemSelected(count)}
			</Text>
			{/* One width for every value, so the toolbar holds still. */}
			<BulkPropertySelects
				css={{ flex: "none", width: { base: "32", xl: "40" } }}
				renderTrigger={(property) => <ToolbarSelectTrigger {...property} />}
			/>
			{canDeleteItems && (
				<Button
					size="sm"
					variant="outline"
					disabled={count === 0}
					onClick={() => setArchiveOpen(true)}
				>
					<ActionIcon icon={Archive} />
					{t.archive}
				</Button>
			)}
			<Button size="sm" variant="subtle" onClick={() => setActive(false)}>
				<ActionIcon icon={X} />
				{t.done}
			</Button>
		</Flex>
	);
}
