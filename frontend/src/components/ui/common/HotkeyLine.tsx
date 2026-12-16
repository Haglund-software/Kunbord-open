import { HStack, Text } from "@chakra-ui/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import type { ReactNode } from "react";
import { useMemo } from "react";

export function useModKeyLabel() {
	return useMemo(() => {
		if (typeof navigator === "undefined") return "Ctrl";
		return /Mac|iPhone|iPad/i.test(navigator.userAgent) ? "⌘" : "Ctrl";
	}, []);
}

interface HotkeyLineProps {
	keys: ReactNode;
	label: string;
}

export function HotkeyLine({ keys, label }: HotkeyLineProps) {
	return (
		<HStack gap="2" align="center" fontSize="xs" color="fg.muted">
			<HStack gap="0.5" display="inline-flex">
				{keys}
			</HStack>
			<Text>{label}</Text>
		</HStack>
	);
}

/**
 * Registers Mod+Enter for dialog primary actions.
 * Use `role: "create"` on the single create dialog (`conflictBehavior: "replace"`).
 * Use `role: "row"` on per-row dialogs (`conflictBehavior: "allow"`) so they do not
 * unregister the create handler when many instances mount.
 */
export function useDialogModEnter(
	onSubmit: () => void,
	options: { enabled: boolean; role: "create" | "row" },
) {
	useHotkey("Mod+Enter", onSubmit, {
		enabled: options.enabled,
		conflictBehavior: options.role === "create" ? "replace" : "allow",
	});
}
