import {
	Box,
	Button,
	Card,
	Flex,
	Icon,
	Separator,
	Tabs,
	Text,
} from "@chakra-ui/react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { AppVersion } from "@/components/settings/AppVersion";
import type {
	NavItem,
	SettingsTab,
} from "@/components/settings/settingsNavConfig";
import {
	GLOBAL_SETTINGS_NAV,
	getInitialSettingsTab,
	isValidSettingsTabId,
	persistSettingsTab,
	SETTINGS_TAB_NAV_EVENT,
	SETTINGS_TABS,
	TAB_CONTENT,
	WORKSPACE_SETTINGS_NAV,
} from "@/components/settings/settingsNavConfig";
import type { SettingsTabId } from "@/components/settings/settingsTabIds";
import { UnsavedChangesDialog } from "@/components/settings/UnsavedChangesDialog";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import type { ISettingsLayout } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { OpenWorkspacePageAtom } from "@/utils/jotai/OpenWorkspacePage";
import { leavePageAtom } from "@/utils/jotai/UnsavedChanges";

function NavLabel({ children }: { children: string }) {
	return (
		<Text
			fontSize="md"
			fontWeight="semibold"
			color="fg/90"
			textTransform="uppercase"
			letterSpacing="wide"
		>
			{children}
		</Text>
	);
}

function GroupLabel({
	children,
	showSeparator,
}: {
	children: string;
	showSeparator: boolean;
}) {
	return (
		<Box w="full" pt={showSeparator ? "3" : "1"} pb="1">
			{showSeparator && <Separator mb="2" />}
			<Text
				fontSize="xs"
				fontWeight="medium"
				color="fg.muted"
				lineHeight="short"
				px="3"
				whiteSpace="normal"
			>
				{children}
			</Text>
		</Box>
	);
}

function SettingsNavItems({
	items,
	t,
	onOpen,
}: {
	items: Array<NavItem>;
	t: ISettingsLayout;
	onOpen: () => void;
}) {
	return items.map((item, index) => {
		if (item.type === "group") {
			return (
				<GroupLabel key={`group-${item.label}`} showSeparator={index > 0}>
					{t[item.label]}
				</GroupLabel>
			);
		}
		const tab = SETTINGS_TABS[item.tab];
		return (
			<SettingsTabTrigger
				key={tab.id}
				tab={tab}
				label={t[tab.label]}
				onOpen={onOpen}
			/>
		);
	});
}

function SettingsNavCard({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<Card.Root variant="outline" size="sm">
			<Card.Header px="3" py="2">
				<NavLabel>{title}</NavLabel>
			</Card.Header>
			<Card.Body p="0">{children}</Card.Body>
		</Card.Root>
	);
}

function SettingsTabTrigger({
	tab,
	label,
	onOpen,
}: {
	tab: SettingsTab;
	label: string;
	/** On click, not on value change: tapping the tab that is already selected must open it too. */
	onOpen: () => void;
}) {
	return (
		<Tabs.Trigger
			value={tab.id}
			px="3"
			py="2"
			borderRadius="md"
			onClick={onOpen}
		>
			<Icon size="md" color="fg/90">
				<tab.icon />
			</Icon>
			<Text color="fg">{label}</Text>
			<Icon size="sm" color="fg.subtle" ms="auto" hideFrom="md">
				<ChevronRight />
			</Icon>
		</Tabs.Trigger>
	);
}

export function SettingTabs({ initialTab }: { initialTab?: SettingsTabId }) {
	const { isLoaded, isSignedIn } = useAuth();
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.layout;
	const tWorkspace = translations[locale].settings.workspace;
	const [value, setValue] = useState<SettingsTabId>(() =>
		getInitialSettingsTab(initialTab),
	);
	// Phones show the list of sections or one page, never both: stacked, the list pushed the page below the
	// fold, so tapping a section seemed to do nothing. Opened at a given tab (a link from elsewhere), they
	// go straight to it. Wider screens always show both.
	const [showPage, setShowPage] = useState(initialTab != null);
	const topRef = useRef<HTMLDivElement>(null);
	const Content = TAB_CONTENT[value];
	const [openWorkspacePage, setOpenWorkspacePage] = useAtom(
		OpenWorkspacePageAtom,
	);
	const leavePage = useSetAtom(leavePageAtom);

	const toggleMobilePage = (open: boolean) => {
		setShowPage(open);
		topRef.current?.scrollIntoView({ block: "start" });
	};

	const openSection = () =>
		leavePage(() => {
			// Clicking Workspaces in the menu leads back to all of them.
			setOpenWorkspacePage(null);
			toggleMobilePage(true);
		});

	useEffect(() => {
		const handler = (event: Event) => {
			const tab = (event as CustomEvent<{ tab: SettingsTabId }>).detail.tab;
			if (!isValidSettingsTabId(tab)) return;
			leavePage(() => {
				setValue(tab);
				setShowPage(true);
				// The link may be far down a long page, and the new page would open at the same scroll position.
				topRef.current?.scrollIntoView({ block: "start" });
			});
		};
		window.addEventListener(SETTINGS_TAB_NAV_EVENT, handler);
		return () => window.removeEventListener(SETTINGS_TAB_NAV_EVENT, handler);
	}, [leavePage]);

	if (!isLoaded) {
		return <SimpleLoader text={tWorkspace.loading} />;
	}

	if (!isSignedIn) {
		return null;
	}

	return (
		<Tabs.Root
			lazyMount
			unmountOnExit
			variant="subtle"
			orientation="vertical"
			value={value}
			onValueChange={(e) => {
				const tab = e.value;
				if (!tab || !isValidSettingsTabId(tab)) return;
				leavePage(() => {
					setValue(tab);
					persistSettingsTab(tab);
				});
			}}
		>
			<Flex
				ref={topRef}
				direction={{ base: "column", md: "row" }}
				gap="4"
				align="stretch"
				w="full"
				scrollMarginTop="4"
			>
				<Flex
					display={{ base: showPage ? "none" : "flex", md: "flex" }}
					direction="column"
					gap="3"
					w={{ md: "240px" }}
					flexShrink={0}
				>
					<Tabs.List
						display="flex"
						flexDirection="column"
						gap="3"
						alignItems="stretch"
						bg="transparent"
					>
						<SettingsNavCard title={t.global}>
							<SettingsNavItems
								items={GLOBAL_SETTINGS_NAV}
								t={t}
								onOpen={openSection}
							/>
						</SettingsNavCard>
						<SettingsNavCard title={t.workspaceSpecific}>
							<SettingsNavItems
								items={WORKSPACE_SETTINGS_NAV}
								t={t}
								onOpen={openSection}
							/>
						</SettingsNavCard>
					</Tabs.List>
					<AppVersion />
				</Flex>

				<Box
					flex="1"
					minW={0}
					display={{ base: showPage ? "block" : "none", md: "block" }}
				>
					{/* A workspace's page has its own way back, to all the workspaces. */}
					{openWorkspacePage === null ? (
						<Button
							hideFrom="md"
							variant="ghost"
							size="sm"
							ms="-2"
							mb="2"
							onClick={() => toggleMobilePage(false)}
						>
							<ChevronLeft />
							{t.allSettings}
						</Button>
					) : null}
					<Tabs.Content mx="0" px="0" value={value}>
						<Content />
					</Tabs.Content>
				</Box>
			</Flex>
			<UnsavedChangesDialog />
		</Tabs.Root>
	);
}
