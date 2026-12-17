import type { LucideIcon } from "lucide-react";
import {
	Columns3,
	History,
	KeyRound,
	LayoutDashboard,
	LayoutGrid,
	SlidersHorizontal,
	Sparkles,
	Tags,
	User,
	Users,
} from "lucide-react";
import type { ComponentType } from "react";
import { AccountSettingsTab } from "@/components/settings/global/Account/AccountSettingsTab";
import { AiUsageSettingsTab } from "@/components/settings/global/AiUsage/AiUsageSettingsTab";
import { PreferencesSettingsTab } from "@/components/settings/global/Preferences/PreferencesSettingsTab";
import { ProfileSettingsTab } from "@/components/settings/global/Profile/ProfileSettingsTab";
import { WorkspaceSettingsTab } from "@/components/settings/global/Workspaces/WorkspaceSettingsTab";
import { LAST_SETTINGS_TAB_KEY } from "@/components/settings/lastSettingsTab";
import type { SettingsTabId } from "@/components/settings/settingsTabIds";
import { SETTINGS_TAB_IDS } from "@/components/settings/settingsTabIds";
import { ActivityLogTab } from "@/components/settings/workspace-specific/activity-log/ActivityLogTab";
import { WorkspaceAiUsageTab } from "@/components/settings/workspace-specific/ai-usage/WorkspaceAiUsageTab";
import { BoardLayoutTab } from "@/components/settings/workspace-specific/board-layout/BoardLayoutTab";
import { CategoriesSettingsTab } from "@/components/settings/workspace-specific/categories/CategoriesSettingsTab";
import { ManageBoards } from "@/components/settings/workspace-specific/manage-boards/ManageBoards";
import { MembersSettingsTab } from "@/components/settings/workspace-specific/members/MembersSettingsTab";
import type { ISettingsLayout } from "@/i18n/ITranslations";
import { UserSettingsTab } from "./global/Users/UserSettingsTab";

export type SettingsLabelKey = keyof ISettingsLayout;

export interface SettingsTab {
	id: SettingsTabId;
	icon: LucideIcon;
	label: SettingsLabelKey;
}

export const SETTINGS_TABS: Record<SettingsTabId, SettingsTab> = {
	profile: { id: "profile", icon: User, label: "profile" },
	account: { id: "account", icon: KeyRound, label: "account" },
	workspace: { id: "workspace", icon: LayoutDashboard, label: "workspaces" },
	preferences: {
		id: "preferences",
		icon: SlidersHorizontal,
		label: "preferences",
	},
	"manage-boards": {
		id: "manage-boards",
		icon: Columns3,
		label: "manageBoards",
	},
	"board-layout": {
		id: "board-layout",
		icon: LayoutGrid,
		label: "boardLayout",
	},
	members: { id: "members", icon: Users, label: "members" },
	"activity-log": {
		id: "activity-log",
		icon: History,
		label: "activityLog",
	},
	"ai-usage": { id: "ai-usage", icon: Sparkles, label: "aiUsage" },
	"workspace-ai-usage": {
		id: "workspace-ai-usage",
		icon: Sparkles,
		label: "aiUsageWorkspace",
	},
	categories: { id: "categories", icon: Tags, label: "categories" },
	users: { id: "users", icon: Users, label: "users" },
};

export const TAB_CONTENT: Record<SettingsTabId, ComponentType> = {
	profile: ProfileSettingsTab,
	account: AccountSettingsTab,
	workspace: WorkspaceSettingsTab,
	preferences: PreferencesSettingsTab,
	"manage-boards": ManageBoards,
	"board-layout": BoardLayoutTab,
	"ai-usage": AiUsageSettingsTab,
	"workspace-ai-usage": WorkspaceAiUsageTab,
	members: MembersSettingsTab,
	"activity-log": ActivityLogTab,
	categories: CategoriesSettingsTab,
	users: UserSettingsTab,
};

export type NavItem =
	| { type: "tab"; tab: SettingsTabId }
	| { type: "group"; label: SettingsLabelKey };

export const GLOBAL_SETTINGS_NAV: Array<NavItem> = [
	{ type: "group", label: "groupAccount" },
	{ type: "tab", tab: "profile" },
	{ type: "tab", tab: "account" },
	// Tokens are the owner's and are shared by all their workspaces; who used them is per workspace.
	{ type: "tab", tab: "ai-usage" },
	{ type: "tab", tab: "workspace" },
	{ type: "tab", tab: "preferences" },
	{ type: "tab", tab: "users" },
];

export const WORKSPACE_SETTINGS_NAV: Array<NavItem> = [
	{ type: "group", label: "groupBoards" },
	{ type: "tab", tab: "manage-boards" },
	{ type: "tab", tab: "board-layout" },
	{ type: "tab", tab: "categories" },
	{ type: "group", label: "groupCollaboration" },
	{ type: "tab", tab: "members" },
	{ type: "tab", tab: "activity-log" },
	{ type: "tab", tab: "workspace-ai-usage" },
];

export const DEFAULT_TAB: SettingsTabId = "manage-boards";

function isSettingsTabId(value: string): value is SettingsTabId {
	return (SETTINGS_TAB_IDS as ReadonlyArray<string>).includes(value);
}

/** Tabs that were merged or renamed, so a remembered one still opens where its settings went. */
const RENAMED_TABS: Partial<Record<string, SettingsTabId>> = {
	ai: "ai-usage",
	language: "preferences",
	display: "preferences",
	appearance: "preferences",
	accessibility: "preferences",
	"workspace-access": "members",
	"workspace-invites": "members",
};

function readLastSettingsTab(): SettingsTabId {
	if (typeof window === "undefined") return DEFAULT_TAB;
	const stored = localStorage.getItem(LAST_SETTINGS_TAB_KEY);
	if (stored && isSettingsTabId(stored)) return stored;
	return (stored && RENAMED_TABS[stored]) || DEFAULT_TAB;
}

export function persistSettingsTab(tab: SettingsTabId) {
	localStorage.setItem(LAST_SETTINGS_TAB_KEY, tab);
}

export const SETTINGS_TAB_NAV_EVENT = "kunbord:settings-tab-request";

export function requestSettingsTab(tab: SettingsTabId) {
	persistSettingsTab(tab);
	if (typeof window !== "undefined") {
		window.dispatchEvent(
			new CustomEvent(SETTINGS_TAB_NAV_EVENT, { detail: { tab } }),
		);
	}
}

export function getInitialSettingsTab(
	initialTab?: SettingsTabId,
): SettingsTabId {
	return initialTab ?? readLastSettingsTab();
}

export function isValidSettingsTabId(value: string): value is SettingsTabId {
	return isSettingsTabId(value);
}
