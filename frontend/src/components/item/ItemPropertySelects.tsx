import type { SystemStyleObject } from "@chakra-ui/react";
import {
	Box,
	createListCollection,
	HStack,
	Icon,
	Portal,
	Select,
	Text,
} from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import type { KeyboardEvent, ReactNode } from "react";
import { CollaboratorAvatar } from "@/components/ui/common/CollaboratorAvatar";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import { translations } from "@/i18n/translations";
import {
	isPriority,
	PRIORITIES_HIGH_TO_LOW,
	PRIORITY_PRESENTATION,
} from "@/lib/priorityPresentation";
import type { Category } from "@/lib/types/category";
import { Priorities } from "@/lib/types/item";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import { resolveWorkspaceAccessDisplayName } from "@/lib/userDisplay";
import { LocaleAtom } from "@/utils/jotai/Locale";

const NO_CATEGORY = "__none__";
const UNASSIGNED = "__unassigned__";

interface PropertyOption {
	label: string;
	value: string;
	/** The option for having no value, such as "No category". */
	isNone?: boolean;
}

/** A trigger of the caller's own, for selects outside a form. */
export interface CustomSelectTrigger {
	/**
	 * Renders a `Select.Trigger`. `value` is the chosen option as the list shows
	 * it, or null when there is none to show.
	 */
	render: (value: ReactNode | null) => ReactNode;
	/** Sizes the select in the caller's layout. */
	css?: SystemStyleObject;
}

interface PropertySelectProps<T extends PropertyOption> {
	id?: string;
	ariaLabel: string;
	options: Array<T>;
	/** Undefined ticks no option, for items that don't share a value. */
	value: string | undefined;
	disabled?: boolean;
	trigger?: CustomSelectTrigger;
	renderItem: (item: T) => ReactNode;
	onChange: (value: string) => void;
}

/** What one property's select takes, whichever property it is. */
interface ItemPropertySelectProps<T> {
	id?: string;
	disabled?: boolean;
	/** Undefined ticks no option, for items that don't share a value. */
	value: T | undefined;
	trigger?: CustomSelectTrigger;
	onChange: (value: T) => void;
}

/**
 * On a closed list, the select changes its value on these keys and on letters.
 * That suits a form, but not a trigger that saves each change at once.
 */
const VALUE_CHANGING_KEYS = new Set(["ArrowLeft", "ArrowRight", "Home", "End"]);

function ignoreValueChangingKeys(event: KeyboardEvent) {
	const isLetter =
		event.key.length === 1 &&
		event.key !== " " &&
		!event.ctrlKey &&
		!event.metaKey;
	// The select skips events that are already handled.
	if (isLetter || VALUE_CHANGING_KEYS.has(event.key)) event.preventDefault();
}

export function PropertySelect<T extends PropertyOption>({
	id,
	ariaLabel,
	options,
	value,
	disabled,
	trigger,
	renderItem,
	onChange,
}: PropertySelectProps<T>) {
	const collection = createListCollection({ items: options });

	return (
		<Select.Root
			ids={id ? { trigger: id } : undefined}
			collection={collection}
			size="sm"
			css={trigger?.css}
			disabled={disabled}
			value={value === undefined ? [] : [value]}
			positioning={{ strategy: "fixed", sameWidth: !trigger }}
			onValueChange={(details) => {
				const next = details.value[0];
				if (!next) return;
				onChange(next);
			}}
		>
			<Select.HiddenSelect />
			{trigger ? (
				<Select.Control flex="1" onKeyDownCapture={ignoreValueChangingKeys}>
					<Select.Context>
						{(select) => {
							const selected = select.selectedItems[0] as T | undefined;
							return trigger.render(
								selected && !selected.isNone ? renderItem(selected) : null,
							);
						}}
					</Select.Context>
				</Select.Control>
			) : (
				<Select.Control>
					<Select.Trigger aria-label={ariaLabel} overflow="hidden">
						<Select.ValueText>
							<Select.Context>
								{(select) => {
									const selected = select.selectedItems[0] as T | undefined;
									if (!selected) return null;
									return renderItem(selected);
								}}
							</Select.Context>
						</Select.ValueText>
					</Select.Trigger>
					<Select.IndicatorGroup>
						<Select.Indicator />
					</Select.IndicatorGroup>
				</Select.Control>
			)}
			<Portal>
				<Select.Positioner>
					{/* Under a narrow trigger the list is as wide as its options. */}
					<Select.Content
						{...(trigger && {
							minW: "max(var(--reference-width), 12rem)",
							maxW: "min(20rem, var(--available-width))",
						})}
					>
						{collection.items.map((item) => (
							<Select.Item item={item} key={item.value}>
								{renderItem(item)}
								<Select.ItemIndicator />
							</Select.Item>
						))}
					</Select.Content>
				</Select.Positioner>
			</Portal>
		</Select.Root>
	);
}

export function OptionLabel({
	label,
	leading,
	trailing,
}: {
	label: string;
	leading?: ReactNode;
	trailing?: ReactNode;
}) {
	return (
		<HStack gap="2" minW={0} w="full">
			{leading}
			<Text truncate fontSize="sm" flex="1" textAlign="start">
				{label}
			</Text>
			{trailing}
		</HStack>
	);
}

export function ColorDot({ hex }: { hex: string | null }) {
	if (!hex) return <Box boxSize="2.5" flexShrink={0} />;
	return (
		<Box boxSize="2.5" rounded="full" bg={hex} flexShrink={0} aria-hidden />
	);
}

export function PrioritySelect({
	value,
	onChange,
	...select
}: ItemPropertySelectProps<Priorities>) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item;

	return (
		<PropertySelect
			{...select}
			ariaLabel={t.priority.heading}
			options={PRIORITIES_HIGH_TO_LOW.map((level) => ({
				value: String(level),
				priority: level,
				label: t.priorities[PRIORITY_PRESENTATION[level].labelKey],
				isNone: level === Priorities.None,
			}))}
			value={value === undefined ? undefined : String(value)}
			renderItem={(item) => {
				const presentation = PRIORITY_PRESENTATION[item.priority];
				const Glyph = presentation.icon;
				return (
					<OptionLabel
						label={item.label}
						leading={
							<Icon size="sm" color={presentation.color} flexShrink={0}>
								<Glyph />
							</Icon>
						}
					/>
				);
			}}
			onChange={(next) => {
				const parsed = Number(next);
				if (isPriority(parsed)) onChange(parsed);
			}}
		/>
	);
}

interface CategoryOption extends PropertyOption {
	hex: string | null;
}

export function CategorySelect({
	categories,
	value,
	onChange,
	...select
}: ItemPropertySelectProps<string | null> & { categories: Array<Category> }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.category;

	const options: Array<CategoryOption> = [
		{ value: NO_CATEGORY, label: t.none, hex: null, isNone: true },
		...categories.map((category) => ({
			value: category.id,
			label: category.name,
			hex:
				STATIC_BOARD_COLORS.find((color) => color.id === category.colorTagId)
					?.hexCode ?? null,
		})),
	];
	if (value && !options.some((option) => option.value === value)) {
		options.push({ value, label: value, hex: null });
	}

	return (
		<PropertySelect
			{...select}
			ariaLabel={t.heading}
			options={options}
			value={value === null ? NO_CATEGORY : value}
			renderItem={(item) => (
				<OptionLabel label={item.label} leading={<ColorDot hex={item.hex} />} />
			)}
			onChange={(next) => onChange(next === NO_CATEGORY ? null : next)}
		/>
	);
}

interface AssigneeOption extends PropertyOption {
	hex: string | null;
	showAvatar: boolean;
}

export function AssigneeSelect({
	collaborators,
	collaboratorsPending,
	value,
	onChange,
	...select
}: ItemPropertySelectProps<string | null> & {
	collaborators: Array<WorkspaceAccess>;
	collaboratorsPending: boolean;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.assignee;

	const options: Array<AssigneeOption> = [
		{
			value: UNASSIGNED,
			label: t.unassigned,
			hex: null,
			showAvatar: false,
			isNone: true,
		},
		...collaborators.map((access) => ({
			value: access.userId,
			label: resolveWorkspaceAccessDisplayName(access),
			hex: access.avatarColor?.hexCode ?? null,
			showAvatar: true,
		})),
	];
	if (value && !options.some((option) => option.value === value)) {
		options.push({
			value,
			label: collaboratorsPending ? t.loading : t.formerCollaborator,
			hex: null,
			showAvatar: false,
		});
	}

	return (
		<PropertySelect
			{...select}
			ariaLabel={t.heading}
			options={options}
			value={value === null ? UNASSIGNED : value}
			renderItem={(item) => (
				<OptionLabel
					label={item.label}
					leading={
						item.showAvatar ? (
							<CollaboratorAvatar
								size="xs"
								name={item.label}
								avatarUrl={undefined}
								hexCode={item.hex ?? undefined}
							/>
						) : undefined
					}
				/>
			)}
			onChange={(next) => onChange(next === UNASSIGNED ? null : next)}
		/>
	);
}
