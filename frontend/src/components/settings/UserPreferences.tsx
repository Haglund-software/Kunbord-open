import { Card, HStack, Icon, Switch, Text, VStack } from "@chakra-ui/react";
import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { Tooltip } from "@/components/ui/common/tooltip";

export function InfoTooltip({ content }: { content: string }) {
	return (
		<Tooltip content={content} showArrow openDelay={150}>
			<Icon
				size="md"
				tabIndex={0}
				color="fg.subtle"
				cursor="help"
				transition="color 0.15s ease"
				_hover={{ color: "fg.muted" }}
			>
				<Info />
			</Icon>
		</Tooltip>
	);
}

export function PreferenceCard({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<Card.Root size={"sm"} variant={"elevated"} bg={"card"}>
			<Card.Header>{title}</Card.Header>
			<Card.Body>{children}</Card.Body>
		</Card.Root>
	);
}

export function ControlRow({
	label,
	description,
	children,
}: {
	label: string;
	description: string;
	children: ReactNode;
}) {
	return (
		<VStack align="start" gap="2.5" py="3">
			<HStack gap="1.5">
				<Text fontSize="sm" fontWeight="medium">
					{label}
				</Text>
				<InfoTooltip content={description} />
			</HStack>
			{children}
		</VStack>
	);
}

/** A switch under its label, to stand beside other `ControlRow`s. */
export function SwitchRow({
	label,
	description,
	checked,
	disabled,
	onChange,
}: {
	label: string;
	description: string;
	checked: boolean;
	disabled?: boolean;
	onChange: (checked: boolean) => void;
}) {
	return (
		<ControlRow label={label} description={description}>
			<Switch.Root
				size="md"
				// As tall as the segments beside it.
				h="9"
				disabled={disabled}
				checked={checked}
				onCheckedChange={(e) => onChange(e.checked)}
			>
				<Switch.HiddenInput aria-label={label} />
				<Switch.Control>
					<Switch.Thumb />
				</Switch.Control>
			</Switch.Root>
		</ControlRow>
	);
}

export function InlineToggle({
	label,
	description,
	checked,
	disabled,
	onCheckedChange,
}: {
	label: string;
	description: string;
	checked: boolean;
	disabled: boolean;
	onCheckedChange: (e: { checked: boolean }) => void;
}) {
	return (
		<HStack justify="space-between" py="4" minH="52px">
			<HStack gap="1.5">
				<Text fontSize="sm" fontWeight="medium">
					{label}
				</Text>
				<InfoTooltip content={description} />
			</HStack>
			<Switch.Root
				size="md"
				disabled={disabled}
				checked={checked}
				onCheckedChange={onCheckedChange}
			>
				<Switch.HiddenInput />
				<Switch.Control>
					<Switch.Thumb />
				</Switch.Control>
			</Switch.Root>
		</HStack>
	);
}
