import { Badge, Box, Button, Flex, Icon, Text, VStack } from "@chakra-ui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { RedirectToSignInPage } from "@/components/ui/auth/RedirectToSignInPage";
import { AppShell } from "@/components/ui/common/AppShell";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import { requireSession } from "@/lib/auth/guards";
import { useAuth } from "@/lib/auth/session";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import {
	joinWorkspaceInviteMutation,
	queryKeys,
	userInfoQuery,
	userWorkspacesQuery,
} from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

interface OnboardingRouteParams {
	id: string;
	token: string;
}

export const Route = createFileRoute("/onboarding")({
	ssr: false,
	beforeLoad: ({ context, location }) => requireSession(context, location),
	validateSearch: (search: Record<string, unknown>): OnboardingRouteParams => {
		return {
			id: (search.id as string) || "",
			token: (search.token as string) || "",
		};
	},
	head: () => ({
		meta: [
			{ title: translations.en.onboarding.title },
			{ name: "robots", content: "noindex, nofollow" },
		],
	}),
	component: OnboardingRouteComponent,
});

function OnboardingFrame({ children }: { children: ReactNode }) {
	return (
		<AppShell>
			<Flex flex="1" align="center" justify="center" px="4" py="10">
				<Box
					maxW="3xl"
					w="full"
					maxH="calc(100dvh - 10rem)"
					overflowY="auto"
					borderWidth="1px"
					borderColor="border"
					rounded="md"
					p="6"
				>
					{children}
				</Box>
			</Flex>
		</AppShell>
	);
}

function OnboardingRouteComponent() {
	const { isLoaded, isSignedIn } = useAuth();
	const locale = useAtomValue(LocaleAtom);
	const copy = translations[locale];
	const {
		data: userInfo,
		isPending,
		isError,
	} = useQuery(userInfoQuery(isSignedIn === true));

	if (!isLoaded || (isSignedIn && isPending)) {
		return (
			<AppShell>
				<SimpleLoader text={copy.common.signingIn} flex="1" />
			</AppShell>
		);
	}

	if (!isSignedIn) {
		return (
			<AppShell>
				<RedirectToSignInPage />
			</AppShell>
		);
	}

	// Every account has its username from sign-up, so the only step left is joining.
	if (isError || !userInfo) {
		return (
			<OnboardingFrame>
				<Text color="fg.muted">{copy.settings.profile.loadFailed}</Text>
			</OnboardingFrame>
		);
	}

	return <JoinStep username={userInfo.username} />;
}

function JoinPrompt({
	template,
	username,
}: {
	template: string;
	username: string;
}) {
	const [before, after = ""] = template.split("{{username}}");

	return (
		<Text textAlign="center" fontSize="lg" color="fg.muted">
			{before}
			<b>{username}</b>
			{after}
		</Text>
	);
}

function JoinStep({ username }: { username: string }) {
	const { id, token } = Route.useSearch();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const setSelectedWorkspaceId = useSetAtom(SelectedWorkspaceIdAtom);
	const locale = useAtomValue(LocaleAtom);
	const onboarding = translations[locale].onboarding;
	const [joinError, setJoinError] = useState<string | null>(null);
	const [joining, setJoining] = useState(false);
	const joinMutation = useMutation({
		...joinWorkspaceInviteMutation(),
		retry: 0,
	});
	const linkMissing = !id || !token;

	async function handleJoin() {
		if (linkMissing || joining) return;
		setJoining(true);
		setJoinError(null);
		try {
			const access = await joinMutation.mutateAsync({ id, hash: token });
			await queryClient.invalidateQueries({
				queryKey: queryKeys.userWorkspaces,
			});
			const workspaces = await queryClient.fetchQuery(
				userWorkspacesQuery(true),
			);
			const joined = workspaces.find(
				(workspace) => workspace.id === access.workspaceId,
			);
			if (!joined) {
				setJoinError(onboarding.joinFailed);
				setJoining(false);
				return;
			}
			setSelectedWorkspaceId(joined.id);
			await navigate({ to: "/" });
		} catch {
			setJoinError(onboarding.joinFailed);
			setJoining(false);
		}
	}

	return (
		<OnboardingFrame>
			<VStack align="stretch" gapY="6" py="8">
				{linkMissing ? (
					<Text textAlign="center" color="fg.muted">
						{onboarding.missingLink}
					</Text>
				) : null}
				{joinError ? (
					<Text textAlign="center" color="fg.error">
						{joinError}
					</Text>
				) : null}
				<Badge
					colorPalette="white"
					rounded="2xl"
					p="2"
					fontSize="sm"
					alignSelf="center"
				>
					{onboarding.badge}
				</Badge>
				<Text
					fontWeight="semibold"
					textAlign="center"
					fontSize="4xl"
					color="fg"
				>
					{onboarding.joinTitle}
				</Text>
				<JoinPrompt template={onboarding.joinPrompt} username={username} />
				<Button
					alignSelf="center"
					gap="2"
					loading={joining}
					disabled={linkMissing || joining}
					onClick={() => {
						void handleJoin();
					}}
				>
					{onboarding.joinWorkspace}
					<Icon size="sm">
						<ArrowRight />
					</Icon>
				</Button>
			</VStack>
		</OnboardingFrame>
	);
}
