import {
	createListCollection,
	HStack,
	IconButton,
	Portal,
	Select,
} from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Check } from "lucide-react";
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

/**
 * A member's monthly AI token limit in the workspace, as the permission select works: pick a value, then confirm
 * with the check, which is enabled only once the value changed.
 */
export function AiLimitSelector({
	name,
	value,
	savedLimit,
	isSaving,
	onValueChange,
	onSave,
}: {
	/** The member's name, for the select's and the button's accessible names. */
	name: string;
	value: number | null;
	savedLimit: number | null;
	isSaving: boolean;
	onValueChange: (limit: number | null) => void;
	onSave: () => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const compact = new Intl.NumberFormat(intlLocale(locale), {
		notation: "compact",
	});
	const collection = createListCollection({
		items: [
			...AI_LIMIT_PRESETS.map((preset) => ({
				value: String(preset),
				label: t.limitOption(formatTokenCount(preset, locale)),
				short: t.limitShort(compact.format(preset)),
			})),
			{ value: UNLIMITED, label: t.limitUnlimited, short: t.limitUnlimited },
		],
	});
	const hasChanges = value !== savedLimit;

	return (
		<HStack gap="2" flexShrink={0}>
			<Select.Root
				variant="ghost"
				collection={collection}
				size="sm"
				// Wide enough for the longest value ("Unlimited", "100K tokens") beside the arrow.
				minW="36"
				w="fit-content"
				disabled={isSaving}
				value={[toOptionValue(value)]}
				onValueChange={(details) => {
					const next = details.value[0];
					if (next) onValueChange(fromOptionValue(next));
				}}
				positioning={{ sameWidth: false }}
			>
				<Select.HiddenSelect />
				<Select.Control>
					<Select.Trigger aria-label={t.limitSelectAriaLabel(name)}>
						<Select.ValueText>
							{
								collection.items.find(
									(item) => item.value === toOptionValue(value),
								)?.short
							}
						</Select.ValueText>
					</Select.Trigger>
					<Select.IndicatorGroup>
						<Select.Indicator />
					</Select.IndicatorGroup>
				</Select.Control>
				<Portal>
					<Select.Positioner>
						<Select.Content minW="48">
							{collection.items.map((item) => (
								<Select.Item item={item} key={item.value}>
									{item.label}
									<Select.ItemIndicator />
								</Select.Item>
							))}
						</Select.Content>
					</Select.Positioner>
				</Portal>
			</Select.Root>

			<IconButton
				variant="outline"
				colorPalette="green"
				size="xs"
				aria-label={t.saveLimitAriaLabel(name)}
				disabled={!hasChanges || isSaving}
				loading={isSaving}
				onClick={onSave}
			>
				<Check />
			</IconButton>
		</HStack>
	);
}
