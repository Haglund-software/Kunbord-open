import {
	Box,
	Button,
	Grid,
	GridItem,
	HStack,
	Input,
	Text,
} from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Eraser } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { translations } from "@/i18n/translations";
import type { BoardColor } from "@/lib/types/board";
import type { Category } from "@/lib/types/category";
import { LocaleAtom } from "@/utils/jotai/Locale";
import {
	CATEGORY_PICKER_COLUMNS,
	getCategoryLayoutItems,
	shouldWrapCategoryName,
	TALL_CATEGORY_NAME_LENGTH,
} from "./categoryPickerLayout";

export interface CategoryPickerProps {
	categories: Array<Category>;
	boardColors: Array<BoardColor>;
	emptyState?: ReactNode;
	disabled?: boolean;
	currentCategoryId: string | null | undefined;
	onSelect: (categoryId: string | null) => void;
}

const SEARCH_THRESHOLD = 6;
const HEX_COLOR_PATTERN = /^#[\dA-Fa-f]{6}$/;

interface CategoryOptionButtonProps {
	category: Category;
	categoryColor: string;
	focusRingColor: string;
	activeBorderColor: string;
	hoverBorderColor: string;
	isActive: boolean;
	/** True when `resolvedHex` is a valid #RRGGBB from the board palette */
	hasHex: boolean;
	/** Valid #RRGGBB when `hasHex`; used for active / hover tint */
	resolvedHex: string | null;
	tabIndex: number;
	setButtonRef: (el: HTMLButtonElement | null) => void;
	onSelect: () => void;
	onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
	colSpan: number;
	isTall: boolean;
	disabled?: boolean;
}

function CategoryOptionButton({
	category,
	categoryColor,
	focusRingColor,
	activeBorderColor,
	hoverBorderColor,
	isActive,
	hasHex,
	resolvedHex,
	tabIndex,
	setButtonRef,
	onSelect,
	onKeyDown,
	colSpan,
	isTall,
	disabled = false,
}: CategoryOptionButtonProps) {
	const activeBg =
		isActive && hasHex && resolvedHex
			? `${resolvedHex}42`
			: isActive
				? "bg.emphasized"
				: "transparent";
	const wrapName = shouldWrapCategoryName(category.name, colSpan);
	const tightGap = colSpan <= 4;

	return (
		<GridItem mt={0} colSpan={colSpan}>
			<Button
				ref={setButtonRef}
				tabIndex={disabled ? -1 : tabIndex}
				disabled={disabled}
				type="button"
				w="full"
				size={{ base: "xs", md: "sm" }}
				minH={{
					base: isTall ? "10" : "8",
					md: isTall ? "14" : "10",
				}}
				h="auto"
				py={{ base: "1", md: "2" }}
				variant="outline"
				justifyContent="flex-start"
				bg={activeBg}
				borderColor={isActive ? activeBorderColor : "border"}
				role="radio"
				aria-checked={isActive}
				_hover={{
					bg: isActive
						? hasHex && resolvedHex
							? `${resolvedHex}58`
							: "bg.muted"
						: "bg.muted",
					borderColor: isActive ? activeBorderColor : hoverBorderColor,
				}}
				_focusVisible={{ boxShadow: `0 0 0 2px ${focusRingColor}` }}
				onClick={onSelect}
				onKeyDown={onKeyDown}
			>
				<HStack align="center" w="full" gap={tightGap ? 1 : 2} minW={0}>
					<Box
						ms="-2"
						w={{ base: "0.7rem", md: "0.9rem" }}
						h={{ base: "0.7rem", md: "0.9rem" }}
						flexShrink={0}
						rounded="full"
						bg={categoryColor}
					/>
					<Text
						p="0"
						ms="0"
						flex="1"
						minW={0}
						overflow="hidden"
						fontSize={{ base: "xs", md: "sm" }}
						color="fg"
						lineClamp={wrapName ? 2 : 1}
						lineHeight="short"
						overflowWrap={wrapName ? "break-word" : "normal"}
						textAlign="left"
						whiteSpace={wrapName ? "normal" : "nowrap"}
						truncate={!wrapName}
					>
						{category.name}
					</Text>
				</HStack>
			</Button>
		</GridItem>
	);
}

export function CategoryPicker({
	categories,
	boardColors,
	emptyState,
	disabled = false,
	currentCategoryId,
	onSelect,
}: CategoryPickerProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.category;
	const [searchQuery, setSearchQuery] = useState("");
	const shouldShowSearch = categories.length > SEARCH_THRESHOLD;
	const filteredCategories = useMemo(() => {
		const normalizedQuery = shouldShowSearch
			? searchQuery.trim().toLocaleLowerCase(locale)
			: "";

		if (!normalizedQuery) return categories;

		return categories.filter((category) =>
			category.name.toLocaleLowerCase(locale).includes(normalizedQuery),
		);
	}, [categories, locale, searchQuery, shouldShowSearch]);
	const categoryLayoutItems = useMemo(
		() => getCategoryLayoutItems(filteredCategories),
		[filteredCategories],
	);
	const total = 1 + filteredCategories.length;
	const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
	const [focusedIndex, setFocusedIndex] = useState(0);

	useEffect(() => {
		buttonRefs.current.length = total;
	}, [total]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: categories.length resets the focus when a category is added or removed, even if the filtered count stays the same.
	useEffect(() => {
		setFocusedIndex(searchQuery && filteredCategories.length > 0 ? 1 : 0);
	}, [categories.length, filteredCategories.length, searchQuery]);

	useEffect(() => {
		if (!shouldShowSearch) setSearchQuery("");
	}, [shouldShowSearch]);

	useEffect(() => {
		setFocusedIndex((currentIndex) => Math.min(currentIndex, total - 1));
	}, [total]);

	const handleKey = useCallback(
		(e: KeyboardEvent<HTMLButtonElement>, i: number) => {
			let next: number | null = null;
			const findNearestItemInRow = (row: number, col: number) => {
				let nearestIndex = -1;
				let nearestDistance = Number.POSITIVE_INFINITY;

				categoryLayoutItems.forEach((item, index) => {
					if (item.row !== row) return;

					const itemEndCol = item.col + item.span - 1;
					const distance =
						col < item.col
							? item.col - col
							: col > itemEndCol
								? col - itemEndCol
								: 0;

					if (distance < nearestDistance) {
						nearestIndex = index;
						nearestDistance = distance;
					}
				});

				return nearestIndex === -1 ? null : nearestIndex + 1;
			};

			switch (e.key) {
				case "ArrowRight":
					next = (i + 1) % total;
					break;
				case "ArrowLeft":
					next = (i - 1 + total) % total;
					break;
				case "ArrowDown":
					if (i === 0) {
						next = total > 1 ? 1 : 0;
					} else {
						const currentItem = categoryLayoutItems[i - 1];
						next = findNearestItemInRow(currentItem.row + 1, currentItem.col);
					}
					break;
				case "ArrowUp":
					if (i === 0) {
						next = 0;
					} else {
						const currentItem = categoryLayoutItems[i - 1];
						next =
							currentItem.row > 0
								? findNearestItemInRow(currentItem.row - 1, currentItem.col)
								: 0;
					}
					break;
				case "Home":
					next = 0;
					break;
				case "End":
					next = total - 1;
					break;
			}

			if (next !== null) {
				e.preventDefault();
				setFocusedIndex(next);
				buttonRefs.current[next]?.focus();
			}
		},
		[categoryLayoutItems, total],
	);

	return (
		<>
			<Button
				ref={(el) => {
					buttonRefs.current[0] = el;
				}}
				tabIndex={disabled || focusedIndex !== 0 ? -1 : 0}
				disabled={disabled}
				w="full"
				size="sm"
				variant="outline"
				color="fg"
				type="button"
				aria-label={t.clearCategory}
				onClick={() => onSelect(null)}
				onKeyDown={(e) => handleKey(e, 0)}
			>
				<Eraser />
				{t.clearCategory}
			</Button>

			{shouldShowSearch && (
				<Input
					aria-label={t.searchCategory}
					mt={2}
					mb={3}
					size="sm"
					placeholder={t.searchCategory}
					value={searchQuery}
					disabled={disabled}
					onChange={(e) => setSearchQuery(e.target.value)}
				/>
			)}

			{categories.length === 0 && emptyState != null ? (
				emptyState
			) : filteredCategories.length === 0 ? (
				<Text aria-live="polite" color="fg.muted" fontSize="sm" pt={2}>
					{t.noMatchingCategories}
				</Text>
			) : (
				<Box maxH="200px" overflowY="auto" pe={1} w="full" px={1} pb={1}>
					<Grid
						templateColumns={`repeat(${CATEGORY_PICKER_COLUMNS}, 1fr)`}
						gap={{ base: 1, md: 2 }}
						pt={1}
						mb={1}
						mt={1}
						w="full"
						role="radiogroup"
						aria-label={t.subheading}
					>
						{categoryLayoutItems.map(({ category: cat, span }, idx) => {
							const i = idx + 1;
							const resolvedColor =
								boardColors.find((v) => v.id === cat.colorTagId)?.hexCode ??
								null;
							const catColor = resolvedColor ?? "fg.muted";
							const hasHexColor =
								resolvedColor !== null && HEX_COLOR_PATTERN.test(resolvedColor);
							const focusRingColor = hasHexColor
								? `${resolvedColor}55`
								: "#63b3ed";
							const activeBorderColor = hasHexColor
								? `${resolvedColor}80`
								: "border.emphasized";
							const hoverBorderColor = hasHexColor
								? `${resolvedColor}30`
								: "border.emphasized";
							const isActive =
								currentCategoryId !== undefined && currentCategoryId === cat.id;
							return (
								<CategoryOptionButton
									key={cat.id}
									category={cat}
									categoryColor={catColor}
									focusRingColor={focusRingColor}
									activeBorderColor={activeBorderColor}
									hoverBorderColor={hoverBorderColor}
									isActive={isActive}
									hasHex={hasHexColor}
									resolvedHex={hasHexColor ? resolvedColor : null}
									tabIndex={focusedIndex === i ? 0 : -1}
									setButtonRef={(el) => {
										buttonRefs.current[i] = el;
									}}
									onSelect={() => onSelect(cat.id)}
									onKeyDown={(e) => handleKey(e, i)}
									colSpan={span}
									isTall={cat.name.length > TALL_CATEGORY_NAME_LENGTH}
									disabled={disabled}
								/>
							);
						})}
					</Grid>
				</Box>
			)}
		</>
	);
}
