import { Button, HStack, Icon, SimpleGrid, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import { translations } from "@/i18n/translations";
import {
	PRIORITIES_HIGH_TO_LOW,
	PRIORITY_PRESENTATION,
} from "@/lib/priorityPresentation";
import { Priorities } from "@/lib/types/item";
import { LocaleAtom } from "@/utils/jotai/Locale";

// PRIORITIES_HIGH_TO_LOW is the order `items` is built in, so the index matches.
const indexForValue = (v: Priorities | null) => {
	const idx = PRIORITIES_HIGH_TO_LOW.indexOf(v ?? Priorities.None);
	return idx === -1 ? 0 : idx;
};

interface PriorityPickerProps {
	value: Priorities | null;
	onChange: (priority: Priorities) => void;
	disabled?: boolean;
}

export function PriorityPicker({
	value,
	onChange,
	disabled = false,
}: PriorityPickerProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item;
	const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

	const items = PRIORITIES_HIGH_TO_LOW.map((priority) => ({
		value: priority,
		...PRIORITY_PRESENTATION[priority],
		label: t.priorities[PRIORITY_PRESENTATION[priority].labelKey],
	}));

	const [focusedIndex, setFocusedIndex] = useState(() => indexForValue(value));

	useEffect(() => {
		setFocusedIndex(indexForValue(value));
	}, [value]);

	return (
		<SimpleGrid
			columns={{ mdTo2xl: 6, md: 6, sm: 4, smDown: 3 }}
			gap={1}
			w="full"
			role="radiogroup"
			aria-label={t.priority.heading}
		>
			{items.map((item, i) => {
				const isActive = (value ?? Priorities.None) === item.value;
				const IconComponent = item.icon;
				return (
					<Button
						key={item.value}
						ref={(el) => {
							buttonRefs.current[i] = el;
						}}
						role="radio"
						aria-checked={isActive}
						disabled={disabled}
						tabIndex={disabled || focusedIndex !== i ? -1 : 0}
						w="full"
						size="sm"
						h="10"
						variant="outline"
						bg={isActive ? item.bg : "transparent"}
						borderColor={isActive ? item.border : "border.muted"}
						color={item.color}
						_hover={{ bg: "bg.emphasized", borderColor: item.color }}
						px={1}
						onClick={() => {
							if (disabled) return;
							onChange(item.value);
							setFocusedIndex(i);
						}}
						onKeyDown={(e: React.KeyboardEvent<HTMLButtonElement>) => {
							if (e.key === "ArrowRight" || e.key === "ArrowDown") {
								e.preventDefault();
								const next = (i + 1) % items.length;
								setFocusedIndex(next);
								buttonRefs.current[next]?.focus();
							} else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
								e.preventDefault();
								const prev = (i - 1 + items.length) % items.length;
								setFocusedIndex(prev);
								buttonRefs.current[prev]?.focus();
							}
						}}
					>
						<HStack align="center" gap={4} w="full">
							<Icon size="sm" asChild>
								<IconComponent />
							</Icon>
							<Text
								ms={0}
								fontSize="sm"
								fontWeight="medium"
								color="fg"
								lineClamp={1}
							>
								{item.label}
							</Text>
						</HStack>
					</Button>
				);
			})}
		</SimpleGrid>
	);
}
