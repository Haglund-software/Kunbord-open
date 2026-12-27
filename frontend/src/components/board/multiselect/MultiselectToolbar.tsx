import { Button, Flex, Text } from "@chakra-ui/react";
import { useAtomValue, useSetAtom } from "jotai";
import { ListChecks, X } from "lucide-react";
import { translations } from "@/i18n/translations";
import {
	useMultiselectMode,
	useSelectedItemIds,
} from "@/utils/hooks/useMultiselectMode";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { multiselectActionRequestAtom } from "@/utils/jotai/Multiselect";
import { useMultiselectActionButtons } from "./useMultiselectActionButtons";

/** Desktop entry point for multiselect, for users who can edit items. The mobile dock has its own. */
export function MultiselectToolbar() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.multiselect;
	const { isActive, setActive } = useMultiselectMode();
	const count = useSelectedItemIds().size;
	const setAction = useSetAtom(multiselectActionRequestAtom);
	const buttons = useMultiselectActionButtons();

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
			{buttons.map(({ action, icon: IconComp, label }) => (
				<Button
					key={action}
					size="sm"
					variant="outline"
					disabled={count === 0}
					onClick={() => setAction(action)}
				>
					<IconComp />
					{label}
				</Button>
			))}
			<Button size="sm" variant="subtle" onClick={() => setActive(false)}>
				<X />
				{t.done}
			</Button>
		</Flex>
	);
}
