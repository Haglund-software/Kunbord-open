import { HStack, IconButton, Text } from "@chakra-ui/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Page } from "@/lib/utils/paginate";

/** "1–20 of 42" with previous/next buttons. Hidden for an empty list. */
export function ListPagination<T>({
	page,
	rangeLabel,
	previousLabel,
	nextLabel,
	onPageChange,
}: {
	page: Page<T>;
	rangeLabel: string;
	previousLabel: string;
	nextLabel: string;
	onPageChange: (pageIndex: number) => void;
}) {
	if (page.total === 0) return null;

	return (
		<HStack justify="space-between" px={{ base: 3, lg: 4 }} py="2">
			<Text fontSize="sm" color="fg.muted" fontVariantNumeric="tabular-nums">
				{rangeLabel}
			</Text>
			{page.pageCount > 1 && (
				<HStack gap="1">
					<IconButton
						size="sm"
						variant="ghost"
						aria-label={previousLabel}
						disabled={page.pageIndex === 0}
						onClick={() => onPageChange(page.pageIndex - 1)}
					>
						<ChevronLeft />
					</IconButton>
					<IconButton
						size="sm"
						variant="ghost"
						aria-label={nextLabel}
						disabled={page.pageIndex >= page.pageCount - 1}
						onClick={() => onPageChange(page.pageIndex + 1)}
					>
						<ChevronRight />
					</IconButton>
				</HStack>
			)}
		</HStack>
	);
}
