import type { LucideIcon } from "lucide-react";
import {
	ArrowDown,
	ArrowUp,
	ChevronsDown,
	ChevronsUp,
	CircleMinus,
	Equal,
} from "lucide-react";
import type { ITranslations } from "@/i18n/ITranslations";
import { Priorities } from "@/lib/types/item";

interface PriorityPresentation {
	color: string;
	bg: string;
	border: string;
	icon: LucideIcon;
	labelKey: keyof ITranslations["item"]["priorities"];
}

/** Colors, icon and label key for each priority, shared by pickers, selects and chips. */
export const PRIORITY_PRESENTATION: Record<Priorities, PriorityPresentation> = {
	[Priorities.Highest]: {
		color: "red.500",
		bg: "red.500/15",
		border: "red.500/30",
		icon: ChevronsUp,
		labelKey: "highest",
	},
	[Priorities.High]: {
		color: "orange.500",
		bg: "orange.500/15",
		border: "orange.500/30",
		icon: ArrowUp,
		labelKey: "high",
	},
	[Priorities.Medium]: {
		color: "blue.500",
		bg: "blue.500/15",
		border: "blue.500/30",
		icon: Equal,
		labelKey: "medium",
	},
	[Priorities.Low]: {
		color: "gray.500",
		bg: "gray.500/15",
		border: "gray.500/25",
		icon: ArrowDown,
		labelKey: "low",
	},
	[Priorities.Lowest]: {
		color: "gray.500",
		bg: "gray.500/15",
		border: "gray.500/25",
		icon: ChevronsDown,
		labelKey: "lowest",
	},
	[Priorities.None]: {
		color: "fg.muted",
		bg: "transparent",
		border: "border.muted",
		icon: CircleMinus,
		labelKey: "none",
	},
};

/** Display order: Highest first, None last. */
export const PRIORITIES_HIGH_TO_LOW: ReadonlyArray<Priorities> = [
	Priorities.Highest,
	Priorities.High,
	Priorities.Medium,
	Priorities.Low,
	Priorities.Lowest,
	Priorities.None,
];

export function isPriority(value: number): value is Priorities {
	return value in PRIORITY_PRESENTATION;
}
