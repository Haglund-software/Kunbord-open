import { Alert, Button, Flex, Heading, Text, VStack } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Reserves roughly a card's height, so the footer doesn't jump while the page loads what it needs. */
const AUTH_CARD_MIN_H = "480px";

/** Centers an auth card on the page. */
export function AuthPageLayout({ children }: { children: ReactNode }) {
	return (
		<Flex
			as="main"
			flex="1"
			justify="center"
			align="flex-start"
			px="4"
			py={{ base: "8", md: "16" }}
			minH={AUTH_CARD_MIN_H}
		>
			{children}
		</Flex>
	);
}

/** The card on every auth page: a heading, an optional line under it, the form, and a footer line. */
export function AuthCard({
	title,
	description,
	children,
	footer,
}: {
	title: string;
	description?: ReactNode;
	children?: ReactNode;
	footer?: ReactNode;
}) {
	return (
		<VStack
			as="section"
			align="stretch"
			gap="6"
			w="full"
			maxW="md"
			borderWidth="1px"
			borderColor="border"
			rounded="lg"
			bg="bg.panel"
			p={{ base: "6", md: "8" }}
		>
			<VStack align="stretch" gap="2">
				<Heading as="h1" size="xl" textWrap="balance">
					{title}
				</Heading>
				{description ? (
					<Text color="fg.muted" textWrap="pretty">
						{description}
					</Text>
				) : null}
			</VStack>
			{children}
			{footer ? (
				<Text fontSize="sm" color="fg.muted" textAlign="center">
					{footer}
				</Text>
			) : null}
		</VStack>
	);
}

/** A form's error or confirmation, announced to screen readers when it appears. */
export function AuthAlert({
	status,
	children,
}: {
	status: "error" | "success" | "info";
	children: ReactNode;
}) {
	return (
		<Alert.Root status={status} size="sm" rounded="md">
			<Alert.Indicator />
			<Alert.Content>
				<Alert.Description textWrap="pretty">{children}</Alert.Description>
			</Alert.Content>
		</Alert.Root>
	);
}

export function AuthCardFallback({ text }: { text?: string }) {
	const locale = useAtomValue(LocaleAtom);
	return (
		<SimpleLoader
			text={text ?? translations[locale].common.loading}
			minH={AUTH_CARD_MIN_H}
		/>
	);
}

/** For a page that could not load what it needs from the API. */
export function AuthUnreachableCard({
	title,
	onRetry,
	retrying,
}: {
	title: string;
	onRetry: () => void;
	retrying: boolean;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].authPages;

	return (
		<AuthCard title={title}>
			<AuthAlert status="error">{t.unreachable}</AuthAlert>
			<Button variant="outline" loading={retrying} onClick={onRetry}>
				{t.retry}
			</Button>
		</AuthCard>
	);
}
