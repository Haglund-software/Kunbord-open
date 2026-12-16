import { Button, Center, EmptyState } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { TriangleAlert } from "lucide-react";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";

type DefaultErrorProps = {
	message?: string;
	onRetry?: () => void;
	showRetry?: boolean;
	reset?: () => void;
	error?: Error;
};

export function DefaultError({
	message = "",
	onRetry,
	showRetry = false,
	reset,
}: DefaultErrorProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.error;
	const handleRetry = onRetry ?? reset ?? (() => window.location.reload());
	const canRetry = showRetry || !!reset;

	return (
		<Center minH="dvh">
			<EmptyState.Root>
				<EmptyState.Content>
					<EmptyState.Indicator color="red.500" fontSize="4xl">
						<TriangleAlert />
					</EmptyState.Indicator>
					<EmptyState.Title
						fontSize="sm"
						fontWeight="semibold"
						letterSpacing="widest"
						textTransform="uppercase"
						color="fg"
					>
						{t.title}
					</EmptyState.Title>
					{message ? (
						<EmptyState.Description
							fontSize="xs"
							color="fg.muted"
							textAlign="center"
							maxW="xs"
						>
							{message}
						</EmptyState.Description>
					) : null}
					{canRetry && (
						<Button
							size="sm"
							variant="subtle"
							colorPalette="red"
							mt="2"
							letterSpacing="wide"
							textTransform="uppercase"
							fontSize="xs"
							fontWeight="semibold"
							onClick={handleRetry}
						>
							{t.retry}
						</Button>
					)}
				</EmptyState.Content>
			</EmptyState.Root>
		</Center>
	);
}
