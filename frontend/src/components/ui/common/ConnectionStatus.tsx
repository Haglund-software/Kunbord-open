import { Box, Button, Flex, HStack, IconButton, Text } from "@chakra-ui/react";
import { HubConnectionState } from "@microsoft/signalr";
import { useAtomValue } from "jotai";
import { Wifi, WifiOff } from "lucide-react";
import { useContext } from "react";
import { translations } from "@/i18n/translations";
import { SignalRContext } from "@/lib/signalr/WorkspaceHubProvider";
import { LocaleAtom } from "@/utils/jotai/Locale";

type ConnectionStatusProps = {
	/** Dock-sized icon for the mobile bar; tapping the red icon reconnects. */
	compact?: boolean;
};

/** Shown only for a shared workspace whose live connection is not up. */
export function ConnectionStatus({ compact = false }: ConnectionStatusProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.nav;
	// AppShell is also used outside the app layout, where there is no provider.
	const signalR = useContext(SignalRContext);

	if (!signalR) return null;
	const { status, workspaceId, reconnect } = signalR;
	if (!workspaceId || status === HubConnectionState.Connected) return null;

	const down = status === HubConnectionState.Disconnected;
	const label = down ? t.connectionLost : t.connectionReconnecting;

	if (compact) {
		if (!down) {
			return (
				<Flex
					align="center"
					justify="center"
					minW="12"
					minH="12"
					flex="none"
					color="orange.solid"
					role="status"
					aria-label={label}
					title={label}
					animationName="pulse"
					animationDuration="1.5s"
					animationIterationCount="infinite"
				>
					<Wifi size={20} />
				</Flex>
			);
		}
		const action = `${label}. ${t.connectionReconnect}`;
		return (
			<Flex align="center" justify="center" minW="12" minH="12" flex="none">
				<IconButton
					variant="ghost"
					size="md"
					color="red.solid"
					position="relative"
					aria-label={action}
					title={action}
					onClick={() => void reconnect()}
				>
					<WifiOff />
					<Box
						position="absolute"
						top="1.5"
						right="1.5"
						boxSize="2"
						borderRadius="full"
						bg="red.solid"
						borderWidth="2px"
						borderColor="bg"
					/>
				</IconButton>
			</Flex>
		);
	}

	const color = down ? "red.solid" : "orange.solid";

	return (
		<HStack gap="2" flexShrink={0} role="status" title={label}>
			<Box
				boxSize="2"
				borderRadius="full"
				bg={color}
				animationName={down ? undefined : "pulse"}
				animationDuration="1.5s"
				animationIterationCount="infinite"
			/>
			<Text fontSize="sm" fontWeight="medium" color={color}>
				{label}
			</Text>
			{down && (
				<Button size="xs" variant="outline" onClick={() => void reconnect()}>
					{t.connectionReconnect}
				</Button>
			)}
		</HStack>
	);
}
