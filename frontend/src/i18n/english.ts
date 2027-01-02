import type { ITranslations } from "./ITranslations";

export const en: ITranslations = {
	common: {
		nav: {
			home: "Home",
			board: "Board",
			boardPageTitle: "Board – Kunbord",
			archivePageTitle: "Archive – Kunbord",
			archiveView: "Archive",
			viewBoard: "Board",
			viewTable: "Table",
			viewSwitcherAria: "Board view",
			boardLayoutSwitcherAria: "Board layout",
			dockAdd: "Add",
			dockSelect: "Select",
			settings: "Settings",
			signIn: "Sign In",
			signUp: "Sign Up",
			signOut: "Sign Out",
			workspace: "Workspace",
			presenceOnline: "{{count}} online",
			presenceOnlineAria: "{{count}} users connected to this workspace",
			connectionReconnecting: "Reconnecting…",
			connectionLost: "Not connected",
			connectionReconnect: "Reconnect",
		},
		auth: {
			signInTitle: "Sign in – Kunbord",
			signInDescription:
				"Sign in to Kunbord to open your encrypted kanban boards and workspaces.",
			signUpTitle: "Sign up – Kunbord",
			signUpDescription:
				"Create a Kunbord account for encrypted kanban boards and workspaces.",
			forgotPasswordTitle: "Forgot password – Kunbord",
			resetPasswordTitle: "New password – Kunbord",
			confirmEmailTitle: "Confirm email – Kunbord",
			signOutFailed: "Could not sign out. Check your connection and try again.",
		},
		privacyChoices: {
			banner: {
				regionLabel: "Privacy choices",
				body: "Kunbord uses essential cookies for sign-in and security. If you allow it, we also collect usage statistics with Umami, which sets no cookies. There are no advertising cookies.",
				decline: "Decline",
				configure: "Configure",
			},
			options: {
				essential: {
					label: "Essential",
					description:
						"Sign-in, security, and remembering your theme, workspace, view, last settings tab and these choices. Always on, because the service needs them.",
				},
				analytics: {
					label: "Usage statistics",
					description:
						"Counts which pages are visited, with Umami. No cookies, and not linked to your account.",
				},
				performance: {
					label: "Performance measurements",
					description:
						"How quickly pages load and respond (Core Web Vitals), so we can find slow pages.",
				},
				referrer: {
					label: "Referring site",
					description: "The address of the site that linked you here.",
				},
				deviceDetails: {
					label: "Screen size and language",
					description: "Your screen size and your browser's language.",
				},
				serverNote:
					"With usage statistics on, our analytics server also works out your browser, operating system and country from each request. Turning usage statistics off stops all of it.",
			},
			dialog: {
				title: "Privacy settings",
				intro:
					"Choose what Kunbord may measure in this browser. Everything optional is off until you turn it on, and you can change it at any time in Settings.",
				storageNote:
					"Your choice is saved in this browser, and we ask again after 12 months.",
				declineAll: "Decline all",
				allowAll: "Allow all",
				saveChoices: "Save choices",
			},
			settings: {
				title: "Privacy",
				description:
					"Analytics choices for this browser. Changes apply straight away.",
			},
			storage: {
				toggle: "Essential storage",
				scope:
					"These are always on, because sign-in and the site need them. Usage statistics add nothing here: Umami stores nothing in your browser.",
				localStorage: "Saved in this browser",
				cookies: "Cookies",
				items: {
					selectedWorkspace: {
						purpose: "The workspace you last opened.",
						duration: "Until you sign out",
					},
					appView: {
						purpose: "Whether you last had the board or the archive open.",
						duration: "Until you sign out",
					},
					boardViewMode: {
						purpose: "Whether boards are shown as columns or as a table.",
						duration: "Until you sign out",
					},
					lastSettingsTab: {
						purpose: "The settings tab you last had open.",
						duration: "Until you sign out",
					},
					theme: {
						purpose: "Your colour scheme: system, light or dark.",
						duration: "Until you change it",
					},
					privacyChoices: {
						purpose: "The choices in this dialog.",
						duration: "12 months",
					},
					session: {
						purpose:
							"Shows that you're signed in. Renewed while you use Kunbord.",
						duration: "14 days after your last visit, or until you sign out",
					},
				},
			},
		},
		error: {
			title: "Something went wrong",
			retry: "Retry",
		},
		cancel: "Cancel",
		save: "Save",
		delete: "Delete",
		loading: "Loading…",
		loadingApp: "Loading app…",
		signingIn: "Signing you in…",
		loadingBoards: "Loading boards…",
		colorNames: {
			Blue: "Blue",
			Brown: "Brown",
			Cobalt: "Cobalt",
			Crimson: "Crimson",
			Cyan: "Cyan",
			Forest: "Forest",
			Gray: "Gray",
			Green: "Green",
			Lime: "Lime",
			Magenta: "Magenta",
			Olive: "Olive",
			Orange: "Orange",
			Pink: "Pink",
			Purple: "Purple",
			Red: "Red",
			Sea: "Sea",
			Teal: "Teal",
			Yellow: "Yellow",
		},
		toasts: {
			errorRollbackDescription: "Your last change was undone.",
		},
		appUpdate: {
			title: "Kunbord was updated",
			description: (version: string) => `Reload to use version ${version}.`,
			reload: "Reload",
		},
	},
	settings: {
		layout: {
			users: "Users and permissions",
			global: "Global",
			workspaceSpecific: "Workspace specific",
			allSettings: "All settings",
			groupAccount:
				"Profile, account, AI usage, workspaces, preferences, and users",
			groupCollaboration: "Collaboration",
			profile: "Profile",
			account: "Account",
			workspaces: "Workspaces",
			manageBoards: "Manage boards",
			preferences: "Preferences",
			aiUsage: "AI",
			aiUsageWorkspace: "AI usage",
			members: "Members",
			activityLog: "Activity log",
			categories: "Categories",
		},
		unsavedChanges: {
			title: "Leave without saving?",
			body: "Some changes on this page aren't saved. They are lost if you leave.",
			discardBtn: "Discard",
			stayBtn: "Keep editing",
		},
		language: {
			title: "Language",
			description:
				"Choose your preferred language for the application interface.",
			languageOptions: {
				en: "English",
				no: "Norwegian (Norsk)",
			},
		},
		profile: {
			title: "Profile",
			description:
				"This name is shown to others when you share a workspace. It is separate from your sign-in account.",
			loading: "Loading profile…",
			loadFailed: "Could not load profile.",
			saved: "Profile saved.",
			saveFailed: "Failed to save profile.",
			tryAgain: "Please try again.",
			save: "Save profile",
			usernameLabel: "Display name",
			usernameHelper:
				"Required and must be unique. Collaborators see this in shared workspaces.",
			usernameRequired: "Display name is required.",
			usernameTaken: "Display name is already taken",
			usernameTakenDescription:
				"Choose a different display name and try again.",
			colorLabel: "Profile color",
			colorHelper: "Shown on your profile picture in shared workspaces.",
			previewLabel: "Shown as",
			previewEmpty: "Enter a display name to preview how you appear.",
			sectionTitle: "How others see you",
		},
		account: {
			title: "Account",
			description:
				"The email and password you sign in with. They're separate from your display name.",
			signOut: "Sign out",
			manageAccount: "Manage account",
			userMenuLabel: "Account menu",
			email: {
				title: "Email",
				current: "You sign in with",
				reveal: "Show full email",
				hide: "Hide email",
				unconfirmed: "Not confirmed",
				resendConfirmation: "Send the confirmation link again",
				confirmationResent: "Sent. Check your inbox.",
				newEmail: "New email",
				password: "Your password",
				submit: "Change email",
				confirmationSent: (email) =>
					`We sent a link to ${email}. Your email changes when you open it.`,
				changed: (email) => `You now sign in with ${email}.`,
				unchanged: "That is already your email.",
				taken: "Another account uses that email.",
				invalid: "Enter a valid email address.",
			},
			password: {
				title: "Password",
				current: "Current password",
				new: "New password",
				submit: "Change password",
				changed:
					"Your password is changed. Other devices are signed out within a minute.",
			},
			wrongPassword: "Wrong password.",
			deleteAccount: {
				sectionTitle: "Delete account",
				sectionBody:
					"Deletes your account, every workspace you own (also for the people you share them with), and your access to other people's workspaces.",
				button: "Delete account",
				destructiveLabel: "Destructive action",
				dialogTitle: "Delete your account?",
				dialogDescription:
					"Your account, your profile and every workspace you own will be permanently deleted, and you will be signed out. This action cannot be undone.",
				warningTitle: "Members of your shared workspaces lose them too",
				warningBody:
					"Workspaces other people own are kept, without you in them.",
				confirmPrompt: "Type",
				confirmWord: "Delete account",
				confirmSuffix: "to confirm",
				cancelBtn: "Cancel",
				failedTitle: "Could not delete your account",
				failedBody:
					"Please try again. If it keeps failing, contact whoever runs this Kunbord.",
				ownerHasMembers:
					"You own this Kunbord, and other accounts still use it, so your account can't be deleted yet.",
			},
		},
		userPreferences: {
			loading: "Loading preferences…",
			loadFailed: "Could not load preferences.",
			saved: "Preferences saved.",
			saveFailed: "Failed to save preferences.",
			tryAgain: "Please try again.",
			pages: {
				preferences: {
					title: "Preferences",
					description:
						"Language, colour scheme, and motion. These apply to every workspace. Privacy choices apply to this browser. What boards show is under Manage boards.",
				},
			},
			sections: {
				appearance: "Appearance",
				accessibility: "Accessibility",
			},
			controls: {
				columnLayout: "Column layout",
				columnLayoutDescription:
					"Number of board columns shown side by side. Auto fills the available width responsively — use a fixed number to lock the layout.",
				cardDensity: "Card density",
				cardDensityDescription:
					"Adjusts padding on item cards. Compact fits more cards on screen; Comfortable gives more breathing room between them.",
				wrapColumns: "Wrap columns",
				wrapColumnsDescription:
					"When on, columns wrap onto new rows when they don't fit the screen. When off, all columns stay in one row and scroll horizontally.",
				itemCount: "Item count",
				itemCountDescription:
					"Shows the number of items at the top of each board.",
				boardDescriptions: "Board descriptions",
				boardDescriptionsDescription:
					"Shows the board's description text beneath the column title in the column header.",
				stripedBoards: "Striped boards",
				stripedBoardsDescription:
					"Gives every other card on a board a slightly stronger background, so the cards are easier to tell apart.",
				theme: "Theme",
				themeDescription:
					"Sets the colour scheme. System follows your OS setting and switches automatically between light and dark.",
				animations: "Animations",
				animationsDescription:
					"Enables motion effects like drag-and-drop animations and UI transitions. Turn off for reduced motion or a snappier feel.",
				boardTableSwitch: "Show board/table switch",
				boardTableSwitchDescription:
					"Adds a Board / Table switch above the boards, to see them as a table instead. The preview doesn't show it.",
			},
			options: {
				auto: "Auto",
				compact: "Compact",
				default: "Default",
				comfortable: "Comfortable",
				system: "System",
				light: "Light",
				dark: "Dark",
			},
			emailNotifications: {
				title: "Email notifications",
				description:
					"How often you get an email about new notifications in each shared workspace. Only you see this choice.",
				loading: "Loading email notifications…",
				loadFailed: "Could not load email notifications.",
				empty:
					"You are not in any shared workspaces. Private workspaces have no notifications to email.",
				sentTo: "Emails go to",
				selectAriaLabel: (workspaceName: string) =>
					`Email notifications for ${workspaceName}`,
				intervals: {
					off: "Off",
					hourly: "Every hour",
					sixHours: "Every 6 hours",
					daily: "Daily",
					threeDays: "Every 3 days",
					weekly: "Weekly",
					monthly: "Every 30 days",
				},
			},
		},
		board: {
			pageTitle: "Boards",
			pageDesc: "Manage boards for the selected workspace.",
			loading: "Loading settings…",
			loadFailed: "Failed to load board settings. Please try again.",
			adminOnlyHint:
				"Only workspace owners and admins can manage boards in a shared workspace.",
			createDialog: {
				title: "New board",
				triggerLabel: "New board",
				createTooltip: "Create a new board",
				nameLabel: "Name",
				namePlaceholder: "e.g. In progress",
				descLabel: "Description",
				descPlaceholder:
					"A short description of the board's purpose (optional)",
				colorLabel: "Board colour",
				colorRequired: "*",
				colorHint:
					"The accent colour shown on the board header and used as a visual marker across your workspace. Required.",
				noColors: "No colours available.",
				shortcutCreate: "Create",
				shortcutCancel: "Cancel",
				cancelBtn: "Cancel",
				createBtn: "Create",
			},
			editDialog: {
				title: (name: string) => `Edit ${name}`,
				triggerLabel: "Edit",
				nameLabel: "Name",
				namePlaceholder: "e.g. In progress",
				descLabel: "Description",
				descPlaceholder:
					"A short description of the board's purpose (optional)",
				colorLabel: "Board colour",
				noColors: "No colours available.",
				shortcutSave: "Save changes",
				shortcutCancel: "Cancel",
				cancelBtn: "Cancel",
				saveBtn: "Save changes",
			},
			clearDialog: {
				actionLabel: "Move to archive",
				title: (name: string) => `Archive all items from ${name}?`,
				body: "Every item on this board will be moved to the workspace archive. The board itself stays.",
				countWillBeArchived: (n: number) =>
					`${n} ${n === 1 ? "item" : "items"} will be moved to the archive`,
				restoreHint:
					"You can restore archived items to a board, or delete them for good, on the Archive page.",
				confirmPrompt: "Type",
				confirmWord: "Archive items",
				confirmSuffix: "to confirm",
				confirmHint: "This keeps a board from being emptied by accident.",
				shortcutConfirm: "to confirm",
				shortcutCancel: "Cancel",
				clearBtn: "Archive items",
				cancelBtn: "Cancel",
				alreadyEmpty: "Board is already empty",
				triggerLabel: "Archive",
				clearBoardAriaLabel: "Type Archive items to confirm",
			},
			deleteDialog: {
				destructiveLabel: "Destructive action",
				title: (name: string) => `Delete ${name}?`,
				body: "This board will be permanently deleted along with all its settings and configuration. This action cannot be undone.",
				bulletRemoved: "The board will be permanently removed.",
				requireEmpty:
					"Only empty boards can be deleted. Archive the items first.",
				deleteBtn: "Delete board",
				cancelBtn: "Cancel",
				requireEmptyTooltip: "Archive all items before deleting this board",
				triggerLabel: "Delete",
			},
			layout: {
				heading: "Layout",
				subheading: "Drag the boards into the order you want them shown in.",
				reorderBoard: (name: string) => `Reorder ${name}`,
				dragInstructions:
					"Press the space bar to pick up the board. Move it with the arrow keys, press the space bar again to drop it, or Escape to cancel.",
				phoneNote:
					"This is how the boards look on a computer. Phones always show one board per row.",
				ownerOnlyHint: "Only the workspace owner can change these settings.",
				viewHeading: "Your view",
				viewSubheading:
					"Only you see these choices, and only in this workspace.",
				example: {
					name: "Example item",
					otherName: "Another example",
					description: "With a description",
				},
			},
			actions: {
				heading: "Board actions",
				searchPlaceholder: "Search name, description or colour",
				clearSearch: "Clear search",
				noMatches: "No boards match your search.",
			},
			toasts: {
				updated: "Board updated.",
				updatedDesc: "Changes saved.",
				cleared: "Items archived.",
				clearedDesc: (n: number) =>
					`Moved ${n} ${n === 1 ? "item" : "items"} to the archive.`,
				deleted: "Board deleted.",
				deletedDesc: (name: string) => `Removed “${name}”.`,
				moved: "Board moved.",
				movedDesc: "Order updated.",
				createFailed: "Failed to create board",
				updateFailed: "Failed to update board",
				clearFailed: "Failed to archive items",
				deleteFailed: "Failed to delete board",
				moveFailed: "Failed to move board",
				tryAgain: "Please try again.",
			},
		},
		workspace: {
			pageTitle: "Workspaces",
			pageDesc:
				"Workspaces group your boards. Create, rename, or delete them here — changes affect your entire account. Board settings below are scoped to the selected workspace.",
			loading: "Loading settings…",
			manager: {
				heading: "Workspaces",
				newWorkspace: "New workspace",
				newWorkspaceTitle: "New workspace",
				editCardLabel: (name: string) => `Edit ${name}`,
				backToGrid: "All workspaces",
				deleteWorkspaceTitle: "Delete {{name}}?",
				nameLabel: "Name",
				namePlaceholder: "e.g. Personal, Work, Side project",
				createTooltip: "Create a new workspace",
				createNotAllowed:
					"You can't create workspaces. Ask the owner or an admin of this Kunbord for access.",
				ownedByOthersHint:
					"You can open the workspaces you own. Only the owner can change the others.",
				onlyWorkspaceHint:
					"This is the only workspace you own, so you can't delete it.",
				deleteHint:
					"Deletes the workspace with all its boards and items. This can't be undone.",
				shortcutCreate: "Create",
				shortcutDelete: "to confirm",
				shortcutCancel: "Cancel",
				createBtn: "Create",
				saveNameBtn: "Save name",
				saveAppearanceBtn: "Save icon and colour",
				cancelBtn: "Cancel",
				destructiveLabel: "Destructive action",
				deleteDescription:
					"This workspace and all its boards and items will be permanently deleted. This action cannot be undone.",
				deleteWarningTitle:
					"All boards and their items in this workspace will be permanently erased",
				deleteWarningBody:
					"No trash, no undo, no history. Once gone, they're gone.",
				confirmPrompt: "Type",
				confirmWord: "Delete workspace",
				confirmSuffix: "to confirm",
				confirmHint:
					"This confirms you understand this action is irreversible.",
				deleteBtn: "Delete workspace",
				appearance: {
					iconLabel: "Icon",
					noIcon: "First letter of the name",
					iconNames: {
						astroid: "Star",
						bird: "Bird",
						bug: "Bug",
						clover: "Clover",
						club: "Club",
						coffee: "Coffee",
						duck: "Duck",
						feather: "Feather",
						flower: "Flower",
						leaf: "Leaf",
						mountain: "Mountain",
						rose: "Rose",
						spade: "Spade",
						sprout: "Sprout",
						stone: "Stone",
						volcano: "Volcano",
					},
					colorLabel: "Colour",
					defaultColor: (color: string) => `Default (${color})`,
					defaultColorShort: "Default",
				},
				activeBadge: "Active",
				counts: {
					boards: (count: number) => (count === 1 ? "board" : "boards"),
					items: (count: number | null) => (count === 1 ? "item" : "items"),
				},
				toasts: {
					created: "Workspace created.",
					renamed: "Name saved.",
					appearanceSaved: "Icon and colour saved.",
					deleted: "Workspace deleted.",
					deletedDesc: (name: string) =>
						`${name} and all its boards have been removed.`,
					createFailed: "Failed to create workspace.",
					renameFailed: "Couldn't save the name.",
					appearanceFailed: "Couldn't save the icon and colour.",
					deleteFailed: "Failed to delete workspace.",
					tryAgain: "Please try again.",
				},
			},
		},
		members: {
			title: "Members",
			description:
				"Who can open this workspace, what each person can do, and links to invite more people.",
		},
		workspaceAccess: {
			loading: "Loading access…",
			collaborators: "Collaborators",
			empty: "No collaborators yet.",
			removeAriaLabel: "Remove collaborator",
			permissionSelectAriaLabel: (name: string) => `Permission for ${name}`,
			you: "You",
			cancel: "Cancel",
			leave: {
				title: "Leave workspace",
				description:
					"Stop collaborating on this workspace. You lose access to its boards and items.",
				button: "Leave workspace",
				confirmTitle: (workspaceName) => `Leave ${workspaceName}?`,
				confirmBody:
					"You lose access right away. To come back, someone has to invite you again.",
				confirmAction: "Leave",
			},
			removeConfirm: {
				title: (name) => `Remove ${name}?`,
				body: "They lose access to this workspace right away. You can invite them again later.",
				action: "Remove",
			},
			table: {
				name: "Name",
				permission: "Permission",
				actions: "Actions",
			},
			permissions: {
				read: "Read",
				edit: "Edit",
				delete: "Archive",
				admin: "Admin",
				owner: "Owner",
			},
			permissionDescriptions: {
				read: "View boards and items.",
				edit: "View, create, and update items.",
				delete: "Edit items, and archive them.",
				admin:
					"Permanently delete archived items, and manage boards, categories, and invites.",
				owner: "Admin access, plus members and workspace settings.",
			},
			legendTitle: "What each permission allows",
			loadFailed: "Could not load workspace access.",
			memberHint:
				"You can view who has access. Only the workspace owner can add or remove collaborators.",
			adminHint:
				"You can change read, edit, and archive access. Only the workspace owner can grant or change admins, or add and remove collaborators.",
			toasts: {
				removed: "Collaborator removed.",
				left: "You left the workspace.",
				updated: "Permission updated.",
				failed: "Something went wrong.",
				ownerOnly: "Only the workspace owner can manage access.",
				adminOwnerOnly:
					"Only the workspace owner can grant or change admin access.",
				concurrentUpdate:
					"Access was just changed by someone else. Please try again.",
				tryAgain: "Please try again.",
				alreadyHasAccess: "That user already has access.",
				notShared: "Collaborators can only be added on a shared workspace.",
				invalidUserId: "Enter a valid user ID.",
			},
		},
		users: {
			title: "Users and permissions",
			description:
				"Everyone with an account on this Kunbord. Workspace access is set per workspace, on its Members page.",
			loading: "Loading users…",
			loadFailed: "Could not load users.",
			tryAgain: "Try again",
			rolesTitle: "What each role means",
			listTitle: "All users",
			permissionsExplainer:
				"“AI” lets someone use AI suggestions in every workspace that has them on. “Create workspaces” lets them make new ones; everyone keeps those they have. Changes are saved at once. New users start without AI.",
			permissionsAiOff:
				"AI is off for everyone, so the AI switches have no effect until it is turned on again on the AI page.",
			permissionsLoadFailed: "Could not load what each user can do.",
			table: {
				name: "Name",
				role: "Role",
				ai: "AI",
				createWorkspaces: "Create workspaces",
			},
			aiAriaLabel: (name: string) => `AI for ${name}`,
			createWorkspacesAriaLabel: (name: string) =>
				`Create workspaces for ${name}`,
			roleSelectAriaLabel: (name: string) => `Role for ${name}`,
			roleUpdated: "Role updated.",
			permissionUpdated: "Permission updated.",
			saveFailed: "Could not save the change.",
			saveFailedDescription:
				"The list now shows what is saved. Please try again.",
			roles: {
				Owner: "Owner",
				Admin: "Admin",
				Member: "User",
			},
			roleDescriptions: {
				Owner:
					"Set up this Kunbord. Can do what an admin can, for admins too, and chooses the admins. There is only one.",
				Admin:
					"Decides which users can use AI and create workspaces, and can turn AI off for everyone. Can't open other people's workspaces.",
				Member:
					"Can join workspaces they are invited to. The owner and admins decide whether they can use AI and create workspaces.",
			},
		},
		aiUsage: {
			title: "AI",
			description:
				"Every AI suggestion in a workspace you own uses your monthly AI tokens, whoever asks for it. Each workspace's AI usage page shows who used them there.",
			loading: "Loading AI usage…",
			loadFailed: "Could not load AI usage.",
			tryAgain: "Try again",
			instanceTitle: "AI for this Kunbord",
			instanceToggle: "Allow AI",
			instanceToggleDescription:
				"When this is off, nobody can use AI. When it is on, users who are allowed to can use it, in workspaces that have it on. Those settings are kept either way.",
			instanceSaveFailed: "Could not turn AI on or off.",
			instanceOff:
				"AI is turned off for everyone on this Kunbord. The owner or an admin can turn it on.",
			notPermitted:
				"You can't use AI suggestions. Ask the owner or an admin of this Kunbord for access. You still decide whether others can use them in your workspaces.",
			workspacesInstanceOff:
				"AI is off for everyone on this Kunbord. Your choices are kept for when it is turned on again.",
			tokensTitle: "AI tokens this month",
			meterLabel: "Tokens used",
			meterInfo:
				"Tokens measure how much text the AI reads and writes. A name or description suggestion uses a few hundred. Unused tokens don't carry over to the next month.",
			meterInfoAriaLabel: "About AI tokens",
			remaining: (remaining: string, limit: string) =>
				`${remaining} of ${limit} tokens left`,
			used: (used: string) => `${used} used`,
			usedThisMonth: (used: string) => `${used} tokens used this month`,
			noMonthlyLimit: "No monthly limit",
			resetsOn: (date: string) => `Resets on ${date}`,
			low: "You've used most of this month's tokens.",
			exhausted: (date: string) =>
				`This month's tokens are used up. AI suggestions in your workspaces are paused until ${date}.`,
			deletedWorkspaces: "Deleted workspaces",
			deletedWorkspacesNote:
				"Tokens they used before you deleted them still count this month.",
			otherWorkspaces: "Other workspaces",
			otherWorkspacesNote:
				"They are missing from this list. Reload the page to see them.",
			workspaceTitle: "AI usage",
			workspaceDescription:
				"AI suggestions in this workspace use the owner's monthly AI tokens, which are shared by all their workspaces.",
			workspaceTokensTitle: "AI tokens in this workspace",
			workspaceMeterLabel: "Used here",
			workspaceMeterInfo:
				"This workspace's share of the owner's monthly tokens. Tokens measure how much text the AI reads and writes; a name or description suggestion uses a few hundred.",
			workspaceUsed: (used: string, limit: string) =>
				`${used} of the ${limit} monthly tokens`,
			membersTitle: "Who used AI here",
			membersNote:
				"This month only. People who left the workspace, and people who deleted their accounts, are each combined into one row.",
			visibilityNote:
				"The owner and admins of this workspace can see how many tokens each person used here this month, and can set a monthly limit for each member. Everyone else sees their own use and limit, and one total for the rest.",
			membersEmpty: "No one has used AI in this workspace this month.",
			you: "You",
			otherCollaborators: "Other collaborators",
			formerCollaborators: "Former collaborators",
			deletedAccounts: "Deleted accounts",
			memberUsage: (tokens: string) => `${tokens} tokens`,
			limitUsage: (used: string, limit: string) =>
				`${used} of the ${limit}-token monthly limit used`,
			limitSelectAriaLabel: (name: string) => `AI limit for ${name}`,
			limitUnlimited: "Unlimited",
			limitOption: (tokens: string) => `${tokens} tokens a month`,
			limitShort: (tokens: string) => `${tokens} tokens`,
			limitUpdated: "AI limit updated.",
			limitSaveFailed: "Could not save the AI limit.",
			pausedMember: (date: string) =>
				`You've used your AI tokens in this workspace. They reset on ${date}.`,
			pausedPool: (date: string) =>
				`The owner's AI tokens are used up. AI suggestions are back on ${date}.`,
			outOfTokensTitle: "Out of AI tokens",
			outOfTokensViewUsage: "View AI usage",
			outOfTokensClose: "Close",
			sharedTitle: "Workspaces shared with you",
			sharedExplainer:
				"AI suggestions in someone else's workspace use the owner's tokens, not yours. The owner and that workspace's admins can see how many you've used there this month, and can limit it.",
			sharedUsage: (owner: string, tokens: string) =>
				`${tokens} of ${owner}'s tokens`,
			unknownOwner: "a workspace owner",
			workspacesTitle: "AI in your workspaces",
			workspacesExplainer:
				"Choose which of your workspaces show AI suggestions for item names, descriptions and categories and AI item drafts, and what drafts may see. What people type into those fields is sent to an AI model. The tokens are this month's.",
			workspacesEmpty:
				"You don't own any workspaces yet. In a shared workspace, the owner decides whether AI suggestions are on.",
			workspacesListLoadFailed: "Could not load your workspaces.",
			workspacesLoadFailed: "Could not load this workspace's setting.",
			toggleAriaLabel: (workspace: string) => `AI suggestions in ${workspace}`,
			collaborators: (count: number) =>
				count === 0
					? "No collaborators yet"
					: `${count} ${count === 1 ? "collaborator" : "collaborators"}`,
			contextSummary: (seen: string) => `AI drafts see ${seen}`,
			contextSummaryNone:
				"AI drafts only see the names of the workspace and the board they are for",
			contextBoards: "Board names",
			contextBoardsDescription:
				"Drafts see the names of the workspace's other boards, so items fit the board they are for.",
			contextCategories: "Category names",
			contextCategoriesDescription:
				"Drafts see your category names and can put each item in one of them.",
			contextRecentItems: "Recent item names",
			contextRecentItemsDescription:
				"Drafts see the names of the 10 newest items on the board, to match your naming and avoid repeats. These names are sent to the AI model.",
			contextToggleAriaLabel: (setting: string, workspace: string) =>
				`${setting} in AI drafts for ${workspace}`,
			errors: {
				viewUsage: "View usage",
				quotaExceededTitle: "You've used this month's AI tokens",
				quotaExceeded: (date: string) => `They reset on ${date}.`,
				quotaExceededSharedTitle: "The owner's AI tokens are used up",
				quotaExceededShared: (date: string) =>
					`AI suggestions in this workspace are back on ${date}.`,
				memberCapTitle: "You've reached your AI limit",
				memberCap: (date: string) =>
					`You've reached the AI limit an owner or admin set for you in this workspace. It resets on ${date}.`,
				rateLimitedTitle: "Too many AI requests",
				rateLimited: "Wait a minute and try again.",
				disabledTitle: "AI suggestions are off",
				disabled:
					"The workspace owner turned off AI suggestions for this workspace.",
				instanceDisabled: "AI is turned off for everyone on this Kunbord.",
				notPermittedTitle: "You can't use AI suggestions",
				notPermitted: "Ask the owner or an admin of this Kunbord for access.",
			},
		},
		workspaceInvites: {
			title: "Invite links",
			description:
				"Create single-use invite links for the selected workspace. The full link is shown only once when you create it. Admins and the owner can manage invites.",
			loading: "Loading invites…",
			loadFailed: "Could not load invite links.",
			memberHint:
				"Only the workspace owner and admins can create and revoke invite links.",
			createNew: "Create new invite",
			createFirst: "Create link",
			emptyTitle: "Create your first invite link",
			emptyDescription:
				"Invite links are a secure way to invite new members to your workspace. Each link can be used once and expires after a set time.",
			owner: "Owner",
			permission: "Permission",
			expiration: "Expiration",
			redeemed: "Redeemed",
			actions: "Actions",
			redeemedYes: "Yes",
			redeemedNo: "No",
			deleteAriaLabel: "Revoke invite",
			expiresInMinutes: (count: number) => `in ${count}m`,
			expiresInHours: (count: number) => `in ${count}hrs`,
			expiredAgoMinutes: (count: number) => `${count}m ago`,
			expiredAgoHours: (count: number) => `${count}hrs ago`,
			invalidExpiration: "Invalid expiration",
			createdDialog: {
				title: "Invite link created",
				warning:
					"Copy this link now. The token is stored hashed and cannot be shown again.",
				urlLabel: "Invite URL",
				copyAriaLabel: "Copy invite link",
				close: "Done",
			},
			toasts: {
				failed: "Something went wrong.",
				tryAgain: "Please try again.",
				cannotManage: "You cannot manage invite links.",
				notShared: "Invite links can only be created on a shared workspace.",
				inviteDeleted: "Invite link revoked.",
				linkCopied: "Invite link copied.",
			},
		},
		categories: {
			pageTitle: "Categories",
			pageDesc:
				"Manage categories for the selected workspace. Categories label items for filtering and organisation.",
			loading: "Loading settings…",
			manager: {
				loading: "Loading categories…",
				loadFailed: "Failed to load categories.",
				heading: "Categories",
				description:
					"Label items with categories for filtering and organisation.",
				categoriesReadOnlyHint:
					"Only workspace owners and admins can manage categories in a shared workspace.",
				newCategory: "New category",
				newCategoryTitle: "New category",
				editCategoryTitle: "Edit category",
				deleteCategoryTitle: "Delete {{name}}?",
				deleteCategoryDescription:
					"This category will be permanently removed. Items previously assigned to it will be uncategorised.",
				nameLabel: "Name",
				namePlaceholder: "e.g. Bug, Feature, Enhancement…",
				tagColor: "Tag colour",
				noColor: "None",
				editAriaLabel: "Edit category",
				deleteAriaLabel: "Delete category",
				cantDeleteAriaLabel: "Cannot delete — category has items",
				cantDeleteTooltip:
					"Remove all items using this category before deleting.",
				deleteWarningTitle: "The category will be permanently removed.",
				deleteWarningBody: "This action cannot be undone.",
				emptyStatePrefix: "No categories yet.",
				emptyStateHighlight: "Create your first",
				emptyStateSuffix: "to start labelling items.",
				itemCount: (count: number) =>
					count === 1 ? "1 item" : `${count} items`,
				searchPlaceholder: "Search categories",
				noSearchResults: "No categories match your search.",
				shortcutCreate: "Create",
				shortcutSave: "Save changes",
				shortcutCancel: "Cancel",
				createBtn: "Create",
				saveBtn: "Save",
				deleteBtn: "Delete",
				cancelBtn: "Cancel",
				generateBtn: "Generate",
				generateDialogTitle: "Generate categories",
				generateModePreset: "Preset",
				generateModeCustom: "Custom",
				generatePresetLabel: "Choose a preset",
				generateCustomLabel: "Describe your categories",
				generateCustomPlaceholder:
					"e.g. categories for a home renovation project…",
				generateSubmitBtn: "Generate",
				generatePresetOptions: {
					software: "Software project",
					marketing: "Marketing campaign",
					personal: "Personal productivity",
				},
				suggestionsHeading: "Suggested categories",
				acceptBtn: "Accept",
				declineBtn: "Decline",
				acceptAriaLabel: "Accept suggested category",
				declineAriaLabel: "Decline suggested category",
				toasts: {
					created: "Category created.",
					updated: "Category updated.",
					deleted: "Category deleted.",
					createFailed: "Failed to create category.",
					updateFailed: "Failed to update category.",
					deleteFailed: "Failed to delete category.",
					generateFailed: "Failed to generate categories.",
					noNewSuggestions:
						"No new categories: you already have the ones suggested. Try another prompt.",
					acceptFailed: "Failed to accept category.",
					alreadyExists:
						"A category with this name already exists. Decline it or pick another.",
					tryAgain: "Please try again.",
				},
			},
		},
		activityLog: {
			title: "Activity log",
			description:
				"A record of changes in this shared workspace. Only admins and the owner can see it, and only the owner can turn it on or off.",
			loading: "Loading activity…",
			loadFailed: "Could not load the activity log.",
			adminOnly: "Only admins and the owner can view the activity log.",
			retentionLabel: "Keep entries for",
			retention: (days: number) =>
				days === 0 ? "Off" : `${days} ${days === 1 ? "day" : "days"}`,
			saved: "Activity log setting saved.",
			saveFailed: "Could not save the activity log setting.",
			confirmTitle: "Delete log entries?",
			confirmOff:
				"All log entries will be permanently deleted within 24 hours.",
			confirmShorter: (days: number) =>
				`Entries older than ${days} days will be permanently deleted within 24 hours.`,
			confirm: "Save",
			cancel: "Cancel",
			loggingOff: "Logging is off.",
			empty: (days: number) => `No activity in the last ${days} days.`,
			loadMore: "Load more",
			formerMember: "Former member",
			loggedNotice: (days: number) =>
				`Activity in this workspace is logged for ${days} ${days === 1 ? "day" : "days"} and visible to admins and the owner.`,
			columns: {
				time: "Time",
				actor: "Who",
				action: "Action",
				details: "Details",
			},
			actions: {
				ItemCreated: "Created item",
				ItemUpdated: "Updated item",
				ItemMoved: "Moved item",
				ItemsMoved: "Moved items",
				ItemsCategoryChanged: "Changed category",
				ItemsPriorityChanged: "Changed priority",
				ItemArchived: "Archived item",
				ArchivedItemCreated: "Created item in archive",
				ArchivedItemsDeleted: "Deleted from archive",
				ArchivedItemsRestored: "Restored from archive",
				ItemsArchived: "Archived items",
				BoardCreated: "Created board",
				BoardsCreatedFromTemplate: "Created boards from template",
				BoardUpdated: "Updated board",
				BoardMoved: "Moved board",
				BoardCleared: "Cleared board",
				BoardDeleted: "Deleted board",
				CategoryCreated: "Created category",
				CategoryUpdated: "Updated category",
				CategoryDeleted: "Deleted category",
				MemberAdded: "Added member",
				MemberPermissionChanged: "Changed permission",
				MemberRemoved: "Removed member",
				MemberJoined: "Joined",
				MemberLeft: "Left workspace",
				InviteCreated: "Created invite",
				InviteDeleted: "Deleted invite",
				WorkspaceUpdated: "Updated workspace",
				LogRetentionChanged: "Changed log retention",
			},
		},
		sharedWorkspaceRequired: {
			message: (feature: string) =>
				`"${feature}" is only available on shared workspaces.`,
			upgradeHint: "Share this workspace to use it.",
			openTab: (tabName: string) => `Go to ${tabName}`,
		},
	},
	item: {
		edit: {
			triggerLabel: "Edit",
			dialogTitle: "Edit current item",
			nameLabel: "Name",
			namePlaceholder: "e.g. Write release notes",
			descLabel: "Description",
			descPlaceholder: "A short description for the item (optional)",
			shortcutSave: "Save without closing",
			shortcutSaveAndClose: "Save and close",
			shortcutCancel: "Close dialog",
			cancelBtn: "Cancel",
			saveBtn: "Save",
			pendingChanges: (n: number) => (n === 1 ? "1 change" : `${n} changes`),
			gone: {
				title: "This item is no longer on a board",
				body: "Someone may have archived it.",
				unsaved:
					"Your changes can't be saved. Copy anything you want to keep before you close.",
			},
			conflict: {
				title: "Someone else changed this item",
				body: "Choose which version to keep before you save.",
				useTheirs: "Use theirs",
				keepMine: "Keep mine",
				fields: {
					name: "Name",
					description: "Description",
					priority: "Priority",
					categoryId: "Category",
					assigneeUserId: "Assignee",
				},
			},
		},
		move: {
			triggerLabel: "Move",
			dialogTitle: "Move item to board",
			keepOnBoard: "Keep on this board",
			cancelBtn: "Cancel",
		},
		delete: {
			triggerLabel: "Delete",
			dialogTitle: "Delete item",
			cancelBtn: "Cancel",
			deleteBtn: "Delete item",
		},
		archiveMenu: {
			triggerLabel: "Move to archive",
			dialogTitle: "Archive item",
			body: "Remove this item from the board and store it in the workspace archive. You can review archived items on the Archive page.",
			successToast: "Item archived",
			errorToast: "Failed to archive item",
		},
		priority: {
			heading: "Priority",
			subheading: "Set a priority tag for the selected item.",
		},
		priorities: {
			highest: "Highest",
			high: "High",
			medium: "Medium",
			low: "Low",
			lowest: "Lowest",
			none: "None",
		},
		category: {
			heading: "Category",
			none: "No category",
			signedOutPrompt: "Categories are available to signed-in users.",
			signUpLink: "Sign up",
			signedOutSuffix: "to create your own.",
			emptyState: "No categories yet. Go to",
			settingsLink: "Settings",
			settingsLinkAria: "Open the settings page",
			emptyStateSuffix: "to create your own categories.",
		},
		assignee: {
			heading: "Assignee",
			subheading: "Assign this item to someone in the workspace.",
			unassigned: "Unassigned",
			formerCollaborator: "Former collaborator",
			empty: "No collaborators yet.",
			loading: "Loading collaborators.",
			updated: "Assignee updated",
			updateFailed: "Failed to update assignee.",
		},
		multiselect: {
			itemSelected: (n: number) =>
				n === 1 ? "1 item selected" : `${n} items selected`,
			selectAll: "Select all",
			deselectAll: "Deselect all",
			enterAria: "Select multiple items",
			done: "Done",
			toolbarAria: "Multiselect actions",
			archive: "Archive",
			archiveTitle: "Archive selected items",
			archiveBody: (n: number) =>
				`Remove ${n === 1 ? "1 item" : `${n} items`} from the board and store ${n === 1 ? "it" : "them"} in the workspace archive.`,
			archiveConfirm: (n: number) =>
				n === 1 ? "Archive 1 item" : `Archive ${n} items`,
			archivedCount: (n: number) =>
				n === 1 ? "1 item archived" : `${n} items archived`,
			itemsUpdated: (n: number) =>
				n === 1 ? "1 item updated" : `${n} items updated`,
			moveFailed: (n: number) =>
				n === 1 ? "Failed to move item" : `Failed to move ${n} items`,
			cancel: "Cancel",
		},
		new: {
			dialogTitleSingle: "Create new item",
			dialogTitleMulti: "Create items",
			placementPrefix: "Item will be added at the top of the",
			placementSuffix: "board",
			placementArchive: "Item will be added to the archive",
			destinationLabel: "Add to",
			archiveDestination: "Archive",
			archivedToast: "Item created in archive",
			nameLabel: "Name",
			namePlaceholder: "e.g. Write release notes",
			descLabel: "Description",
			descPlaceholder: "A short description for the item (optional)",
			keepOpenLabel: "Keep open after creating",
			shortcutCreate: "Create item",
			shortcutToggleMulti: "Toggle keep open after creating",
			shortcutCancel: "Close dialog",
			cancelBtn: "Cancel",
			createBtn: "Create",
			createNextBtn: "Create & next",
			generateNameAria: "Generate name suggestions",
			generateDescriptionAria: "Generate a description",
			nameSuggestionsLabel: "Suggested names",
			originalNameLabel: "Your text",
			moreSuggestionsBtn: "More",
			descriptionSuggestionLabel: "Suggested description",
			descriptionGeneratedLabel: "Written by AI",
			useSuggestionBtn: "Use",
			tryAnotherBtn: "Try another",
			discardSuggestionBtn: "Discard",
			undoSuggestionBtn: "Undo",
			descriptionNeedsName: "Choose a name first to generate a description.",
			generateNamesEmpty: "Enter a name hint before generating suggestions.",
			draftSeveralBtn: "Draft several with AI",
			writeOneItemBtn: "Write one item",
			dialogTitleDraft: "Draft items with AI",
			draftPromptLabel: "What should the items be about?",
			draftPromptPlaceholder: "e.g. Launch checklist for the Android app",
			draftBtn: "Draft",
			draftMoreBtn: "Draft more",
			acceptDraftBtn: "Accept",
			acceptAllDraftsBtn: "Accept all",
			discardDraftBtn: "Discard",
			doneBtn: "Done",
			toasts: {
				created: "Item created",
				createFailed: "Failed to create item",
				generateNamesFailed: "Failed to generate name suggestions.",
				generateDescriptionsFailed: "Failed to generate a description.",
				draftFailed: "Failed to draft items.",
				draftsCreated: (count: number) =>
					count === 1 ? "1 item created" : `${count} items created`,
				tryAgain: "Please try again.",
			},
		},
	},
	publicity: {
		badge: {
			label: "Publicity",
			private: "Private",
			shared: "Shared",
		},
		optionDescriptions: {
			private: "Only you can access this workspace.",
			shared: "Collaborators can be invited.",
		},
		description:
			"Private workspaces are only for you. Shared workspaces can include collaborators.",
		shareDialog: {
			title: (name: string) => `Share ${name}?`,
			body: "Other people can be invited to this workspace. You remain the owner.",
			confirm: "Make shared",
			cancel: "Cancel",
		},
		makePrivateDialog: {
			title: (name: string) => `Make ${name} private?`,
			body: "Pending invite links stop working. You can share the workspace again later.",
			confirm: "Make private",
			cancel: "Cancel",
		},
		privateBlockedHint:
			"Remove all collaborators before making this workspace private. You can also delete the workspace.",
		toasts: {
			shared: "Workspace is now shared.",
			private: "Workspace is now private.",
			changeFailed: "Failed to change workspace publicity.",
			tryAgain: "Please try again.",
			hasMembers: "Workspace still has collaborators.",
		},
	},
	itemContainer: {
		boardNotFound: "Board not found",
		emptyHeading: "Nothing here yet",
		emptyBody: "Drag items into this column",
		searchNoMatchesHeading: "No matching items",
		searchNoMatchesBody: "Try a different search term",
		itemSearchPlaceholder: "Search items…",
		clearItemSearch: "Clear search",
		focusBoardAria: "Show only this board",
		exitFocusBoardAria: "Show all boards",
		itemCountBadgeTitle: "Item count",
		addNewItemButtonAria: "Add new item",
		loadingItems: "Loading items…",
		loadFailedHeading: "Couldn't load the items",
		loadFailedBody: "Check your connection and try again",
	},
	notifications: {
		title: "Notifications",
		bellAriaLabel: "Notifications",
		bellAriaLabelUnread: (count: number) => `Notifications, ${count} unread`,
		markAllRead: "Mark all as read",
		empty: "You have no notifications",
		loadError: "Couldn't load notifications",
		hide: "Dismiss",
		close: "Close notifications",
		someone: "Someone",
		aWorkspace: "a workspace",
		justNow: "Just now",
		messages: {
			itemAssigned: (actor: string, item: string) =>
				`${actor} assigned you to “${item}”`,
			permissionChanged: (actor: string, workspace: string) =>
				`${actor} changed your access to ${workspace}`,
			loggingEnabled: (actor: string, workspace: string) =>
				`${actor} turned on the activity log in ${workspace}`,
			loggingDisabled: (actor: string, workspace: string) =>
				`${actor} turned off the activity log in ${workspace}`,
			retentionChanged: (actor: string, workspace: string) =>
				`${actor} changed how long the activity log is kept in ${workspace}`,
			fallback: "You have a new notification",
		},
		details: {
			retentionDays: (days: number) =>
				days === 1 ? "Kept for 1 day" : `Kept for ${days} days`,
			retentionChange: (from: number, to: number) => `${from} → ${to} days`,
			loggingDisabled: "Existing entries will be deleted",
		},
	},
	archive: {
		heading: "Archive",
		itemCount: (count: number) =>
			count === 1 ? "1 archived item" : `${count} archived items`,
		searchPlaceholder: "Search archived items…",
		clearSearch: "Clear search",
		noResults: "No archived items match your search.",
		emptyTitle: "Nothing archived yet",
		emptyBody:
			"Items you archive from a board show up here. Restore them to a board or delete them for good.",
		sortLabel: "Sort",
		sortNewest: "Newest first",
		sortOldest: "Oldest first",
		sortName: "Name (A–Z)",
		sortPriority: "Priority",
		colItem: "Item",
		colDetails: "Details",
		colSourceBoard: "From board",
		colArchivedBy: "Archived by",
		colArchivedAt: "Archived",
		fromBoard: (board: string) => `From ${board}`,
		selectAllAria: "Select all rows on this page",
		selectRowAria: (name: string) => `Select ${name}`,
		selectedCount: (count: number) =>
			count === 1 ? "1 selected" : `${count} selected`,
		clearSelection: "Clear selection",
		pageRange: (from: number, to: number, total: number) =>
			`${from}–${to} of ${total}`,
		previous: "Previous",
		next: "Next",
		tooMany: (max: number) => `Select at most ${max} items at a time.`,
		restoreSelected: "Restore",
		restoreTitle: "Restore items",
		restoreBody: (count: number) =>
			`Choose a board for ${count === 1 ? "the item" : `the ${count} items`}. ${count === 1 ? "It is" : "They are"} added to the top of the board.`,
		restoreChooseBoard: "Restore to board",
		restoreConfirm: (count: number) =>
			count === 1 ? "Restore 1 item" : `Restore ${count} items`,
		restoredToast: (count: number) =>
			count === 1 ? "1 item restored" : `${count} items restored`,
		restoreFailed: "Could not restore the selected items.",
		restoreForbidden: "You do not have permission to restore archived items.",
		restoreNotFound: "One or more items are no longer in this archive.",
		restoreValidationFailed:
			"Could not restore those items. Check the board and try again.",
		restoreConflict: "Someone else updated this board. Please retry.",
		deleteSelected: "Delete",
		deleteConfirmTitle: "Delete permanently?",
		deleteConfirmBody: (count: number) =>
			`${count === 1 ? "1 item" : `${count} items`} will be removed from the archive for good. This cannot be undone.`,
		deleteConfirmAction: "Delete permanently",
		deletedToast: (count: number) =>
			count === 1 ? "1 item deleted" : `${count} items deleted`,
		deleteFailed: "Failed to delete archived items.",
		deleteForbidden: "You don't have permission to delete archived items.",
		deleteNotFound: "One or more selected items are no longer in the archive.",
		deleteValidationFailed: "Could not delete the selected items.",
		cancel: "Cancel",
		onboardingTitle: "Set up your workspace first",
		onboardingBody:
			"Choose a board layout on the kanban view before using the archive.",
		onboardingCta: "Go to kanban",
	},
	boardTable: {
		itemCount: (count: number) => (count === 1 ? "1 item" : `${count} items`),
		loadFailed: (boards: string) => `Couldn't load ${boards}`,
		searchPlaceholder: "Search items…",
		clearSearch: "Clear search",
		noResults: "No items match your search.",
		emptyTitle: "No items yet",
		emptyBody: "Items you add to your boards show up here.",
		boardFilterLabel: "Board",
		allBoards: "All boards",
		sortLabel: "Sort",
		sortBoard: "Board order",
		sortName: "Name (A–Z)",
		sortPriority: "Priority",
		colItem: "Item",
		colBoard: "Board",
		colDetails: "Details",
		colAssignee: "Assignee",
		selectAllAria: "Select all rows on this page",
		selectRowAria: (name: string) => `Select ${name}`,
		selectedCount: (count: number) =>
			count === 1 ? "1 selected" : `${count} selected`,
		clearSelection: "Clear selection",
		pageRange: (from: number, to: number, total: number) =>
			`${from}–${to} of ${total}`,
		previous: "Previous",
		next: "Next",
		newItem: "New item",
		archiveSelected: "Archive",
	},
	boardTemplates: {
		title: "Get started",
		subtitle: "Pick a starting layout—rename columns or add more anytime.",
		columnsLabel: (count: number) =>
			count === 1 ? "1 column" : `${count} columns`,
		threeColumn: {
			title: "Classic",
			blurb: "Three columns—minimal workflow.",
			detail:
				"Queue work, track what's active, then ship. Easiest to rename later.",
			helpAria: "About the Classic template",
			boardNames: ["To do", "In Progress", "Completed"] as const,
		},
		fourColumn: {
			title: "Extended",
			blurb: "Backlog through review before completion.",
			detail:
				"Ideas start in backlog, pass through review—fits heavier pipelines.",
			helpAria: "About the Extended template",
			boardNames: ["Backlog", "In Progress", "Review", "Completed"] as const,
		},
		useTemplate: "Use this template",
		applyingTemplate: "Applying template…",
		adminOnlySubtitle:
			"Ask a workspace owner or admin to choose a starting layout for this workspace.",
		setup: {
			subtitle:
				"Name your workspace, choose a language and pick a starting layout.",
			nameLabel: "Workspace name",
			nameHelper: "You can rename it later in Settings.",
			nameRequired: "Enter a workspace name.",
			languageLabel: "Language",
			aiLabel: "AI suggestions",
			aiOff: "Off",
			aiOffDescription: "No AI features in this workspace.",
			aiOn: "On",
			aiOnDescription:
				"Suggestions for item names, descriptions and categories, and AI item drafts. What you type in those fields is sent to an AI model.",
			aiHelper: "You can change this later in Settings.",
			defaultWorkspaceName: "Standard Workspace",
			nameTaken: "You already have a workspace with this name.",
			saveFailed: "Could not finish setting up the workspace.",
			tryAgain: "Try again.",
		},
	},
	onboarding: {
		title: "Join a workspace",
		badge: "Onboarding",
		joinTitle: "Ready to join this workspace?",
		joinPrompt: "Join this workspace as {{username}} and start collaborating.",
		joinWorkspace: "Join workspace",
		missingLink: "This invite link is missing information. Ask for a new link.",
		joinFailed:
			"Could not join this workspace. The invite may be invalid, expired, or already used.",
	},
	authPages: {
		email: "Email",
		password: "Password",
		newPassword: "New password",
		showPassword: "Show password",
		hidePassword: "Hide password",
		passwordHint: (minLength) => `At least ${minLength} characters.`,
		passwordTooShort: (minLength) => `Use at least ${minLength} characters.`,
		passwordStrengthLabel: "Password strength:",
		passwordStrength: {
			weak: "Weak",
			medium: "Medium",
			strong: "Strong",
			"very-strong": "Very strong",
		},
		unreachable:
			"Could not reach Kunbord. Check your connection and try again.",
		retry: "Try again",
		rateLimited: "Too many attempts. Wait a minute and try again.",
		lockedOut: "Too many wrong passwords. Try again in a few minutes.",
		checkFields: "Check the email address and password.",
		unexpected: "Something went wrong. Try again.",
		signInLink: "Sign in",
		signIn: {
			title: "Sign in",
			description: "Welcome back to Kunbord.",
			submit: "Sign in",
			forgotPassword: "Forgot password?",
			noAccount: "No account yet?",
			signUpLink: "Sign up",
			invalidCredentials: "Wrong email or password.",
			emailNotConfirmed:
				"Confirm your email address first. Open the link we sent you.",
			resendConfirmation: "Send the link again",
			confirmationResent: "Sent. Check your inbox.",
		},
		signUp: {
			title: "Create your account",
			description:
				"Choose a display name, and sign up with your email and a password.",
			ownerTitle: "Create the owner account",
			ownerDescription:
				"This is the first account on this Kunbord. It becomes the owner, who runs the instance.",
			inviteTitle: "Accept your invite",
			inviteDescription:
				"Create an account to join the workspace you were invited to.",
			submit: "Create account",
			haveAccount: "Already have an account?",
			closedTitle: "Sign-up is closed",
			closedBody:
				"This Kunbord does not take new accounts. Ask whoever runs it if you need one.",
			inviteRequiredTitle: "You need an invite",
			inviteRequiredBody:
				"New accounts on this Kunbord join through an invite link. Ask someone with a workspace here to send you one.",
			inviteInvalid:
				"This invite link cannot be used any more. Ask for a new one.",
			emailTaken: "An account already uses that email. Sign in instead.",
			checkEmailTitle: "Check your email",
			checkEmailBody: (email) =>
				`We sent a link to ${email}. Open it to confirm your address, then sign in.`,
			resend: "Send the link again",
			resent: "Sent. Check your inbox.",
		},
		forgotPassword: {
			title: "Forgot your password?",
			description:
				"Enter your email and we'll send you a link to set a new one.",
			submit: "Send link",
			sentTitle: "Check your email",
			sentBody: (email) =>
				`If an account uses ${email}, we sent it a link to set a new password. The link works for 24 hours.`,
			emailDisabled:
				"This Kunbord can't send email, so passwords can't be reset here. Ask whoever runs it for help.",
			backToSignIn: "Back to sign in",
		},
		resetPassword: {
			title: "Set a new password",
			description: "Choose the password you'll sign in with from now on.",
			submit: "Save password",
			doneTitle: "Password saved",
			doneBody:
				"Sign in with your new password. Your other devices are signed out.",
			invalidLinkTitle: "This link doesn't work",
			invalidLinkBody:
				"It may have expired or already been used. Ask for a new one.",
			requestNewLink: "Send a new link",
		},
		confirmEmail: {
			confirming: "Confirming your email…",
			doneTitle: "Email confirmed",
			doneBody: "Thanks. You can now sign in to Kunbord.",
			invalidLinkTitle: "This link doesn't work",
			invalidLinkBody:
				"It may have expired. Sign in, and we'll offer to send a new one.",
			openApp: "Open Kunbord",
		},
		confirmEmailChange: {
			confirming: "Changing your email…",
			doneTitle: "Email changed",
			doneBody: "From now on, sign in with your new email address.",
			invalidLinkTitle: "This link doesn't work",
			invalidLinkBody:
				"It may have expired, or you asked for another change since. Change your email again from your account settings.",
			emailTaken: "Another account started using that email in the meantime.",
			openApp: "Open Kunbord",
		},
	},
};
