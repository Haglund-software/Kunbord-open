import {
	Box,
	Button,
	Card,
	Flex,
	Heading,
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
import { SettingsWorkspaceSelector } from "@/components/settings/SettingsWorkspaceSelector";
import type {
	NavItem,
	SettingsTab,
} from "@/components/settings/settingsNavConfig";
import {
	GLOBAL_SETTINGS_NAV,
	getInitialSettingsTab,
	isValidSettingsTabId,
	isWorkspaceSpecificTab,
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
			{/* A list of tabs holds nothing but tabs, so the line is only for the eye. */}
			{showSeparator && <Separator mb="2" role="presentation" />}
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
	beforeTabs,
	children,
}: {
	title: string;
	/** Goes above the list of tabs, not in it. */
	beforeTabs?: ReactNode;
	children: ReactNode;
}) {
	return (
		<Card.Root variant="outline" size="sm">
			<Card.Header px="3" py="2">
				<NavLabel>{title}</NavLabel>
			</Card.Header>
			<Card.Body p="0">
				{beforeTabs}
				<Flex
					role="tablist"
					aria-label={title}
					aria-orientation="vertical"
					direction="column"
				>
					{children}
				</Flex>
			</Card.Body>
		</Card.Root>
	);
}

function SettingsTitle() {
	const locale = useAtomValue(LocaleAtom);
	return (
		<Heading as="h2" textStyle="lg" fontWeight="semibold">
			{translations[locale].common.nav.settings}
		</Heading>
	);
}

/**
 * The bar at the top on phones, where the menu and the page are never shown together: the way back to the menu, and
 * which workspace the page is for. The dialog's close button sits at its end.
 */
function PhoneBar({
	onBack,
	showWorkspace,
}: {
	/** Left out where the bar has nothing to go back to. */
	onBack?: () => void;
	showWorkspace: boolean;
}) {
	const locale = useAtomValue(LocaleAtom);
	return (
		<Flex
			hideFrom="md"
			flexShrink={0}
			align="center"
			gap="2"
			minH="52px"
			ps="4"
			pe="14"
			borderBottomWidth="1px"
		>
			{onBack ? (
				<Button
					variant="ghost"
					size="sm"
					ms="-2"
					px="2"
					gap="1"
					flexShrink={0}
					onClick={onBack}
				>
					<ChevronLeft />
					<Text
						as="span"
						// The smallest phones have room for this or for the workspace's name.
						css={
							showWorkspace
								? { "@media (max-width: 359px)": { srOnly: true } }
								: undefined
						}
					>
						{translations[locale].settings.layout.allSettings}
					</Text>
				</Button>
			) : (
				<SettingsTitle />
			)}
			{showWorkspace ? (
				<Box ms="auto" minW={0}>
					<SettingsWorkspaceSelector compact />
				</Box>
			) : null}
		</Flex>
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
	const pageRef = useRef<HTMLDivElement>(null);
	const Content = TAB_CONTENT[value];
	const [openWorkspacePage, setOpenWorkspacePage] = useAtom(
		OpenWorkspacePageAtom,
	);
	const leavePage = useSetAtom(leavePageAtom);

	// Every page is shown in the same scrolling box, so the next one would open where this one was scrolled to.
	const scrollPageToTop = () => {
		if (pageRef.current) pageRef.current.scrollTop = 0;
	};

	const toggleMobilePage = (open: boolean) => {
		// Before it is hidden: a hidden box can't be scrolled.
		scrollPageToTop();
		setShowPage(open);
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
				if (pageRef.current) pageRef.current.scrollTop = 0;
			});
		};
		window.addEventListener(SETTINGS_TAB_NAV_EVENT, handler);
		return () => window.removeEventListener(SETTINGS_TAB_NAV_EVENT, handler);
	}, [leavePage]);

	if (!isLoaded) {
		return <SimpleLoader text={tWorkspace.loading} flex="1" />;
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
					scrollPageToTop();
				});
			}}
			flex="1"
			minW={0}
			minH={0}
			flexDirection={{ base: "column", md: "row" }}
		>
			<PhoneBar
				// A workspace's page has its own way back, to all the workspaces.
				onBack={
					showPage && openWorkspacePage === null
						? () => toggleMobilePage(false)
						: undefined
				}
				showWorkspace={showPage && isWorkspaceSpecificTab(value)}
			/>

			{/* The menu and the page scroll on their own, so the workspace stays in view while the page is scrolled. */}
			<Flex
				display={{ base: showPage ? "none" : "flex", md: "flex" }}
				direction="column"
				gap="3"
				flex={{ base: "1", md: "none" }}
				minH={0}
				w={{ md: "272px" }}
				overflowY="auto"
				scrollbarWidth="thin"
				ps={{ base: "4", md: "5" }}
				pe={{ base: "4", md: "3" }}
				py="4"
			>
				<Box hideBelow="md" px="1">
					<SettingsTitle />
				</Box>
				{/* Handles the arrow keys across both cards. Each card names its own list of tabs, because the workspace
				selector between them isn't a tab. */}
				<Tabs.List
					role="presentation"
					flexShrink={0}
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
					<SettingsNavCard
						title={t.workspaceSpecific}
						beforeTabs={
							// Keys pressed here are for the selector, not for the tabs around it.
							<Box px="2" pb="2" onKeyDown={(e) => e.stopPropagation()}>
								<SettingsWorkspaceSelector />
							</Box>
						}
					>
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
				ref={pageRef}
				display={{ base: showPage ? "block" : "none", md: "block" }}
				flex="1"
				minW={0}
				minH={0}
				overflowY="auto"
				scrollbarWidth="thin"
				ps="4"
				// Wider screens have no bar, so this keeps the page clear of the dialog's close button.
				pe={{ base: "4", md: "14" }}
				pt="4"
				pb="6"
			>
				<Tabs.Content h="auto" mx="0" px="0" value={value}>
					<Content />
				</Tabs.Content>
			</Box>
			<UnsavedChangesDialog />
		</Tabs.Root>
	);
}
