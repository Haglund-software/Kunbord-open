import {
	Box,
	Button,
	Code,
	Collapsible,
	HStack,
	Separator,
	Stack,
	Switch,
	Text,
} from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { ChevronDown } from "lucide-react";
import { translations } from "@/i18n/translations";
import type { AnalyticsOptions } from "@/lib/consent/privacyChoices";
import { NO_ANALYTICS } from "@/lib/consent/privacyChoices";
import type { StoredItem } from "@/lib/consent/storageInventory";
import {
	ESSENTIAL_COOKIES,
	ESSENTIAL_LOCAL_STORAGE,
} from "@/lib/consent/storageInventory";
import { LocaleAtom } from "@/utils/jotai/Locale";

function OptionRow({
	id,
	label,
	description,
	checked,
	disabled,
	alwaysOn,
	indent,
	onCheckedChange,
}: {
	id: string;
	label: string;
	description: string;
	checked: boolean;
	disabled: boolean;
	/**
	 * Locked on, not inactive: its label keeps full contrast instead of the
	 * disabled dimming (3.7:1 in light mode).
	 */
	alwaysOn?: boolean;
	indent?: boolean;
	onCheckedChange?: (checked: boolean) => void;
}) {
	const descriptionId = `${id}-description`;
	return (
		<Switch.Root
			display="flex"
			w="full"
			justifyContent="space-between"
			alignItems="flex-start"
			gap="4"
			py="3"
			ps={indent ? "5" : "0"}
			checked={checked}
			disabled={disabled}
			onCheckedChange={(e) => onCheckedChange?.(e.checked)}
		>
			<Stack gap="0.5">
				<Switch.Label
					fontSize="sm"
					fontWeight="medium"
					_disabled={alwaysOn ? { opacity: 1 } : undefined}
				>
					{label}
				</Switch.Label>
				<Text id={descriptionId} fontSize="sm" color="fg.muted">
					{description}
				</Text>
			</Stack>
			<Switch.HiddenInput aria-describedby={descriptionId} />
			<Switch.Control flexShrink={0} mt="0.5">
				<Switch.Thumb />
			</Switch.Control>
		</Switch.Root>
	);
}

function StoredItemList({
	title,
	items,
}: {
	title: string;
	items: Array<StoredItem>;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.privacyChoices.storage.items;
	return (
		<Stack gap="2">
			<Text
				fontSize="xs"
				fontWeight="semibold"
				color="fg.muted"
				textTransform="uppercase"
				letterSpacing="wider"
			>
				{title}
			</Text>
			<Stack as="ul" gap="3" listStyleType="none" ms="0">
				{items.map((item) => (
					<Stack
						as="li"
						key={`${item.host ?? ""}/${item.names.join()}`}
						gap="0.5"
					>
						<HStack gap="1.5" flexWrap="wrap">
							{item.names.map((name) => (
								<Code key={name} size="sm">
									{name}
								</Code>
							))}
						</HStack>
						<Text fontSize="xs">{t[item.text].purpose}</Text>
						<Text fontSize="xs" color="fg.muted">
							{[item.provider, item.host, t[item.text].duration]
								.filter(Boolean)
								.join(" · ")}
						</Text>
					</Stack>
				))}
			</Stack>
		</Stack>
	);
}

/**
 * Names every essential key and cookie, as the Cookie Policy promises. The
 * label and the left rule tie the list to the Essential switch above it.
 */
function StorageDetails() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.privacyChoices.storage;
	const count = ESSENTIAL_LOCAL_STORAGE.length + ESSENTIAL_COOKIES.length;
	return (
		<Collapsible.Root>
			<Collapsible.Trigger asChild>
				<Button
					variant="plain"
					size="xs"
					px="0"
					color="fg.muted"
					css={{
						"& svg": { transition: "transform 0.15s ease" },
						"&[data-state=open] svg": { transform: "rotate(180deg)" },
					}}
				>
					{`${t.toggle} (${count})`}
					<ChevronDown />
				</Button>
			</Collapsible.Trigger>
			<Collapsible.Content>
				<Stack
					gap="4"
					mt="2"
					mb="1"
					ps="3"
					borderStartWidth="2px"
					borderColor="border.emphasized"
				>
					<Text fontSize="xs" color="fg.muted">
						{t.scope}
					</Text>
					<StoredItemList
						title={t.localStorage}
						items={ESSENTIAL_LOCAL_STORAGE}
					/>
					<StoredItemList title={t.cookies} items={ESSENTIAL_COOKIES} />
				</Stack>
			</Collapsible.Content>
		</Collapsible.Root>
	);
}

/**
 * Essential storage (always on), the main usage statistics switch, and the
 * options under it, which are locked while statistics are off. Used by the
 * privacy dialog and by Settings.
 */
export function PrivacyOptionRows({
	idPrefix,
	value,
	disabled = false,
	onChange,
}: {
	idPrefix: string;
	value: AnalyticsOptions;
	disabled?: boolean;
	onChange: (next: AnalyticsOptions) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.privacyChoices.options;

	const setOption = (key: keyof AnalyticsOptions, checked: boolean) => {
		if (key === "analytics" && !checked) {
			onChange(NO_ANALYTICS);
			return;
		}
		onChange({ ...value, [key]: checked });
	};

	const subOptionsLocked = disabled || !value.analytics;

	return (
		<Stack gap="3">
			<Stack gap="0" separator={<Separator />}>
				<Box pb="2">
					<OptionRow
						id={`${idPrefix}-essential`}
						label={t.essential.label}
						description={t.essential.description}
						checked
						disabled
						alwaysOn
					/>
					<StorageDetails />
				</Box>
				<OptionRow
					id={`${idPrefix}-analytics`}
					label={t.analytics.label}
					description={t.analytics.description}
					checked={value.analytics}
					disabled={disabled}
					onCheckedChange={(checked) => setOption("analytics", checked)}
				/>
				<OptionRow
					id={`${idPrefix}-performance`}
					label={t.performance.label}
					description={t.performance.description}
					checked={value.analytics && value.performance}
					disabled={subOptionsLocked}
					indent
					onCheckedChange={(checked) => setOption("performance", checked)}
				/>
				<OptionRow
					id={`${idPrefix}-referrer`}
					label={t.referrer.label}
					description={t.referrer.description}
					checked={value.analytics && value.referrer}
					disabled={subOptionsLocked}
					indent
					onCheckedChange={(checked) => setOption("referrer", checked)}
				/>
				<OptionRow
					id={`${idPrefix}-device-details`}
					label={t.deviceDetails.label}
					description={t.deviceDetails.description}
					checked={value.analytics && value.deviceDetails}
					disabled={subOptionsLocked}
					indent
					onCheckedChange={(checked) => setOption("deviceDetails", checked)}
				/>
			</Stack>
			<Text fontSize="xs" color="fg.muted">
				{t.serverNote}
			</Text>
		</Stack>
	);
}
