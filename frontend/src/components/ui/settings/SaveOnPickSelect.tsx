import {
	createListCollection,
	Portal,
	Select,
	Spinner,
} from "@chakra-ui/react";
import type { ReactNode } from "react";

/**
 * A setting of one person in a table, such as their role, and a list to pick another value from. For choices that are
 * saved at once, so only a pick from the open list counts: while it is closed, arrow keys and letters would change the
 * value too, and one stray key could make someone an admin. Read-only while it saves, not disabled: a disabled select
 * loses the keyboard focus, and the next Tab would start from the top of the page.
 */
export function SaveOnPickSelect<TValue extends string>({
	label,
	value,
	options,
	renderValue,
	renderOption = renderValue,
	isSaving,
	disabled = false,
	onPick,
}: {
	/** The select's accessible name. Names the person, since every row has one. */
	label: string;
	value: TValue;
	options: ReadonlyArray<{ value: TValue; label: string }>;
	/** The current value, such as its badge. */
	renderValue: (value: TValue) => ReactNode;
	/** A value in the list, where it looks different there. */
	renderOption?: (value: TValue) => ReactNode;
	isSaving: boolean;
	disabled?: boolean;
	/** Called with another value than the current one. */
	onPick: (value: TValue) => void;
}) {
	const collection = createListCollection({ items: options });

	return (
		<Select.Root
			variant="ghost"
			collection={collection}
			size="sm"
			w="fit-content"
			// Wide enough for the longest value beside the arrow.
			minW="36"
			// Takes back the trigger's padding, so a badge lines up with those of the rows without a select.
			ms="-2"
			disabled={disabled}
			readOnly={isSaving}
			value={[value]}
			onSelect={(details) => {
				const next = options.find((option) => option.value === details.value);
				if (next && next.value !== value) onPick(next.value);
			}}
			positioning={{ sameWidth: false }}
		>
			<Select.HiddenSelect />
			<Select.Control>
				<Select.Trigger aria-label={label} aria-busy={isSaving} ps="2">
					<Select.ValueText>{renderValue(value)}</Select.ValueText>
				</Select.Trigger>
				<Select.IndicatorGroup>
					{isSaving ? <Spinner size="xs" /> : <Select.Indicator />}
				</Select.IndicatorGroup>
			</Select.Control>
			<Portal>
				<Select.Positioner>
					<Select.Content minW="40">
						{collection.items.map((item) => (
							<Select.Item item={item} key={item.value}>
								{renderOption(item.value)}
								<Select.ItemIndicator />
							</Select.Item>
						))}
					</Select.Content>
				</Select.Positioner>
			</Portal>
		</Select.Root>
	);
}
