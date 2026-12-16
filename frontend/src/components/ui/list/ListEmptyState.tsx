import { Button, EmptyState, VStack } from "@chakra-ui/react";
import { Archive, SearchX, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

/** Centered message inside a list: nothing yet, no search results or a load error. */
export function ListEmptyState({
	variant,
	title,
	description,
	action,
}: {
	variant: "empty" | "noResults" | "error";
	title: string;
	description?: string;
	action?: { label: string; onClick: () => void };
}) {
	const icon: Record<typeof variant, ReactNode> = {
		empty: <Archive />,
		noResults: <SearchX />,
		error: <TriangleAlert />,
	};

	return (
		<EmptyState.Root size="sm" py="12">
			<EmptyState.Content>
				<EmptyState.Indicator color="fg.subtle">
					{icon[variant]}
				</EmptyState.Indicator>
				<VStack textAlign="center" gap="1">
					<EmptyState.Title fontSize="md" color="fg">
						{title}
					</EmptyState.Title>
					{description && (
						<EmptyState.Description color="fg.muted" maxW="sm">
							{description}
						</EmptyState.Description>
					)}
				</VStack>
				{action && (
					<Button size="sm" variant="outline" onClick={action.onClick}>
						{action.label}
					</Button>
				)}
			</EmptyState.Content>
		</EmptyState.Root>
	);
}
