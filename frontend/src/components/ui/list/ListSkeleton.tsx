import { Flex, Skeleton, SkeletonText, Stack } from "@chakra-ui/react";

/** Placeholder rows shaped like a list row while data loads. */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
	return (
		<Stack gap="0" aria-busy="true">
			{Array.from({ length: rows }, (_, index) => (
				<Flex
					// biome-ignore lint/suspicious/noArrayIndexKey: identical placeholder rows that never reorder; the index is their only identity.
					key={index}
					gap="3"
					px={{ base: 3, lg: 4 }}
					py="3"
					borderBottomWidth="1px"
					borderColor="border.muted"
					_last={{ borderBottomWidth: 0 }}
				>
					<Skeleton boxSize="4" rounded="sm" />
					<SkeletonText flex="1" noOfLines={2} gap="2" />
				</Flex>
			))}
		</Stack>
	);
}
