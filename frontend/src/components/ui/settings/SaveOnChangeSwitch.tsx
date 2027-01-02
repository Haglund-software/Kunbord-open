import { Switch } from "@chakra-ui/react";

/**
 * A switch that is saved at once. Read-only while it saves, not disabled, as `SaveOnPickSelect`: a disabled switch loses
 * the keyboard focus, and the next Tab would start from the top of the page.
 */
export function SaveOnChangeSwitch({
	label,
	checked,
	isSaving,
	disabled = false,
	size = "md",
	onChange,
}: {
	/** The switch's accessible name. Says whose it is, where the page has several alike. */
	label: string;
	checked: boolean;
	isSaving: boolean;
	/** Can't be changed at all, such as by someone without permission. */
	disabled?: boolean;
	size?: "sm" | "md";
	onChange: (checked: boolean) => void;
}) {
	return (
		<Switch.Root
			size={size}
			flexShrink={0}
			checked={checked}
			disabled={disabled}
			readOnly={isSaving}
			onCheckedChange={(e) => onChange(e.checked)}
		>
			<Switch.HiddenInput aria-label={label} aria-busy={isSaving} />
			<Switch.Control>
				<Switch.Thumb />
			</Switch.Control>
		</Switch.Root>
	);
}
