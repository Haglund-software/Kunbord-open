import {
	createListCollection,
	Portal,
	Select,
	Spinner,
} from "@chakra-ui/react";
import type { ReactNode } from "react";

/**
 * A person's role or permission as its badge, and a list to pick another from. For choices that are saved at once, so
 * only a pick from the open list counts: while it is closed, arrow keys and letters would change the value too, and
 * one stray key could make someone an admin.
 */
export function BadgeSelect<TValue extends string>({
	label,
	value,
	options,
	renderBadge,
	isSaving,
	disabled = false,
	onPick,
}: {
	/** The select's accessible name. Names the person, since every row has one. */
	label: string;
	value: TValue;
	options: ReadonlyArray<{ value: TValue; label: string }>;
	renderBadge: (value: TValue) => ReactNode;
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
			// Wide enough for the longest badge beside the arrow.
			minW="36"
			// The badge lines up with those of the rows without a select.
			ms="-2"
			disabled={disabled || isSaving}
			value={[value]}
			onSelect={(details) => {
				const next = options.find((option) => option.value === details.value);
				if (next && next.value !== value) onPick(next.value);
			}}
			positioning={{ sameWidth: false }}
		>
			<Select.HiddenSelect />
			<Select.Control>
				<Select.Trigger aria-label={label} ps="2">
					<Select.ValueText>{renderBadge(value)}</Select.ValueText>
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
								{renderBadge(item.value)}
								<Select.ItemIndicator />
							</Select.Item>
						))}
					</Select.Content>
				</Select.Positioner>
			</Portal>
		</Select.Root>
	);
}
