import type { InstanceRole } from "@/api/auth";
import type { PasswordStrength } from "@/lib/auth/passwordStrength";
import type { ColorName } from "@/lib/types/board";
import type { WorkspaceIconName } from "@/lib/types/workspace";
import type { EmailInterval } from "@/lib/types/workspaceAccess";
import type { WorkspaceLogAction } from "@/lib/types/workspaceLogs";

export type Locale = "en" | "no";
export const VALID_LOCALES: Array<Locale> = ["en", "no"];

// ── Common ────────────────────────────────────────────────────────────────────

export interface ICommonNav {
	home: string;
	board: string;
	/** Browser tab title for the signed-in board route. */
	boardPageTitle: string;
	/** Browser tab title for the archive route. */
	archivePageTitle: string;
	/** Accessible label for the header link to archive view. */
	archiveView: string;
	/** Segmented control label for the board (kanban columns) view. */
	viewBoard: string;
	/** Segmented control label for the table view of board items. */
	viewTable: string;
	/** Accessible label for the board/archive view switcher. */
	viewSwitcherAria: string;
	/** Accessible label for the in-page board/table layout switcher. */
	boardLayoutSwitcherAria: string;
	/** Mobile dock labels. */
	dockAdd: string;
	dockSelect: string;
	settings: string;
	signIn: string;
	signUp: string;
	signOut: string;
	workspace: string;
	/** Header label for workspace presence count, e.g. "{{count}} online". */
	presenceOnline: string;
	/** Accessible label for workspace presence indicator. */
	presenceOnlineAria: string;
	/** Live-update connection status. */
	connectionReconnecting: string;
	connectionLost: string;
	connectionReconnect: string;
}

/** Browser tab title and meta description for the sign-in and sign-up pages. */
export interface ICommonAuth {
	signInTitle: string;
	signInDescription: string;
	signUpTitle: string;
	signUpDescription: string;
	/** Tab titles for the pages "forgot password" and email links lead to. */
	forgotPasswordTitle: string;
	resetPasswordTitle: string;
	confirmEmailTitle: string;
	/** Toast when signing out fails and the browser may still be signed in. */
	signOutFailed: string;
}

/** Sign-in, sign-up, password reset and the pages email links open. */
export interface IAuthPages {
	email: string;
	password: string;
	newPassword: string;
	showPassword: string;
	hidePassword: string;
	passwordHint: (minLength: number) => string;
	passwordTooShort: (minLength: number) => string;
	/** Read out before the strength, which is shown on its own. */
	passwordStrengthLabel: string;
	passwordStrength: Record<PasswordStrength, string>;
	/** The API could not be reached. */
	unreachable: string;
	retry: string;
	rateLimited: string;
	lockedOut: string;
	/** A field the API refused without saying which, such as an email it cannot read. */
	checkFields: string;
	unexpected: string;
	signInLink: string;
	signIn: {
		title: string;
		description: string;
		submit: string;
		forgotPassword: string;
		noAccount: string;
		signUpLink: string;
		invalidCredentials: string;
		emailNotConfirmed: string;
		resendConfirmation: string;
		confirmationResent: string;
	};
	signUp: {
		title: string;
		description: string;
		ownerTitle: string;
		ownerDescription: string;
		inviteTitle: string;
		inviteDescription: string;
		submit: string;
		haveAccount: string;
		closedTitle: string;
		closedBody: string;
		inviteRequiredTitle: string;
		inviteRequiredBody: string;
		inviteInvalid: string;
		emailTaken: string;
		checkEmailTitle: string;
		checkEmailBody: (email: string) => string;
		resend: string;
		resent: string;
	};
	forgotPassword: {
		title: string;
		description: string;
		submit: string;
		sentTitle: string;
		sentBody: (email: string) => string;
		emailDisabled: string;
		backToSignIn: string;
	};
	resetPassword: {
		title: string;
		description: string;
		submit: string;
		doneTitle: string;
		doneBody: string;
		invalidLinkTitle: string;
		invalidLinkBody: string;
		requestNewLink: string;
	};
	confirmEmail: {
		confirming: string;
		doneTitle: string;
		doneBody: string;
		invalidLinkTitle: string;
		invalidLinkBody: string;
		openApp: string;
	};
	confirmEmailChange: {
		confirming: string;
		doneTitle: string;
		doneBody: string;
		invalidLinkTitle: string;
		invalidLinkBody: string;
		emailTaken: string;
		openApp: string;
	};
}

export interface ICommonPrivacyOption {
	label: string;
	description: string;
}

/** The analytics consent banner, the privacy dialog, and the same options in Settings. */
export interface ICommonPrivacyChoices {
	banner: {
		regionLabel: string;
		body: string;
		decline: string;
		configure: string;
	};
	options: {
		essential: ICommonPrivacyOption;
		analytics: ICommonPrivacyOption;
		performance: ICommonPrivacyOption;
		referrer: ICommonPrivacyOption;
		deviceDetails: ICommonPrivacyOption;
		/** What the analytics server works out on its own, which only the main switch stops. */
		serverNote: string;
	};
	dialog: {
		title: string;
		intro: string;
		storageNote: string;
		declineAll: string;
		allowAll: string;
		saveChoices: string;
	};
	settings: {
		title: string;
		description: string;
	};
	/** The "What we store" list under Essential. Names and providers aren't translated. */
	storage: {
		/** Followed by the number of entries, e.g. "Essential storage (14)". */
		toggle: string;
		/** First line of the open list: why these can't be turned off. */
		scope: string;
		localStorage: string;
		cookies: string;
		items: {
			selectedWorkspace: ICommonStoredItem;
			appView: ICommonStoredItem;
			boardViewMode: ICommonStoredItem;
			lastSettingsTab: ICommonStoredItem;
			theme: ICommonStoredItem;
			privacyChoices: ICommonStoredItem;
			session: ICommonStoredItem;
		};
	};
}

export interface ICommonStoredItem {
	purpose: string;
	/** How long it's kept, e.g. "12 months". */
	duration: string;
}

export interface ICommonToasts {
	/** Default body for generic error toasts when the server rolls back optimistic UI. */
	errorRollbackDescription: string;
}

/** Shown when Kunbord was updated while the tab was open. */
export interface ICommonAppUpdate {
	title: string;
	description: (version: string) => string;
	reload: string;
}

export interface ICommonError {
	title: string;
	retry: string;
}

export interface ICommon {
	nav: ICommonNav;
	auth: ICommonAuth;
	privacyChoices: ICommonPrivacyChoices;
	error: ICommonError;
	cancel: string;
	save: string;
	delete: string;
	loading: string;
	loadingApp: string;
	signingIn: string;
	loadingBoards: string;
	/** Badge on the selected swatch in a color picker. */
	colorNames: Record<ColorName, string>;
	toasts: ICommonToasts;
	appUpdate: ICommonAppUpdate;
}

// ── Settings ──────────────────────────────────────────────────────────────────

export interface ISettingsLayout {
	global: string;
	workspaceSpecific: string;
	/** On phones, back from a settings page to the list of them. */
	allSettings: string;
	groupAccount: string;
	groupCollaboration: string;
	profile: string;
	/** Sign-in email and password. */
	account: string;
	workspaces: string;
	manageBoards: string;
	/** Language, theme, display and accessibility on one page. */
	preferences: string;
	/** Account-wide AI: the token pool, usage by workspace, and which workspaces have AI on. */
	aiUsage: string;
	/** One workspace's AI usage, by member. */
	aiUsageWorkspace: string;
	/** Collaborators and invite links on one page. */
	members: string;
	activityLog: string;
	categories: string;
	users: string;
}

export interface ISettingsLanguage {
	title: string;
	description: string;
	languageOptions: { en: string; no: string };
}

export interface ISettingsProfile {
	title: string;
	description: string;
	loading: string;
	loadFailed: string;
	saved: string;
	saveFailed: string;
	tryAgain: string;
	save: string;
	usernameLabel: string;
	usernameHelper: string;
	usernameRequired: string;
	usernameTaken: string;
	usernameTakenDescription: string;
	colorLabel: string;
	colorHelper: string;
	previewLabel: string;
	previewEmpty: string;
	sectionTitle: string;
}

export interface ISettingsAccount {
	title: string;
	description: string;
	signOut: string;
	/** Avatar menu item that opens this tab. */
	manageAccount: string;
	/** Avatar menu button. */
	userMenuLabel: string;
	email: {
		title: string;
		current: string;
		/** Shows the whole address instead of the masked one, and back. */
		reveal: string;
		hide: string;
		unconfirmed: string;
		resendConfirmation: string;
		confirmationResent: string;
		newEmail: string;
		password: string;
		submit: string;
		confirmationSent: (email: string) => string;
		changed: (email: string) => string;
		unchanged: string;
		taken: string;
		invalid: string;
	};
	password: {
		title: string;
		current: string;
		new: string;
		submit: string;
		changed: string;
	};
	/** For both forms. */
	wrongPassword: string;
	deleteAccount: {
		sectionTitle: string;
		sectionBody: string;
		button: string;
		destructiveLabel: string;
		dialogTitle: string;
		dialogDescription: string;
		warningTitle: string;
		warningBody: string;
		confirmPrompt: string;
		confirmWord: string;
		confirmSuffix: string;
		cancelBtn: string;
		failedTitle: string;
		failedBody: string;
		/** The Owner cannot delete their account while other accounts use the instance. */
		ownerHasMembers: string;
	};
}

export interface ISettingsPreferencePage {
	title: string;
	description: string;
}

export interface ISettingsUserPreferences {
	loading: string;
	loadFailed: string;
	saved: string;
	saveFailed: string;
	tryAgain: string;
	pages: {
		preferences: ISettingsPreferencePage;
	};
	sections: {
		appearance: string;
		accessibility: string;
	};
	controls: {
		columnLayout: string;
		columnLayoutDescription: string;
		cardDensity: string;
		cardDensityDescription: string;
		wrapColumns: string;
		wrapColumnsDescription: string;
		itemCount: string;
		itemCountDescription: string;
		boardDescriptions: string;
		boardDescriptionsDescription: string;
		stripedBoards: string;
		stripedBoardsDescription: string;
		theme: string;
		themeDescription: string;
		animations: string;
		animationsDescription: string;
		boardTableSwitch: string;
		boardTableSwitchDescription: string;
	};
	options: {
		auto: string;
		compact: string;
		default: string;
		comfortable: string;
		system: string;
		light: string;
		dark: string;
	};
	emailNotifications: ISettingsEmailNotifications;
}

/** How often the user is emailed about new notifications, chosen per shared workspace. */
export interface ISettingsEmailNotifications {
	title: string;
	description: string;
	loading: string;
	loadFailed: string;
	/** The user is in no shared workspace. */
	empty: string;
	/** Followed by the user's email address. */
	sentTo: string;
	selectAriaLabel: (workspaceName: string) => string;
	intervals: Record<EmailInterval, string>;
}

export interface ISettingsBoard {
	pageTitle: string;
	pageDesc: string;
	loading: string;
	loadFailed: string;
	adminOnlyHint: string;
	createDialog: {
		title: string;
		triggerLabel: string;
		createTooltip: string;
		nameLabel: string;
		namePlaceholder: string;
		descLabel: string;
		descPlaceholder: string;
		colorLabel: string;
		colorRequired: string;
		colorHint: string;
		noColors: string;
		shortcutCreate: string;
		shortcutCancel: string;
		cancelBtn: string;
		createBtn: string;
	};
	editDialog: {
		title: (name: string) => string;
		triggerLabel: string;
		nameLabel: string;
		namePlaceholder: string;
		descLabel: string;
		descPlaceholder: string;
		colorLabel: string;
		noColors: string;
		shortcutSave: string;
		shortcutCancel: string;
		cancelBtn: string;
		saveBtn: string;
	};
	clearDialog: {
		actionLabel: string;
		title: (name: string) => string;
		body: string;
		countWillBeArchived: (n: number) => string;
		restoreHint: string;
		confirmPrompt: string;
		confirmWord: string;
		confirmSuffix: string;
		confirmHint: string;
		shortcutConfirm: string;
		shortcutCancel: string;
		clearBtn: string;
		cancelBtn: string;
		alreadyEmpty: string;
		triggerLabel: string;
		clearBoardAriaLabel: string;
	};
	deleteDialog: {
		destructiveLabel: string;
		title: (name: string) => string;
		body: string;
		bulletRemoved: string;
		requireEmpty: string;
		deleteBtn: string;
		cancelBtn: string;
		requireEmptyTooltip: string;
		triggerLabel: string;
	};
	layout: {
		heading: string;
		subheading: string;
		reorderBoard: (name: string) => string;
		/** Read by screen readers on a board that can be dragged. */
		dragInstructions: string;
		/** Above the preview on a phone, where the board page ignores the column settings. */
		phoneNote: string;
		ownerOnlyHint: string;
		/** Above the settings that each user chooses for themselves. */
		viewHeading: string;
		viewSubheading: string;
		/** The made-up cards in the preview. */
		example: {
			name: string;
			otherName: string;
			description: string;
		};
	};
	actions: {
		heading: string;
		searchPlaceholder: string;
		clearSearch: string;
		noMatches: string;
	};
	toasts: {
		updated: string;
		updatedDesc: string;
		cleared: string;
		clearedDesc: (n: number) => string;
		deleted: string;
		deletedDesc: (name: string) => string;
		moved: string;
		movedDesc: string;
		createFailed: string;
		updateFailed: string;
		clearFailed: string;
		deleteFailed: string;
		moveFailed: string;
		tryAgain: string;
	};
}

export interface ISettingsWorkspace {
	pageTitle: string;
	pageDesc: string;
	loading: string;
	manager: {
		heading: string;
		newWorkspace: string;
		newWorkspaceTitle: string;
		/** The label of the card that opens the workspace's page. */
		editCardLabel: (name: string) => string;
		/** From a workspace's page. */
		backToGrid: string;
		deleteWorkspaceTitle: string;
		nameLabel: string;
		namePlaceholder: string;
		createTooltip: string;
		/** Under a disabled New workspace button, and when the server refuses. */
		createNotAllowed: string;
		/** Under the cards, when some can't be opened. */
		ownedByOthersHint: string;
		/** Beside a disabled delete button. */
		onlyWorkspaceHint: string;
		deleteHint: string;
		shortcutCreate: string;
		shortcutDelete: string;
		shortcutCancel: string;
		createBtn: string;
		saveNameBtn: string;
		saveAppearanceBtn: string;
		cancelBtn: string;
		destructiveLabel: string;
		deleteDescription: string;
		deleteWarningTitle: string;
		deleteWarningBody: string;
		confirmPrompt: string;
		confirmWord: string;
		confirmSuffix: string;
		confirmHint: string;
		deleteBtn: string;
		appearance: {
			iconLabel: string;
			/** The choice that shows the first letter of the name. */
			noIcon: string;
			iconNames: Record<WorkspaceIconName, string>;
			colorLabel: string;
			/** With the name of the icon's default colour. */
			defaultColor: (color: string) => string;
			defaultColorShort: string;
		};
		/** Badge on the card of the workspace that is currently selected. */
		activeBadge: string;
		/** The words after the numbers, e.g. "4 boards". The number of items is null while it is unknown. */
		counts: {
			boards: (count: number) => string;
			items: (count: number | null) => string;
		};
		toasts: {
			created: string;
			renamed: string;
			appearanceSaved: string;
			deleted: string;
			deletedDesc: (name: string) => string;
			createFailed: string;
			renameFailed: string;
			appearanceFailed: string;
			deleteFailed: string;
			tryAgain: string;
		};
	};
}

export interface ISettingsWorkspaceAccess {
	loading: string;
	collaborators: string;
	empty: string;
	removeAriaLabel: string;
	permissionSelectAriaLabel: (name: string) => string;
	you: string;
	cancel: string;
	leave: {
		title: string;
		description: string;
		button: string;
		confirmTitle: (workspaceName: string) => string;
		confirmBody: string;
		confirmAction: string;
	};
	removeConfirm: {
		title: (name: string) => string;
		body: string;
		action: string;
	};
	table: {
		name: string;
		permission: string;
		actions: string;
	};
	permissions: {
		read: string;
		edit: string;
		delete: string;
		admin: string;
		owner: string;
	};
	permissionDescriptions: {
		read: string;
		edit: string;
		delete: string;
		admin: string;
		owner: string;
	};
	legendTitle: string;
	loadFailed: string;
	memberHint: string;
	adminHint: string;
	toasts: {
		removed: string;
		left: string;
		updated: string;
		failed: string;
		ownerOnly: string;
		adminOwnerOnly: string;
		concurrentUpdate: string;
		tryAgain: string;
		alreadyHasAccess: string;
		notShared: string;
		invalidUserId: string;
	};
}

export interface ISettingsUsers {
	title: string;
	description: string;
	loading: string;
	loadFailed: string;
	tryAgain: string;
	/** Card that explains the roles. */
	rolesTitle: string;
	/** Card with the table of accounts. */
	listTitle: string;
	/** Above the table, for the Owner and Admins: what the switches do. */
	permissionsExplainer: string;
	/** While AI is off for everyone. */
	permissionsAiOff: string;
	permissionsLoadFailed: string;
	table: {
		name: string;
		role: string;
		ai: string;
		createWorkspaces: string;
	};
	/** Every row has the same controls, so their labels name the person. */
	aiAriaLabel: (name: string) => string;
	createWorkspacesAriaLabel: (name: string) => string;
	roleSelectAriaLabel: (name: string) => string;
	roleUpdated: string;
	permissionUpdated: string;
	saveFailed: string;
	saveFailedDescription: string;
	/** By the role names the API uses. */
	roles: Record<InstanceRole, string>;
	roleDescriptions: Record<InstanceRole, string>;
}

export interface ISettingsAiUsage {
	title: string;
	description: string;
	loading: string;
	loadFailed: string;
	tryAgain: string;
	/** Card with the switch for everyone, for the Owner and Admins. */
	instanceTitle: string;
	instanceToggle: string;
	instanceToggleDescription: string;
	instanceSaveFailed: string;
	/** Why the signed-in user sees no AI suggestions. */
	instanceOff: string;
	notPermitted: string;
	/** Beside the workspaces' own switches while AI is off for everyone. */
	workspacesInstanceOff: string;
	/** Card with the monthly token meter. */
	tokensTitle: string;
	/** Inline label of the meter. */
	meterLabel: string;
	/** InfoTip next to the meter label. */
	meterInfo: string;
	meterInfoAriaLabel: string;
	/** Numbers come formatted, e.g. "57,000 of 100,000 tokens left". */
	remaining: (remaining: string, limit: string) => string;
	used: (used: string) => string;
	/** When the owner's pool has no monthly limit, in place of a share of it, e.g. "12,000 tokens used this month". */
	usedThisMonth: (used: string) => string;
	/** In place of the meter's bar when the owner's pool has no monthly limit. */
	noMonthlyLimit: string;
	resetsOn: (date: string) => string;
	low: string;
	exhausted: (date: string) => string;
	/** The combined usage of the owner's deleted workspaces. */
	deletedWorkspaces: string;
	deletedWorkspacesNote: string;
	/** The combined usage of owned workspaces that an outdated list lacks, until it has been refetched. */
	otherWorkspaces: string;
	otherWorkspacesNote: string;
	/** The workspace's AI usage tab. */
	workspaceTitle: string;
	workspaceDescription: string;
	workspaceTokensTitle: string;
	workspaceMeterLabel: string;
	workspaceMeterInfo: string;
	/** Numbers come formatted, e.g. "1,200 of the 100,000 monthly tokens". */
	workspaceUsed: (used: string, limit: string) => string;
	/** Who used AI in the workspace this month. */
	membersTitle: string;
	membersNote: string;
	/** Who can see the per-member breakdown. */
	visibilityNote: string;
	/** No one used AI in the workspace this month. */
	membersEmpty: string;
	you: string;
	/** Everyone but the signed-in collaborator, combined. */
	otherCollaborators: string;
	/** People no longer in the workspace, combined. */
	formerCollaborators: string;
	/** The combined usage of collaborators who have deleted their accounts. */
	deletedAccounts: string;
	memberUsage: (tokens: string) => string;
	/** Under a limited member's bar; numbers come formatted. */
	limitUsage: (used: string, limit: string) => string;
	/** The select that sets a member's monthly limit in the workspace. */
	limitSelectAriaLabel: (name: string) => string;
	limitUnlimited: string;
	/** A preset in the list, e.g. "5,000 tokens a month". */
	limitOption: (tokens: string) => string;
	/** A preset on the closed select, e.g. "5K tokens". */
	limitShort: (tokens: string) => string;
	limitUpdated: string;
	limitSaveFailed: string;
	/** Why AI is paused for the signed-in user here: their limit, or the owner's tokens. */
	pausedMember: (date: string) => string;
	pausedPool: (date: string) => string;
	/** The dialog an AI item draft opens instead of calling AI when no tokens are left. */
	outOfTokensTitle: string;
	outOfTokensViewUsage: string;
	outOfTokensClose: string;
	/** Other owners' pools the signed-in user drew from as a collaborator. */
	sharedTitle: string;
	sharedExplainer: string;
	sharedUsage: (owner: string, tokens: string) => string;
	unknownOwner: string;
	/** Each workspace the user owns: its tokens this month, and turning suggestions on or off. */
	workspacesTitle: string;
	workspacesExplainer: string;
	workspacesEmpty: string;
	workspacesListLoadFailed: string;
	/** One workspace's setting. */
	workspacesLoadFailed: string;
	toggleAriaLabel: (workspace: string) => string;
	/** How many people other than the owner are in a shared workspace. */
	collaborators: (count: number) => string;
	/** What AI item drafts may see in a workspace; shown while its suggestions are on. */
	contextSummary: (seen: string) => string;
	/** In place of the summary when every one of the choices below is off. */
	contextSummaryNone: string;
	contextBoards: string;
	contextBoardsDescription: string;
	contextCategories: string;
	contextCategoriesDescription: string;
	contextRecentItems: string;
	contextRecentItemsDescription: string;
	/** Names a context switch for screen readers, since every workspace has one of each. */
	contextToggleAriaLabel: (setting: string, workspace: string) => string;
	/** Toasts for a refused suggestion request. */
	errors: {
		viewUsage: string;
		quotaExceededTitle: string;
		quotaExceeded: (date: string) => string;
		quotaExceededSharedTitle: string;
		quotaExceededShared: (date: string) => string;
		memberCapTitle: string;
		memberCap: (date: string) => string;
		rateLimitedTitle: string;
		rateLimited: string;
		disabledTitle: string;
		disabled: string;
		instanceDisabled: string;
		notPermittedTitle: string;
		notPermitted: string;
	};
}

export interface ISettingsWorkspaceInvites {
	title: string;
	description: string;
	loading: string;
	loadFailed: string;
	memberHint: string;
	createNew: string;
	createFirst: string;
	emptyTitle: string;
	emptyDescription: string;
	owner: string;
	permission: string;
	expiration: string;
	redeemed: string;
	actions: string;
	redeemedYes: string;
	redeemedNo: string;
	deleteAriaLabel: string;
	expiresInMinutes: (count: number) => string;
	expiresInHours: (count: number) => string;
	expiredAgoMinutes: (count: number) => string;
	expiredAgoHours: (count: number) => string;
	invalidExpiration: string;
	createdDialog: {
		title: string;
		warning: string;
		urlLabel: string;
		copyAriaLabel: string;
		close: string;
	};
	toasts: {
		failed: string;
		tryAgain: string;
		cannotManage: string;
		notShared: string;
		inviteDeleted: string;
		linkCopied: string;
	};
}

export interface ISettingsActivityLog {
	title: string;
	description: string;
	loading: string;
	loadFailed: string;
	adminOnly: string;
	retentionLabel: string;
	retention: (days: number) => string;
	saved: string;
	saveFailed: string;
	confirmTitle: string;
	confirmOff: string;
	confirmShorter: (days: number) => string;
	confirm: string;
	cancel: string;
	loggingOff: string;
	empty: (days: number) => string;
	loadMore: string;
	formerMember: string;
	/** Shown to every member while logging is on. */
	loggedNotice: (days: number) => string;
	columns: { time: string; actor: string; action: string; details: string };
	actions: Record<WorkspaceLogAction, string>;
}

export interface ISettingsSharedWorkspaceRequired {
	message: (feature: string) => string;
	upgradeHint: string;
	openTab: (tabName: string) => string;
}

export interface ISettingsCategories {
	pageTitle: string;
	pageDesc: string;
	loading: string;
	manager: {
		loading: string;
		loadFailed: string;
		heading: string;
		description: string;
		categoriesReadOnlyHint: string;
		newCategory: string;
		newCategoryTitle: string;
		editCategoryTitle: string;
		deleteCategoryTitle: string;
		deleteCategoryDescription: string;
		nameLabel: string;
		namePlaceholder: string;
		tagColor: string;
		noColor: string;
		editAriaLabel: string;
		deleteAriaLabel: string;
		cantDeleteAriaLabel: string;
		cantDeleteTooltip: string;
		deleteWarningTitle: string;
		deleteWarningBody: string;
		emptyStatePrefix: string;
		emptyStateHighlight: string;
		emptyStateSuffix: string;
		itemCount: (count: number) => string;
		searchPlaceholder: string;
		noSearchResults: string;
		shortcutCreate: string;
		shortcutSave: string;
		shortcutCancel: string;
		createBtn: string;
		saveBtn: string;
		deleteBtn: string;
		cancelBtn: string;
		generateBtn: string;
		generateDialogTitle: string;
		generateModePreset: string;
		generateModeCustom: string;
		generatePresetLabel: string;
		generateCustomLabel: string;
		generateCustomPlaceholder: string;
		generateSubmitBtn: string;
		generatePresetOptions: Record<
			"software" | "marketing" | "personal",
			string
		>;
		suggestionsHeading: string;
		acceptBtn: string;
		declineBtn: string;
		acceptAriaLabel: string;
		declineAriaLabel: string;
		toasts: {
			created: string;
			updated: string;
			deleted: string;
			createFailed: string;
			updateFailed: string;
			deleteFailed: string;
			generateFailed: string;
			/** Every suggestion was a category the workspace already has. */
			noNewSuggestions: string;
			acceptFailed: string;
			alreadyExists: string;
			tryAgain: string;
		};
	};
}

/** Asked before the user leaves a page with changes that aren't saved. */
export interface ISettingsUnsavedChanges {
	title: string;
	body: string;
	discardBtn: string;
	stayBtn: string;
}

export interface ISettings {
	layout: ISettingsLayout;
	unsavedChanges: ISettingsUnsavedChanges;
	profile: ISettingsProfile;
	account: ISettingsAccount;
	language: ISettingsLanguage;
	userPreferences: ISettingsUserPreferences;
	board: ISettingsBoard;
	workspace: ISettingsWorkspace;
	members: ISettingsPreferencePage;
	workspaceAccess: ISettingsWorkspaceAccess;
	users: ISettingsUsers;
	workspaceInvites: ISettingsWorkspaceInvites;
	activityLog: ISettingsActivityLog;
	aiUsage: ISettingsAiUsage;
	categories: ISettingsCategories;
	sharedWorkspaceRequired: ISettingsSharedWorkspaceRequired;
}

// ── Home ──────────────────────────────────────────────────────────────────────

// ── About ─────────────────────────────────────────────────────────────────────

// ── Security ──────────────────────────────────────────────────────────────────

// ── Contact ───────────────────────────────────────────────────────────────────

// ── Planned features ──────────────────────────────────────────────────────────

// ── Item ──────────────────────────────────────────────────────────────────────

export interface IItem {
	edit: {
		triggerLabel: string;
		dialogTitle: string;
		nameLabel: string;
		namePlaceholder: string;
		descLabel: string;
		descPlaceholder: string;
		shortcutSave: string;
		shortcutSaveAndClose: string;
		shortcutCancel: string;
		cancelBtn: string;
		saveBtn: string;
		pendingChanges: (n: number) => string;
		/** Shown when the item left the boards while its dialog was open. */
		gone: {
			title: string;
			body: string;
			/** Follows `body` when the user has changes. */
			unsaved: string;
		};
		/** Shown when someone else changed a field the user is also editing. */
		conflict: {
			title: string;
			body: string;
			useTheirs: string;
			keepMine: string;
			fields: {
				name: string;
				description: string;
				priority: string;
				categoryId: string;
				assigneeUserId: string;
			};
		};
	};
	move: {
		triggerLabel: string;
		dialogTitle: string;
		keepOnBoard: string;
		cancelBtn: string;
	};
	delete: {
		triggerLabel: string;
		dialogTitle: string;
		cancelBtn: string;
		deleteBtn: string;
	};
	archiveMenu: {
		triggerLabel: string;
		dialogTitle: string;
		body: string;
		successToast: string;
		errorToast: string;
	};
	priority: {
		heading: string;
		subheading: string;
	};
	priorities: {
		highest: string;
		high: string;
		medium: string;
		low: string;
		lowest: string;
		none: string;
	};
	category: {
		heading: string;
		none: string;
		signedOutPrompt: string;
		signUpLink: string;
		signedOutSuffix: string;
		emptyState: string;
		settingsLink: string;
		settingsLinkAria: string;
		emptyStateSuffix: string;
	};
	assignee: {
		heading: string;
		subheading: string;
		unassigned: string;
		formerCollaborator: string;
		empty: string;
		loading: string;
		updated: string;
		updateFailed: string;
	};
	multiselect: {
		itemSelected: (n: number) => string;
		selectAll: string;
		deselectAll: string;
		/** Accessible label for the dock/toolbar button that enters multiselect mode. */
		enterAria: string;
		done: string;
		toolbarAria: string;
		archive: string;
		archiveTitle: string;
		archiveBody: (n: number) => string;
		archiveConfirm: (n: number) => string;
		archivedCount: (n: number) => string;
		itemsUpdated: (n: number) => string;
		moveFailed: (n: number) => string;
		cancel: string;
	};
	new: {
		dialogTitleSingle: string;
		dialogTitleMulti: string;
		placementPrefix: string;
		placementSuffix: string;
		placementArchive: string;
		destinationLabel: string;
		archiveDestination: string;
		archivedToast: string;
		nameLabel: string;
		namePlaceholder: string;
		descLabel: string;
		descPlaceholder: string;
		keepOpenLabel: string;
		shortcutCreate: string;
		shortcutToggleMulti: string;
		shortcutCancel: string;
		cancelBtn: string;
		createBtn: string;
		createNextBtn: string;
		generateNameAria: string;
		generateDescriptionAria: string;
		nameSuggestionsLabel: string;
		/** Screen-reader prefix on the chip that restores the user's own text. */
		originalNameLabel: string;
		moreSuggestionsBtn: string;
		descriptionSuggestionLabel: string;
		descriptionGeneratedLabel: string;
		useSuggestionBtn: string;
		tryAnotherBtn: string;
		discardSuggestionBtn: string;
		undoSuggestionBtn: string;
		descriptionNeedsName: string;
		generateNamesEmpty: string;
		draftSeveralBtn: string;
		writeOneItemBtn: string;
		dialogTitleDraft: string;
		draftPromptLabel: string;
		draftPromptPlaceholder: string;
		draftBtn: string;
		draftMoreBtn: string;
		acceptDraftBtn: string;
		acceptAllDraftsBtn: string;
		discardDraftBtn: string;
		doneBtn: string;
		toasts: {
			created: string;
			createFailed: string;
			generateNamesFailed: string;
			generateDescriptionsFailed: string;
			draftFailed: string;
			draftsCreated: (count: number) => string;
			tryAgain: string;
		};
	};
}

// ── Misc ──────────────────────────────────────────────────────────────────────

export interface IItemContainer {
	boardNotFound: string;
	emptyHeading: string;
	emptyBody: string;
	searchNoMatchesHeading: string;
	searchNoMatchesBody: string;
	itemSearchPlaceholder: string;
	clearItemSearch: string;
	focusBoardAria: string;
	exitFocusBoardAria: string;
	itemCountBadgeTitle: string;
	addNewItemButtonAria: string;
	loadingItems: string;
	loadFailedHeading: string;
	loadFailedBody: string;
}

/** Empty-board template picker — column titles must match backend DatabaseDefaults for each locale. */
export interface IBoardTemplates {
	title: string;
	subtitle: string;
	columnsLabel: (count: number) => string;
	threeColumn: {
		title: string;
		blurb: string;
		detail: string;
		helpAria: string;
		boardNames: readonly [string, string, string];
	};
	fourColumn: {
		title: string;
		blurb: string;
		detail: string;
		helpAria: string;
		boardNames: readonly [string, string, string, string];
	};
	useTemplate: string;
	/** Full-page loader while the template POST mutation is in flight. */
	applyingTemplate: string;
	/** Subtitle shown instead of `subtitle` to users who cannot apply a template. */
	adminOnlySubtitle: string;
	/** Name, language and AI choices above the templates; owner only. */
	setup: {
		/** Shown instead of `subtitle` when the setup choices are visible. */
		subtitle: string;
		nameLabel: string;
		nameHelper: string;
		nameRequired: string;
		languageLabel: string;
		aiLabel: string;
		aiOff: string;
		aiOffDescription: string;
		aiOn: string;
		aiOnDescription: string;
		aiHelper: string;
		/**
		 * Name the backend gives a new account's first workspace. The English one
		 * must match WorkspaceQuery.cs.
		 */
		defaultWorkspaceName: string;
		nameTaken: string;
		saveFailed: string;
		tryAgain: string;
	};
}

// ── Legal documents (static pages; body copy lives in route files) ───────────

// ── Root ──────────────────────────────────────────────────────────────────────

export interface IPublicityBadge {
	label: string;
	private: string;
	shared: string;
}

export interface IPublicityDialog {
	title: (name: string) => string;
	body: string;
	confirm: string;
	cancel: string;
}

export interface IPublicity {
	badge: IPublicityBadge;
	optionDescriptions: {
		private: string;
		shared: string;
	};
	description: string;
	shareDialog: IPublicityDialog;
	makePrivateDialog: IPublicityDialog;
	/** Why "private" is disabled while a shared workspace has collaborators. */
	privateBlockedHint: string;
	toasts: {
		shared: string;
		private: string;
		changeFailed: string;
		tryAgain: string;
		hasMembers: string;
	};
}

export interface IBoardTable {
	itemCount: (count: number) => string;
	/** Above the other boards' items. `boards` is one or more board names, e.g. "To do and Done". */
	loadFailed: (boards: string) => string;
	searchPlaceholder: string;
	clearSearch: string;
	noResults: string;
	emptyTitle: string;
	emptyBody: string;
	boardFilterLabel: string;
	allBoards: string;
	sortLabel: string;
	sortBoard: string;
	sortName: string;
	sortPriority: string;
	colItem: string;
	colBoard: string;
	colDetails: string;
	colAssignee: string;
	selectAllAria: string;
	selectRowAria: (name: string) => string;
	selectedCount: (count: number) => string;
	clearSelection: string;
	pageRange: (from: number, to: number, total: number) => string;
	previous: string;
	next: string;
	newItem: string;
	archiveSelected: string;
}

// ── Notifications ─────────────────────────────────────────────────────────────

export interface INotifications {
	title: string;
	bellAriaLabel: string;
	bellAriaLabelUnread: (count: number) => string;
	markAllRead: string;
	empty: string;
	loadError: string;
	hide: string;
	/** Accessible label for closing the mobile notifications drawer. */
	close: string;
	/** Shown when the actor is unknown, e.g. their account was deleted. */
	someone: string;
	aWorkspace: string;
	justNow: string;
	messages: {
		itemAssigned: (actor: string, item: string) => string;
		permissionChanged: (actor: string, workspace: string) => string;
		loggingEnabled: (actor: string, workspace: string) => string;
		loggingDisabled: (actor: string, workspace: string) => string;
		retentionChanged: (actor: string, workspace: string) => string;
		fallback: string;
	};
	details: {
		retentionDays: (days: number) => string;
		retentionChange: (from: number, to: number) => string;
		/** Turning the log off deletes what it holds at the next purge. */
		loggingDisabled: string;
	};
}

export interface IArchive {
	heading: string;
	itemCount: (count: number) => string;
	searchPlaceholder: string;
	clearSearch: string;
	noResults: string;
	emptyTitle: string;
	emptyBody: string;
	sortLabel: string;
	sortNewest: string;
	sortOldest: string;
	sortName: string;
	sortPriority: string;
	colItem: string;
	colDetails: string;
	colSourceBoard: string;
	colArchivedBy: string;
	colArchivedAt: string;
	fromBoard: (board: string) => string;
	selectAllAria: string;
	selectRowAria: (name: string) => string;
	selectedCount: (count: number) => string;
	clearSelection: string;
	pageRange: (from: number, to: number, total: number) => string;
	previous: string;
	next: string;
	tooMany: (max: number) => string;
	restoreSelected: string;
	restoreTitle: string;
	restoreBody: (count: number) => string;
	restoreChooseBoard: string;
	restoreConfirm: (count: number) => string;
	restoredToast: (count: number) => string;
	restoreFailed: string;
	restoreForbidden: string;
	restoreNotFound: string;
	restoreValidationFailed: string;
	restoreConflict: string;
	deleteSelected: string;
	deleteConfirmTitle: string;
	deleteConfirmBody: (count: number) => string;
	deleteConfirmAction: string;
	deletedToast: (count: number) => string;
	deleteFailed: string;
	deleteForbidden: string;
	deleteNotFound: string;
	deleteValidationFailed: string;
	cancel: string;
	onboardingTitle: string;
	onboardingBody: string;
	onboardingCta: string;
}

export interface IOnboarding {
	title: string;
	badge: string;
	joinTitle: string;
	/** Sentence above the join button. Must include `{{username}}`. */
	joinPrompt: string;
	joinWorkspace: string;
	missingLink: string;
	joinFailed: string;
}

export interface ITranslations {
	common: ICommon;
	settings: ISettings;
	item: IItem;
	publicity: IPublicity;
	itemContainer: IItemContainer;
	boardTemplates: IBoardTemplates;
	archive: IArchive;
	notifications: INotifications;
	boardTable: IBoardTable;
	onboarding: IOnboarding;
	authPages: IAuthPages;
}
