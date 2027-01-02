import type { ITranslations } from "./ITranslations";

export const no: ITranslations = {
	common: {
		nav: {
			home: "Hjem",
			board: "Tavle",
			boardPageTitle: "Tavle – Kunbord",
			archivePageTitle: "Arkiv – Kunbord",
			archiveView: "Arkiv",
			viewBoard: "Tavle",
			viewTable: "Tabell",
			viewSwitcherAria: "Tavlevisning",
			boardLayoutSwitcherAria: "Tavleoppsett",
			dockAdd: "Legg til",
			dockSelect: "Velg",
			settings: "Innstillinger",
			signIn: "Logg inn",
			signUp: "Registrer deg",
			signOut: "Logg ut",
			workspace: "Arbeidsområde",
			presenceOnline: "{{count}} pålogget",
			presenceOnlineAria: "{{count}} brukere tilkoblet dette arbeidsområdet",
			connectionReconnecting: "Kobler til igjen…",
			connectionLost: "Ikke tilkoblet",
			connectionReconnect: "Koble til",
		},
		auth: {
			signInTitle: "Logg inn – Kunbord",
			signInDescription:
				"Logg inn på Kunbord for å åpne de krypterte kanban-tavlene og arbeidsområdene dine.",
			signUpTitle: "Registrer deg – Kunbord",
			signUpDescription:
				"Opprett en Kunbord-konto for krypterte kanban-tavler og arbeidsområder.",
			forgotPasswordTitle: "Glemt passord – Kunbord",
			resetPasswordTitle: "Nytt passord – Kunbord",
			confirmEmailTitle: "Bekreft e-post – Kunbord",
			signOutFailed: "Kunne ikke logge ut. Sjekk tilkoblingen og prøv igjen.",
		},
		privacyChoices: {
			banner: {
				regionLabel: "Personvernvalg",
				body: "Kunbord bruker nødvendige informasjonskapsler for innlogging og sikkerhet. Hvis du tillater det, samler vi også bruksstatistikk med Umami, som ikke setter informasjonskapsler. Vi bruker ingen reklamecookies.",
				decline: "Avslå",
				configure: "Tilpass",
			},
			options: {
				essential: {
					label: "Nødvendige",
					description:
						"Innlogging, sikkerhet og at vi husker tema, arbeidsområde, visning, sist brukte innstillingsfane og disse valgene. Alltid på, fordi tjenesten trenger dem.",
				},
				analytics: {
					label: "Bruksstatistikk",
					description:
						"Teller hvilke sider som besøkes, med Umami. Ingen informasjonskapsler, og ingen kobling til kontoen din.",
				},
				performance: {
					label: "Ytelsesmålinger",
					description:
						"Hvor raskt sidene lastes og svarer (Core Web Vitals), så vi finner trege sider.",
				},
				referrer: {
					label: "Henvisende nettsted",
					description: "Adressen til nettstedet som lenket deg hit.",
				},
				deviceDetails: {
					label: "Skjermstørrelse og språk",
					description: "Skjermstørrelsen din og språket i nettleseren.",
				},
				serverNote:
					"Når bruksstatistikk er på, leser statistikkserveren også nettleser, operativsystem og land ut fra hver forespørsel. Slår du av bruksstatistikk, stopper alt dette.",
			},
			dialog: {
				title: "Personverninnstillinger",
				intro:
					"Velg hva Kunbord kan måle i denne nettleseren. Alt som er valgfritt, er av til du slår det på, og du kan endre det når som helst i Innstillinger.",
				storageNote:
					"Valget lagres i denne nettleseren, og vi spør igjen etter 12 måneder.",
				declineAll: "Avslå alle",
				allowAll: "Tillat alle",
				saveChoices: "Lagre valg",
			},
			settings: {
				title: "Personvern",
				description:
					"Statistikkvalg for denne nettleseren. Endringer gjelder med en gang.",
			},
			storage: {
				toggle: "Nødvendig lagring",
				scope:
					"Disse er alltid på, fordi innloggingen og nettstedet trenger dem. Bruksstatistikk legger ikke til noe her: Umami lagrer ingenting i nettleseren din.",
				localStorage: "Lagret i denne nettleseren",
				cookies: "Informasjonskapsler",
				items: {
					selectedWorkspace: {
						purpose: "Arbeidsområdet du sist åpnet.",
						duration: "Til du logger ut",
					},
					appView: {
						purpose: "Om du sist hadde tavlen eller arkivet åpent.",
						duration: "Til du logger ut",
					},
					boardViewMode: {
						purpose: "Om tavler vises som kolonner eller som tabell.",
						duration: "Til du logger ut",
					},
					lastSettingsTab: {
						purpose: "Innstillingsfanen du sist hadde åpen.",
						duration: "Til du logger ut",
					},
					theme: {
						purpose: "Fargetemaet ditt: system, lyst eller mørkt.",
						duration: "Til du endrer det",
					},
					privacyChoices: {
						purpose: "Valgene i denne dialogen.",
						duration: "12 måneder",
					},
					session: {
						purpose:
							"Viser at du er logget inn. Fornyes mens du bruker Kunbord.",
						duration: "14 dager etter siste besøk, eller til du logger ut",
					},
				},
			},
		},
		error: {
			title: "Noe gikk galt",
			retry: "Prøv igjen",
		},
		cancel: "Avbryt",
		save: "Lagre",
		delete: "Slett",
		loading: "Laster…",
		loadingApp: "Laster appen…",
		signingIn: "Logger deg inn…",
		loadingBoards: "Laster tavler…",
		colorNames: {
			Blue: "Blå",
			Brown: "Brun",
			Cobalt: "Koboltblå",
			Crimson: "Karmosin",
			Cyan: "Cyan",
			Forest: "Skoggrønn",
			Gray: "Grå",
			Green: "Grønn",
			Lime: "Lime",
			Magenta: "Magenta",
			Olive: "Oliven",
			Orange: "Oransje",
			Pink: "Rosa",
			Purple: "Lilla",
			Red: "Rød",
			Sea: "Sjøgrønn",
			Teal: "Blågrønn",
			Yellow: "Gul",
		},
		toasts: {
			errorRollbackDescription: "Den siste endringen din ble angret.",
		},
		appUpdate: {
			title: "Kunbord er oppdatert",
			description: (version: string) =>
				`Last inn siden på nytt for å bruke versjon ${version}.`,
			reload: "Last inn på nytt",
		},
	},
	settings: {
		layout: {
			users: "Brukere og tilganger",
			global: "Global",
			workspaceSpecific: "Arbeidsområde",
			allSettings: "Alle innstillinger",
			groupAccount:
				"Profil, konto, KI-bruk, arbeidsområder, preferanser og brukere",
			groupCollaboration: "Samarbeid",
			profile: "Profil",
			account: "Konto",
			workspaces: "Arbeidsområder",
			manageBoards: "Administrer tavler",
			preferences: "Preferanser",
			aiUsage: "KI",
			aiUsageWorkspace: "KI-bruk",
			members: "Medlemmer",
			activityLog: "Aktivitetslogg",
			categories: "Kategorier",
		},
		unsavedChanges: {
			title: "Forlate siden uten å lagre?",
			body: "Noen av endringene på denne siden er ikke lagret. De går tapt hvis du forlater den.",
			discardBtn: "Forkast",
			stayBtn: "Fortsett å redigere",
		},
		language: {
			title: "Språk",
			description: "Velg ditt foretrukne språk for applikasjonen.",
			languageOptions: {
				en: "Engelsk",
				no: "Norsk",
			},
		},
		profile: {
			title: "Profil",
			description:
				"Dette navnet vises til andre når du deler et arbeidsområde. Det er atskilt fra innloggingskontoen din.",
			loading: "Laster profil…",
			loadFailed: "Kunne ikke laste profil.",
			saved: "Profil lagret.",
			saveFailed: "Kunne ikke lagre profil.",
			tryAgain: "Prøv igjen.",
			save: "Lagre profil",
			usernameLabel: "Visningsnavn",
			usernameHelper:
				"Påkrevd og må være unikt. Samarbeidspartnere ser dette i delte arbeidsområder.",
			usernameRequired: "Visningsnavn er påkrevd.",
			usernameTaken: "Visningsnavnet er allerede tatt",
			usernameTakenDescription: "Velg et annet visningsnavn og prøv igjen.",
			colorLabel: "Profilfarge",
			colorHelper: "Vises på profilbildet ditt i delte arbeidsområder.",
			previewLabel: "Vises som",
			previewEmpty: "Skriv inn et visningsnavn for å forhåndsvise visningen.",
			sectionTitle: "Slik ser andre deg",
		},
		account: {
			title: "Konto",
			description:
				"E-posten og passordet du logger inn med. De er atskilt fra visningsnavnet ditt.",
			signOut: "Logg ut",
			manageAccount: "Administrer konto",
			userMenuLabel: "Kontomeny",
			email: {
				title: "E-post",
				current: "Du logger inn med",
				reveal: "Vis hele e-posten",
				hide: "Skjul e-posten",
				unconfirmed: "Ikke bekreftet",
				resendConfirmation: "Send bekreftelseslenken på nytt",
				confirmationResent: "Sendt. Sjekk innboksen din.",
				newEmail: "Ny e-post",
				password: "Passordet ditt",
				submit: "Endre e-post",
				confirmationSent: (email) =>
					`Vi har sendt en lenke til ${email}. E-posten endres når du åpner den.`,
				changed: (email) => `Du logger nå inn med ${email}.`,
				unchanged: "Det er allerede e-posten din.",
				taken: "En annen konto bruker den e-posten.",
				invalid: "Skriv inn en gyldig e-postadresse.",
			},
			password: {
				title: "Passord",
				current: "Nåværende passord",
				new: "Nytt passord",
				submit: "Endre passord",
				changed:
					"Passordet er endret. Andre enheter logges ut i løpet av et minutt.",
			},
			wrongPassword: "Feil passord.",
			deleteAccount: {
				sectionTitle: "Slett konto",
				sectionBody:
					"Sletter kontoen din, alle arbeidsområder du eier (også for dem du deler dem med), og tilgangen din til andres arbeidsområder.",
				button: "Slett konto",
				destructiveLabel: "Destruktiv handling",
				dialogTitle: "Slette kontoen din?",
				dialogDescription:
					"Kontoen din, profilen din og alle arbeidsområder du eier blir permanent slettet, og du blir logget ut. Denne handlingen kan ikke angres.",
				warningTitle:
					"Medlemmer av de delte arbeidsområdene dine mister dem også",
				warningBody: "Arbeidsområder som andre eier, beholdes, uten deg.",
				confirmPrompt: "Skriv",
				confirmWord: "Slett konto",
				confirmSuffix: "for å bekrefte",
				cancelBtn: "Avbryt",
				failedTitle: "Kunne ikke slette kontoen din",
				failedBody:
					"Prøv igjen. Hvis det fortsatt ikke går, kontakt den som drifter denne Kunbord-installasjonen.",
				ownerHasMembers:
					"Du eier denne Kunbord-installasjonen, og andre kontoer bruker den fortsatt, så kontoen din kan ikke slettes ennå.",
			},
		},
		userPreferences: {
			loading: "Laster innstillinger…",
			loadFailed: "Kunne ikke laste innstillinger.",
			saved: "Innstillinger lagret.",
			saveFailed: "Kunne ikke lagre innstillinger.",
			tryAgain: "Prøv igjen.",
			pages: {
				preferences: {
					title: "Preferanser",
					description:
						"Språk, fargetema og bevegelse. Dette gjelder alle arbeidsområder. Personvernvalg gjelder denne nettleseren. Hva tavlene viser, velger du under Administrer tavler.",
				},
			},
			sections: {
				appearance: "Utseende",
				accessibility: "Tilgjengelighet",
			},
			controls: {
				columnLayout: "Kolonneoppsett",
				columnLayoutDescription:
					"Antall tavlekolonner som vises side om side. Auto fyller tilgjengelig bredde responsivt — bruk et fast antall for låst oppsett.",
				cardDensity: "Korttetthet",
				cardDensityDescription:
					"Justerer luftingen i elementkort. Kompakt får plass til flere kort på skjermen; Romslig gir mer luft mellom dem.",
				wrapColumns: "Bryt kolonner",
				wrapColumnsDescription:
					"Når på, brytes kolonner til nye rader når de ikke får plass. Når av, blir alle kolonner på én rad med horisontal scrolling.",
				itemCount: "Antall elementer",
				itemCountDescription: "Viser antall elementer øverst på hver tavle.",
				boardDescriptions: "Tavlebeskrivelser",
				boardDescriptionsDescription:
					"Viser tavlens beskrivelse under kolonnetittelen i kolonneoverskriften.",
				stripedBoards: "Stripete tavler",
				stripedBoardsDescription:
					"Gir annethvert kort på en tavle litt sterkere bakgrunn, så det er lettere å skille kortene fra hverandre.",
				theme: "Tema",
				themeDescription:
					"Setter fargetema. System følger operativsystemet ditt og bytter automatisk mellom lyst og mørkt.",
				animations: "Animasjoner",
				animationsDescription:
					"Aktiverer bevegelseseffekter som dra-og-slipp-animasjoner og UI-overganger. Slå av for redusert bevegelse eller en raskere følelse.",
				boardTableSwitch: "Vis bryter for tavle og tabell",
				boardTableSwitchDescription:
					"Legger til en bryter over tavlene, så du kan se dem som en tabell i stedet. Forhåndsvisningen viser den ikke.",
			},
			options: {
				auto: "Auto",
				compact: "Kompakt",
				default: "Standard",
				comfortable: "Romslig",
				system: "System",
				light: "Lys",
				dark: "Mørk",
			},
			emailNotifications: {
				title: "E-postvarsler",
				description:
					"Hvor ofte du får e-post om nye varsler i hvert delte arbeidsområde. Bare du ser dette valget.",
				loading: "Laster e-postvarsler…",
				loadFailed: "Kunne ikke laste e-postvarsler.",
				empty:
					"Du er ikke med i noen delte arbeidsområder. Private arbeidsområder har ingen varsler å sende på e-post.",
				sentTo: "E-post sendes til",
				selectAriaLabel: (workspaceName: string) =>
					`E-postvarsler for ${workspaceName}`,
				intervals: {
					off: "Av",
					hourly: "Hver time",
					sixHours: "Hver 6. time",
					daily: "Daglig",
					threeDays: "Hver 3. dag",
					weekly: "Ukentlig",
					monthly: "Hver 30. dag",
				},
			},
		},
		board: {
			pageTitle: "Tavler",
			pageDesc: "Administrer tavler for valgt arbeidsområde.",
			loading: "Laster innstillinger…",
			loadFailed: "Kunne ikke laste tavleinnstillinger. Prøv igjen.",
			adminOnlyHint:
				"Kun eiere og administratorer av arbeidsområdet kan administrere tavler i et delt arbeidsområde.",
			createDialog: {
				title: "Ny tavle",
				triggerLabel: "Ny tavle",
				createTooltip: "Opprett ny tavle",
				nameLabel: "Navn",
				namePlaceholder: "f.eks. Pågår",
				descLabel: "Beskrivelse",
				descPlaceholder: "En kort beskrivelse av tavlens formål (valgfritt)",
				colorLabel: "Tavlefarge",
				colorRequired: "*",
				colorHint:
					"Aksentfargen som vises i tavleoverskriften og brukes som visuelt merke i arbeidsområdet ditt. Obligatorisk.",
				noColors: "Ingen farger tilgjengelig.",
				shortcutCreate: "Opprett",
				shortcutCancel: "Avbryt",
				cancelBtn: "Avbryt",
				createBtn: "Opprett",
			},
			editDialog: {
				title: (name: string) => `Rediger ${name}`,
				triggerLabel: "Rediger",
				nameLabel: "Navn",
				namePlaceholder: "f.eks. Pågår",
				descLabel: "Beskrivelse",
				descPlaceholder: "En kort beskrivelse av tavlens formål (valgfritt)",
				colorLabel: "Tavlefarge",
				noColors: "Ingen farger tilgjengelig.",
				shortcutSave: "Lagre endringer",
				shortcutCancel: "Avbryt",
				cancelBtn: "Avbryt",
				saveBtn: "Lagre endringer",
			},
			clearDialog: {
				actionLabel: "Flytt til arkiv",
				title: (name: string) => `Arkiver alle elementer fra ${name}?`,
				body: "Alle elementer på denne tavlen vil bli flyttet til arbeidsområdets arkiv. Selve tavlen beholdes.",
				countWillBeArchived: (n: number) =>
					`${n} ${n === 1 ? "element" : "elementer"} vil bli flyttet til arkivet`,
				restoreHint:
					"Du kan gjenopprette arkiverte elementer til en tavle, eller slette dem permanent, på Arkiv-siden.",
				confirmPrompt: "Skriv",
				confirmWord: "Arkiver elementer",
				confirmSuffix: "for å bekrefte",
				confirmHint: "Dette hindrer at en tavle blir tømt ved et uhell.",
				shortcutConfirm: "for å bekrefte",
				shortcutCancel: "Avbryt",
				clearBtn: "Arkiver elementer",
				cancelBtn: "Avbryt",
				alreadyEmpty: "Tavlen er allerede tom",
				triggerLabel: "Arkiver",
				clearBoardAriaLabel: "Skriv Arkiver elementer for å bekrefte",
			},
			deleteDialog: {
				destructiveLabel: "Destruktiv handling",
				title: (name: string) => `Slett ${name}?`,
				body: "Denne tavlen vil bli permanent slettet sammen med alle innstillinger og konfigurasjoner. Denne handlingen kan ikke angres.",
				bulletRemoved: "Tavlen vil bli permanent fjernet.",
				requireEmpty: "Kun tomme tavler kan slettes. Arkiver elementene først.",
				deleteBtn: "Slett tavle",
				cancelBtn: "Avbryt",
				requireEmptyTooltip: "Arkiver alle elementer før du sletter tavlen",
				triggerLabel: "Slett",
			},
			layout: {
				heading: "Oppsett",
				subheading: "Dra tavlene i den rekkefølgen du vil vise dem.",
				reorderBoard: (name: string) => `Endre plasseringen til ${name}`,
				dragInstructions:
					"Trykk på mellomrom for å løfte tavlen. Flytt den med piltastene, trykk på mellomrom igjen for å slippe den, eller Escape for å avbryte.",
				phoneNote:
					"Slik ser tavlene ut på en datamaskin. Telefoner viser alltid én tavle per rad.",
				ownerOnlyHint:
					"Bare eieren av arbeidsområdet kan endre disse innstillingene.",
				viewHeading: "Din visning",
				viewSubheading:
					"Bare du ser disse valgene, og bare i dette arbeidsområdet.",
				example: {
					name: "Eksempel",
					otherName: "Enda et eksempel",
					description: "Med beskrivelse",
				},
			},
			actions: {
				heading: "Tavlehandlinger",
				searchPlaceholder: "Søk på navn, beskrivelse eller farge",
				clearSearch: "Tøm søk",
				noMatches: "Ingen tavler matcher søket.",
			},
			toasts: {
				updated: "Tavle oppdatert.",
				updatedDesc: "Endringer lagret.",
				cleared: "Elementene ble arkivert.",
				clearedDesc: (n: number) =>
					`Flyttet ${n} ${n === 1 ? "element" : "elementer"} til arkivet.`,
				deleted: "Tavlen ble slettet.",
				deletedDesc: (name: string) => `Fjernet «${name}».`,
				moved: "Tavle flyttet.",
				movedDesc: "Rekkefølge oppdatert.",
				createFailed: "Kunne ikke opprette tavle",
				updateFailed: "Kunne ikke oppdatere tavle",
				clearFailed: "Kunne ikke arkivere elementer",
				deleteFailed: "Kunne ikke slette tavle",
				moveFailed: "Kunne ikke flytte tavle",
				tryAgain: "Prøv igjen.",
			},
		},
		workspace: {
			pageTitle: "Arbeidsområder",
			pageDesc:
				"Arbeidsområder grupperer tavlene dine. Opprett, gi nytt navn til eller slett dem her — endringer påvirker hele kontoen din. Tavleinnstillingene nedenfor gjelder valgt arbeidsområde.",
			loading: "Laster innstillinger…",
			manager: {
				heading: "Arbeidsområder",
				newWorkspace: "Nytt arbeidsområde",
				newWorkspaceTitle: "Nytt arbeidsområde",
				editCardLabel: (name: string) => `Rediger ${name}`,
				backToGrid: "Alle arbeidsområder",
				deleteWorkspaceTitle: "Slett {{name}}?",
				nameLabel: "Navn",
				namePlaceholder: "f.eks. Personlig, Jobb, Sideprosjekt",
				createTooltip: "Opprett et nytt arbeidsområde",
				createNotAllowed:
					"Du kan ikke opprette arbeidsområder. Be eieren eller en administrator av denne Kunbord-en om tilgang.",
				ownedByOthersHint:
					"Du kan åpne arbeidsområdene du eier. Bare eieren kan endre de andre.",
				onlyWorkspaceHint:
					"Dette er det eneste arbeidsområdet du eier, så du kan ikke slette det.",
				deleteHint:
					"Sletter arbeidsområdet med alle tavlene og elementene. Dette kan ikke angres.",
				shortcutCreate: "Opprett",
				shortcutDelete: "for å bekrefte",
				shortcutCancel: "Avbryt",
				createBtn: "Opprett",
				saveNameBtn: "Lagre navn",
				saveAppearanceBtn: "Lagre ikon og farge",
				cancelBtn: "Avbryt",
				destructiveLabel: "Destruktiv handling",
				deleteDescription:
					"Dette arbeidsområdet og alle tavler og elementer i det vil bli permanent slettet. Denne handlingen kan ikke angres.",
				deleteWarningTitle:
					"Alle tavler og elementene deres i dette arbeidsområdet vil bli permanent slettet",
				deleteWarningBody:
					"Ingen papirkurv, ingen angring, ingen historikk. Borte er borte.",
				confirmPrompt: "Skriv",
				confirmWord: "Slett arbeidsområde",
				confirmSuffix: "for å bekrefte",
				confirmHint:
					"Dette bekrefter at du forstår at handlingen ikke kan angres.",
				deleteBtn: "Slett arbeidsområde",
				appearance: {
					iconLabel: "Ikon",
					noIcon: "Første bokstav i navnet",
					iconNames: {
						astroid: "Stjerne",
						bird: "Fugl",
						bug: "Insekt",
						clover: "Firkløver",
						club: "Kløver",
						coffee: "Kaffe",
						duck: "And",
						feather: "Fjær",
						flower: "Blomst",
						leaf: "Blad",
						mountain: "Fjell",
						rose: "Rose",
						spade: "Spar",
						sprout: "Spire",
						stone: "Stein",
						volcano: "Vulkan",
					},
					colorLabel: "Farge",
					defaultColor: (color: string) => `Standard (${color})`,
					defaultColorShort: "Standard",
				},
				activeBadge: "Aktiv",
				counts: {
					boards: (count: number) => (count === 1 ? "tavle" : "tavler"),
					items: (count: number | null) =>
						count === 1 ? "element" : "elementer",
				},
				toasts: {
					created: "Arbeidsområde opprettet.",
					renamed: "Navnet er lagret.",
					appearanceSaved: "Ikon og farge er lagret.",
					deleted: "Arbeidsområde slettet.",
					deletedDesc: (name: string) => `${name} og alle tavlene ble fjernet.`,
					createFailed: "Kunne ikke opprette arbeidsområde.",
					renameFailed: "Kunne ikke lagre navnet.",
					appearanceFailed: "Kunne ikke lagre ikon og farge.",
					deleteFailed: "Kunne ikke slette arbeidsområde.",
					tryAgain: "Prøv igjen.",
				},
			},
		},
		members: {
			title: "Medlemmer",
			description:
				"Hvem som kan åpne dette arbeidsområdet, hva hver person kan gjøre, og lenker for å invitere flere.",
		},
		workspaceAccess: {
			loading: "Laster tilgang…",
			collaborators: "Samarbeidspartnere",
			empty: "Ingen samarbeidspartnere ennå.",
			removeAriaLabel: "Fjern samarbeidspartner",
			permissionSelectAriaLabel: (name: string) => `Tilgang for ${name}`,
			you: "Deg",
			cancel: "Avbryt",
			leave: {
				title: "Forlat arbeidsområdet",
				description:
					"Slutt å samarbeide i dette arbeidsområdet. Du mister tilgang til tavlene og oppgavene.",
				button: "Forlat arbeidsområdet",
				confirmTitle: (workspaceName) => `Forlate ${workspaceName}?`,
				confirmBody:
					"Du mister tilgangen med en gang. For å komme tilbake må noen invitere deg på nytt.",
				confirmAction: "Forlat",
			},
			removeConfirm: {
				title: (name) => `Fjerne ${name}?`,
				body: "De mister tilgangen til arbeidsområdet med en gang. Du kan invitere dem igjen senere.",
				action: "Fjern",
			},
			table: {
				name: "Navn",
				permission: "Tilgang",
				actions: "Handlinger",
			},
			permissions: {
				read: "Lese",
				edit: "Redigere",
				delete: "Arkivere",
				admin: "Admin",
				owner: "Eier",
			},
			permissionDescriptions: {
				read: "Se tavler og elementer.",
				edit: "Se, opprette og oppdatere elementer.",
				delete: "Redigere elementer, og arkivere dem.",
				admin:
					"Slette arkiverte elementer permanent, og administrere tavler, kategorier og invitasjoner.",
				owner: "Admin-tilgang, pluss medlemmer og arbeidsområdeinnstillinger.",
			},
			legendTitle: "Hva hver tilgang tillater",
			loadFailed: "Kunne ikke laste arbeidsområdetilgang.",
			memberHint:
				"Du kan se hvem som har tilgang. Kun eieren av arbeidsområdet kan legge til eller fjerne samarbeidspartnere.",
			adminHint:
				"Du kan endre lese-, redigerings- og arkiveringstilgang. Kun eieren av arbeidsområdet kan gi eller endre admin, eller legge til og fjerne samarbeidspartnere.",
			toasts: {
				removed: "Samarbeidspartner fjernet.",
				left: "Du forlot arbeidsområdet.",
				updated: "Tilgang oppdatert.",
				failed: "Noe gikk galt.",
				ownerOnly: "Kun eieren av arbeidsområdet kan administrere tilgang.",
				adminOwnerOnly:
					"Kun eieren av arbeidsområdet kan gi eller endre admin-tilgang.",
				concurrentUpdate:
					"Tilgangen ble nettopp endret av noen andre. Prøv igjen.",
				tryAgain: "Prøv igjen.",
				alreadyHasAccess: "Brukeren har allerede tilgang.",
				notShared:
					"Samarbeidspartnere kan bare legges til på et delt arbeidsområde.",
				invalidUserId: "Oppgi en gyldig bruker-ID.",
			},
		},
		users: {
			title: "Brukere og tilganger",
			description:
				"Alle som har en konto på denne Kunbord-en. Tilgang til et arbeidsområde styres på medlemssiden til arbeidsområdet.",
			loading: "Laster brukere…",
			loadFailed: "Kunne ikke laste brukere.",
			tryAgain: "Prøv igjen",
			rolesTitle: "Hva hver rolle betyr",
			listTitle: "Alle brukere",
			permissionsExplainer:
				"«KI» lar en bruker få KI-forslag i alle arbeidsområder der de er slått på. «Opprette arbeidsområder» lar dem lage nye; alle beholder dem de har. Endringer lagres med en gang. Nye brukere starter uten KI.",
			permissionsAiOff:
				"KI er slått av for alle, så KI-bryterne har ingen virkning før den slås på igjen på KI-siden.",
			permissionsLoadFailed: "Kunne ikke laste hva hver bruker kan gjøre.",
			table: {
				name: "Navn",
				role: "Rolle",
				ai: "KI",
				createWorkspaces: "Opprette arbeidsområder",
			},
			aiAriaLabel: (name: string) => `KI for ${name}`,
			createWorkspacesAriaLabel: (name: string) =>
				`Opprette arbeidsområder for ${name}`,
			roleSelectAriaLabel: (name: string) => `Rolle for ${name}`,
			roleUpdated: "Rolle oppdatert.",
			permissionUpdated: "Tilgang oppdatert.",
			saveFailed: "Kunne ikke lagre endringen.",
			saveFailedDescription: "Listen viser nå det som er lagret. Prøv igjen.",
			roles: {
				Owner: "Eier",
				Admin: "Administrator",
				Member: "Bruker",
			},
			roleDescriptions: {
				Owner:
					"Satte opp denne Kunbord-en. Kan det en administrator kan, også for administratorer, og velger administratorene. Det finnes bare én.",
				Admin:
					"Bestemmer hvilke brukere som kan bruke KI og opprette arbeidsområder, og kan slå av KI for alle. Kan ikke åpne andres arbeidsområder.",
				Member:
					"Kan bli med i arbeidsområder de inviteres til. Eieren og administratorene bestemmer om de kan bruke KI og opprette arbeidsområder.",
			},
		},
		aiUsage: {
			title: "KI",
			description:
				"Alle KI-forslag i arbeidsområder du eier bruker dine månedlige KI-tokens, uansett hvem som ber om forslaget. Siden for KI-bruk i hvert arbeidsområde viser hvem som har brukt dem der.",
			loading: "Laster KI-bruk…",
			loadFailed: "Kunne ikke laste KI-bruk.",
			tryAgain: "Prøv igjen",
			instanceTitle: "KI for denne Kunbord-en",
			instanceToggle: "Tillat KI",
			instanceToggleDescription:
				"Når dette er av, kan ingen bruke KI. Når det er på, kan brukere som har tilgang bruke KI i arbeidsområder der den er slått på. De innstillingene beholdes uansett.",
			instanceSaveFailed: "Kunne ikke slå KI av eller på.",
			instanceOff:
				"KI er slått av for alle på denne Kunbord-en. Eieren eller en administrator kan slå den på.",
			notPermitted:
				"Du kan ikke bruke KI-forslag. Be eieren eller en administrator av denne Kunbord-en om tilgang. Du bestemmer fortsatt om andre kan bruke dem i arbeidsområdene dine.",
			workspacesInstanceOff:
				"KI er slått av for alle på denne Kunbord-en. Valgene dine beholdes til den slås på igjen.",
			tokensTitle: "KI-tokens denne måneden",
			meterLabel: "Tokens brukt",
			meterInfo:
				"Tokens måler hvor mye tekst KI-en leser og skriver. Et forslag til navn eller beskrivelse bruker noen hundre. Ubrukte tokens overføres ikke til neste måned.",
			meterInfoAriaLabel: "Om KI-tokens",
			remaining: (remaining: string, limit: string) =>
				`${remaining} av ${limit} tokens igjen`,
			used: (used: string) => `${used} brukt`,
			usedThisMonth: (used: string) => `${used} tokens brukt denne måneden`,
			noMonthlyLimit: "Ingen månedlig grense",
			resetsOn: (date: string) => `Nullstilles ${date}`,
			low: "Du har brukt det meste av denne månedens tokens.",
			exhausted: (date: string) =>
				`Denne månedens tokens er brukt opp. KI-forslag i arbeidsområdene dine er satt på pause til ${date}.`,
			deletedWorkspaces: "Slettede arbeidsområder",
			deletedWorkspacesNote:
				"Tokens de brukte før du slettet dem, teller fortsatt denne måneden.",
			otherWorkspaces: "Andre arbeidsområder",
			otherWorkspacesNote:
				"De mangler i denne listen. Last siden på nytt for å se dem.",
			workspaceTitle: "KI-bruk",
			workspaceDescription:
				"KI-forslag i dette arbeidsområdet bruker eierens månedlige KI-tokens, som deles av alle arbeidsområdene til eieren.",
			workspaceTokensTitle: "KI-tokens i dette arbeidsområdet",
			workspaceMeterLabel: "Brukt her",
			workspaceMeterInfo:
				"Dette arbeidsområdets andel av eierens månedlige tokens. Tokens måler hvor mye tekst KI-en leser og skriver; et forslag til navn eller beskrivelse bruker noen hundre.",
			workspaceUsed: (used: string, limit: string) =>
				`${used} av de ${limit} månedlige tokensene`,
			membersTitle: "Hvem som har brukt KI her",
			membersNote:
				"Bare denne måneden. Personer som har forlatt arbeidsområdet, og personer som har slettet kontoen sin, er hver for seg slått sammen til én rad.",
			visibilityNote:
				"Eieren og administratorene av dette arbeidsområdet kan se hvor mange tokens hver person har brukt her denne måneden, og kan sette en månedlig grense for hvert medlem. Alle andre ser sin egen bruk og grense, og én samlet sum for resten.",
			membersEmpty: "Ingen har brukt KI i dette arbeidsområdet denne måneden.",
			you: "Deg",
			otherCollaborators: "Andre samarbeidspartnere",
			formerCollaborators: "Tidligere samarbeidspartnere",
			deletedAccounts: "Slettede kontoer",
			memberUsage: (tokens: string) => `${tokens} tokens`,
			limitUsage: (used: string, limit: string) =>
				`${used} av den månedlige grensen på ${limit} tokens brukt`,
			limitSelectAriaLabel: (name: string) => `KI-grense for ${name}`,
			limitUnlimited: "Ubegrenset",
			limitOption: (tokens: string) => `${tokens} tokens i måneden`,
			limitShort: (tokens: string) => `${tokens} tokens`,
			limitUpdated: "KI-grense oppdatert.",
			limitSaveFailed: "Kunne ikke lagre KI-grensen.",
			pausedMember: (date: string) =>
				`Du har brukt KI-tokensene dine i dette arbeidsområdet. De nullstilles ${date}.`,
			pausedPool: (date: string) =>
				`Eierens KI-tokens er brukt opp. KI-forslag er tilbake ${date}.`,
			outOfTokensTitle: "Tom for KI-tokens",
			outOfTokensViewUsage: "Se KI-bruk",
			outOfTokensClose: "Lukk",
			sharedTitle: "Arbeidsområder delt med deg",
			sharedExplainer:
				"KI-forslag i andres arbeidsområder bruker eierens tokens, ikke dine. Eieren og administratorene av arbeidsområdet kan se hvor mange du har brukt der denne måneden, og kan begrense det.",
			sharedUsage: (owner: string, tokens: string) =>
				`${tokens} av tokenene til ${owner}`,
			unknownOwner: "en arbeidsområdeeier",
			workspacesTitle: "KI i arbeidsområdene dine",
			workspacesExplainer:
				"Velg hvilke av arbeidsområdene dine som viser KI-forslag til elementnavn, beskrivelser og kategorier og KI-utkast til elementer, og hva utkastene kan se. Det folk skriver i disse feltene, sendes til en KI-modell. Antall tokens gjelder denne måneden.",
			workspacesEmpty:
				"Du eier ingen arbeidsområder ennå. I et delt arbeidsområde er det eieren som bestemmer om KI-forslag er på.",
			workspacesListLoadFailed: "Kunne ikke laste arbeidsområdene dine.",
			workspacesLoadFailed:
				"Kunne ikke laste innstillingen for dette arbeidsområdet.",
			toggleAriaLabel: (workspace: string) => `KI-forslag i ${workspace}`,
			collaborators: (count: number) =>
				count === 0
					? "Ingen samarbeidspartnere ennå"
					: `${count} ${count === 1 ? "samarbeidspartner" : "samarbeidspartnere"}`,
			contextSummary: (seen: string) => `KI-utkast ser ${seen}`,
			contextSummaryNone:
				"KI-utkast ser bare navnene på arbeidsområdet og tavlen de er for",
			contextBoards: "Tavlenavn",
			contextBoardsDescription:
				"Utkast ser navnene på arbeidsområdets andre tavler, slik at elementene passer tavlen de er for.",
			contextCategories: "Kategorinavn",
			contextCategoriesDescription:
				"Utkast ser kategorinavnene dine og kan legge hvert element i en av dem.",
			contextRecentItems: "Nylige elementnavn",
			contextRecentItemsDescription:
				"Utkast ser navnene på de 10 nyeste elementene på tavlen, for å følge navngivingen din og unngå gjentakelser. Disse navnene sendes til KI-modellen.",
			contextToggleAriaLabel: (setting: string, workspace: string) =>
				`${setting} i KI-utkast for ${workspace}`,
			errors: {
				viewUsage: "Se bruk",
				quotaExceededTitle: "Du har brukt opp denne månedens KI-tokens",
				quotaExceeded: (date: string) => `De nullstilles ${date}.`,
				quotaExceededSharedTitle: "Eierens KI-tokens er brukt opp",
				quotaExceededShared: (date: string) =>
					`KI-forslag i dette arbeidsområdet er tilbake ${date}.`,
				memberCapTitle: "Du har nådd KI-grensen din",
				memberCap: (date: string) =>
					`Du har nådd KI-grensen en eier eller administrator har satt for deg i dette arbeidsområdet. Den nullstilles ${date}.`,
				rateLimitedTitle: "For mange KI-forespørsler",
				rateLimited: "Vent et minutt og prøv igjen.",
				disabledTitle: "KI-forslag er slått av",
				disabled: "Eieren av arbeidsområdet har slått av KI-forslag her.",
				instanceDisabled: "KI er slått av for alle på denne Kunbord-en.",
				notPermittedTitle: "Du kan ikke bruke KI-forslag",
				notPermitted:
					"Be eieren eller en administrator av denne Kunbord-en om tilgang.",
			},
		},
		workspaceInvites: {
			title: "Invitasjonslenker",
			description:
				"Opprett engangsinvitasjonslenker for valgt arbeidsområde. Hele lenken vises bare én gang når du oppretter den. Administratorer og eieren kan administrere invitasjoner.",
			loading: "Laster invitasjoner…",
			loadFailed: "Kunne ikke laste invitasjonslenker.",
			memberHint:
				"Kun eieren av arbeidsområdet og administratorer kan opprette og tilbakekalle invitasjonslenker.",
			createNew: "Opprett ny invitasjon",
			createFirst: "Opprett lenke",
			emptyTitle: "Opprett din første invitasjonslenke",
			emptyDescription:
				"Invitasjonslenker er en sikker måte å invitere nye medlemmer til arbeidsområdet. Hver lenke kan brukes én gang og utløper etter en gitt tid.",
			owner: "Eier",
			permission: "Tilgang",
			expiration: "Utløp",
			redeemed: "Innløst",
			actions: "Handlinger",
			redeemedYes: "Ja",
			redeemedNo: "Nei",
			deleteAriaLabel: "Tilbakekall invitasjon",
			expiresInMinutes: (count: number) => `om ${count}m`,
			expiresInHours: (count: number) => `om ${count}t`,
			expiredAgoMinutes: (count: number) => `${count}m siden`,
			expiredAgoHours: (count: number) => `${count}t siden`,
			invalidExpiration: "Ugyldig utløpstid",
			createdDialog: {
				title: "Invitasjonslenke opprettet",
				warning:
					"Kopier denne lenken nå. Tokenet lagres hashet og kan ikke vises igjen.",
				urlLabel: "Invitasjons-URL",
				copyAriaLabel: "Kopier invitasjonslenke",
				close: "Ferdig",
			},
			toasts: {
				failed: "Noe gikk galt.",
				tryAgain: "Prøv igjen.",
				cannotManage: "Du kan ikke administrere invitasjonslenker.",
				notShared:
					"Invitasjonslenker kan bare opprettes på et delt arbeidsområde.",
				inviteDeleted: "Invitasjonslenke tilbakekalt.",
				linkCopied: "Invitasjonslenke kopiert.",
			},
		},
		categories: {
			pageTitle: "Kategorier",
			pageDesc:
				"Administrer kategorier for valgt arbeidsområde. Kategorier merker elementer for filtrering og organisering.",
			loading: "Laster innstillinger…",
			manager: {
				loading: "Laster kategorier…",
				loadFailed: "Kunne ikke laste kategorier.",
				heading: "Kategorier",
				description:
					"Merk elementer med kategorier for filtrering og organisering.",
				categoriesReadOnlyHint:
					"Kun eiere og administratorer av arbeidsområdet kan administrere kategorier i et delt arbeidsområde.",
				newCategory: "Ny kategori",
				newCategoryTitle: "Ny kategori",
				editCategoryTitle: "Rediger kategori",
				deleteCategoryTitle: "Slett {{name}}?",
				deleteCategoryDescription:
					"Denne kategorien blir permanent fjernet. Elementer som var tildelt kategorien blir ukategorisert.",
				nameLabel: "Navn",
				namePlaceholder: "f.eks. Bug, Feature, Forbedring…",
				tagColor: "Merkefarge",
				noColor: "Ingen",
				editAriaLabel: "Rediger kategori",
				deleteAriaLabel: "Slett kategori",
				cantDeleteAriaLabel: "Kan ikke slette — kategorien har elementer",
				cantDeleteTooltip:
					"Fjern alle elementer som bruker denne kategorien før sletting.",
				deleteWarningTitle: "Kategorien blir permanent fjernet.",
				deleteWarningBody: "Denne handlingen kan ikke angres.",
				emptyStatePrefix: "Ingen kategorier ennå.",
				emptyStateHighlight: "Opprett din første",
				emptyStateSuffix: "for å begynne å merke elementer.",
				itemCount: (count: number) =>
					count === 1 ? "1 element" : `${count} elementer`,
				searchPlaceholder: "Søk i kategorier",
				noSearchResults: "Ingen kategorier samsvarer med søket.",
				shortcutCreate: "Opprett",
				shortcutSave: "Lagre endringer",
				shortcutCancel: "Avbryt",
				createBtn: "Opprett",
				saveBtn: "Lagre",
				deleteBtn: "Slett",
				cancelBtn: "Avbryt",
				generateBtn: "Generer",
				generateDialogTitle: "Generer kategorier",
				generateModePreset: "Forhåndsvalg",
				generateModeCustom: "Egendefinert",
				generatePresetLabel: "Velg et forhåndsvalg",
				generateCustomLabel: "Beskriv kategoriene",
				generateCustomPlaceholder:
					"f.eks. kategorier for et oppussingsprosjekt…",
				generateSubmitBtn: "Generer",
				generatePresetOptions: {
					software: "Programvareprosjekt",
					marketing: "Markedsføringskampanje",
					personal: "Personlig produktivitet",
				},
				suggestionsHeading: "Foreslåtte kategorier",
				acceptBtn: "Godta",
				declineBtn: "Avvis",
				acceptAriaLabel: "Godta foreslått kategori",
				declineAriaLabel: "Avvis foreslått kategori",
				toasts: {
					created: "Kategori opprettet.",
					updated: "Kategori oppdatert.",
					deleted: "Kategori slettet.",
					createFailed: "Kunne ikke opprette kategori.",
					updateFailed: "Kunne ikke oppdatere kategori.",
					deleteFailed: "Kunne ikke slette kategori.",
					generateFailed: "Kunne ikke generere kategorier.",
					noNewSuggestions:
						"Ingen nye kategorier: du har allerede de som ble foreslått. Prøv en annen beskrivelse.",
					acceptFailed: "Kunne ikke godta kategori.",
					alreadyExists:
						"En kategori med dette navnet finnes allerede. Avvis den eller velg en annen.",
					tryAgain: "Prøv igjen.",
				},
			},
		},
		activityLog: {
			title: "Aktivitetslogg",
			description:
				"En oversikt over endringer i dette delte arbeidsområdet. Bare administratorer og eieren kan se den, og bare eieren kan slå den av eller på.",
			loading: "Laster aktivitet…",
			loadFailed: "Kunne ikke laste aktivitetsloggen.",
			adminOnly: "Bare administratorer og eieren kan se aktivitetsloggen.",
			retentionLabel: "Behold oppføringer i",
			retention: (days: number) =>
				days === 0 ? "Av" : `${days} ${days === 1 ? "dag" : "dager"}`,
			saved: "Innstillingen for aktivitetsloggen er lagret.",
			saveFailed: "Kunne ikke lagre innstillingen for aktivitetsloggen.",
			confirmTitle: "Slette loggoppføringer?",
			confirmOff: "Alle loggoppføringer slettes permanent innen 24 timer.",
			confirmShorter: (days: number) =>
				`Oppføringer eldre enn ${days} dager slettes permanent innen 24 timer.`,
			confirm: "Lagre",
			cancel: "Avbryt",
			loggingOff: "Loggføring er av.",
			empty: (days: number) => `Ingen aktivitet de siste ${days} dagene.`,
			loadMore: "Last flere",
			formerMember: "Tidligere medlem",
			loggedNotice: (days: number) =>
				`Aktivitet i dette arbeidsområdet logges i ${days} ${days === 1 ? "dag" : "dager"} og er synlig for administratorer og eieren.`,
			columns: {
				time: "Tid",
				actor: "Hvem",
				action: "Handling",
				details: "Detaljer",
			},
			actions: {
				ItemCreated: "Opprettet element",
				ItemUpdated: "Oppdaterte element",
				ItemMoved: "Flyttet element",
				ItemsMoved: "Flyttet elementer",
				ItemsCategoryChanged: "Endret kategori",
				ItemsPriorityChanged: "Endret prioritet",
				ItemArchived: "Arkiverte element",
				ArchivedItemCreated: "Opprettet element i arkivet",
				ArchivedItemsDeleted: "Slettet fra arkivet",
				ArchivedItemsRestored: "Gjenopprettet fra arkivet",
				ItemsArchived: "Arkiverte elementer",
				BoardCreated: "Opprettet tavle",
				BoardsCreatedFromTemplate: "Opprettet tavler fra mal",
				BoardUpdated: "Oppdaterte tavle",
				BoardMoved: "Flyttet tavle",
				BoardCleared: "Tømte tavle",
				BoardDeleted: "Slettet tavle",
				CategoryCreated: "Opprettet kategori",
				CategoryUpdated: "Oppdaterte kategori",
				CategoryDeleted: "Slettet kategori",
				MemberAdded: "La til medlem",
				MemberPermissionChanged: "Endret tilgang",
				MemberRemoved: "Fjernet medlem",
				MemberJoined: "Ble med",
				MemberLeft: "Forlot arbeidsområdet",
				InviteCreated: "Opprettet invitasjon",
				InviteDeleted: "Slettet invitasjon",
				WorkspaceUpdated: "Oppdaterte arbeidsområdet",
				LogRetentionChanged: "Endret loggperiode",
			},
		},
		sharedWorkspaceRequired: {
			message: (feature: string) =>
				`${feature} er bare tilgjengelig på delte arbeidsområder.`,
			upgradeHint: "Del arbeidsområdet for å bruke denne funksjonen.",
			openTab: (tabName: string) => `Gå til ${tabName}`,
		},
	},
	item: {
		edit: {
			triggerLabel: "Rediger",
			dialogTitle: "Rediger valgt element",
			nameLabel: "Navn",
			namePlaceholder: "f.eks. Skriv utgivelsesnotater",
			descLabel: "Beskrivelse",
			descPlaceholder: "En kort beskrivelse av elementet (valgfritt)",
			shortcutSave: "Lagre uten å lukke",
			shortcutSaveAndClose: "Lagre og lukk",
			shortcutCancel: "Lukk dialog",
			cancelBtn: "Avbryt",
			saveBtn: "Lagre",
			pendingChanges: (n: number) => (n === 1 ? "1 endring" : `${n} endringer`),
			gone: {
				title: "Dette elementet er ikke lenger på en tavle",
				body: "Noen kan ha arkivert det.",
				unsaved:
					"Endringene dine kan ikke lagres. Kopier det du vil beholde før du lukker.",
			},
			conflict: {
				title: "Noen andre har endret dette elementet",
				body: "Velg hvilken versjon du vil beholde før du lagrer.",
				useTheirs: "Bruk deres",
				keepMine: "Behold mine",
				fields: {
					name: "Navn",
					description: "Beskrivelse",
					priority: "Prioritet",
					categoryId: "Kategori",
					assigneeUserId: "Ansvarlig",
				},
			},
		},
		move: {
			triggerLabel: "Flytt",
			dialogTitle: "Flytt element til tavle",
			keepOnBoard: "Behold på denne tavlen",
			cancelBtn: "Avbryt",
		},
		delete: {
			triggerLabel: "Slett",
			dialogTitle: "Slett element",
			cancelBtn: "Avbryt",
			deleteBtn: "Slett element",
		},
		archiveMenu: {
			triggerLabel: "Flytt til arkiv",
			dialogTitle: "Arkiver element",
			body: "Fjern elementet fra tavlen og lagre det i arbeidsområdets arkiv. Du finner arkiverte elementer på Arkiv-siden.",
			successToast: "Element arkivert",
			errorToast: "Kunne ikke arkivere element",
		},
		priority: {
			heading: "Prioritet",
			subheading: "Velg en prioritet for det valgte elementet.",
		},
		priorities: {
			highest: "Høyest",
			high: "Høy",
			medium: "Middels",
			low: "Lav",
			lowest: "Lavest",
			none: "Ingen",
		},
		category: {
			heading: "Kategori",
			none: "Ingen kategori",
			signedOutPrompt: "Kategorier er tilgjengelige for innloggede brukere.",
			signUpLink: "Registrer deg",
			signedOutSuffix: "for å opprette dine egne.",
			emptyState: "Ingen kategorier ennå. Gå til",
			settingsLink: "Innstillinger",
			settingsLinkAria: "Åpne innstillingssiden",
			emptyStateSuffix: "for å opprette dine egne kategorier.",
		},
		assignee: {
			heading: "Tildelt",
			subheading: "Tildel elementet til noen i arbeidsområdet.",
			unassigned: "Ikke tildelt",
			formerCollaborator: "Tidligere samarbeidspartner",
			empty: "Ingen samarbeidspartnere ennå.",
			loading: "Laster samarbeidspartnere.",
			updated: "Tildeling oppdatert",
			updateFailed: "Kunne ikke oppdatere tildeling.",
		},
		multiselect: {
			itemSelected: (n: number) =>
				n === 1 ? "1 element valgt" : `${n} elementer valgt`,
			selectAll: "Velg alle",
			deselectAll: "Fjern alle valg",
			enterAria: "Velg flere elementer",
			done: "Ferdig",
			toolbarAria: "Handlinger for multivalg",
			archive: "Arkiver",
			archiveTitle: "Arkiver valgte elementer",
			archiveBody: (n: number) =>
				`Fjern ${n === 1 ? "1 element" : `${n} elementer`} fra tavlen og lagre ${n === 1 ? "det" : "dem"} i arbeidsområdets arkiv.`,
			archiveConfirm: (n: number) =>
				n === 1 ? "Arkiver 1 element" : `Arkiver ${n} elementer`,
			archivedCount: (n: number) =>
				n === 1 ? "1 element arkivert" : `${n} elementer arkivert`,
			itemsUpdated: (n: number) =>
				n === 1 ? "1 element oppdatert" : `${n} elementer oppdatert`,
			moveFailed: (n: number) =>
				n === 1
					? "Kunne ikke flytte elementet"
					: `Kunne ikke flytte ${n} elementer`,
			cancel: "Avbryt",
		},
		new: {
			dialogTitleSingle: "Opprett nytt element",
			dialogTitleMulti: "Opprett elementer",
			placementPrefix: "Elementet legges til øverst i",
			placementSuffix: "tavlen",
			placementArchive: "Elementet legges til i arkivet",
			destinationLabel: "Legg til i",
			archiveDestination: "Arkiv",
			archivedToast: "Element opprettet i arkivet",
			nameLabel: "Navn",
			namePlaceholder: "f.eks. Skriv utgivelsesnotater",
			descLabel: "Beskrivelse",
			descPlaceholder: "En kort beskrivelse av elementet (valgfritt)",
			keepOpenLabel: "Hold dialogen åpen etter opprettelse",
			shortcutCreate: "Opprett element",
			shortcutToggleMulti: "Slå av/på «hold åpen etter opprettelse»",
			shortcutCancel: "Lukk dialog",
			cancelBtn: "Avbryt",
			createBtn: "Opprett",
			createNextBtn: "Opprett og neste",
			generateNameAria: "Generer navneforslag",
			generateDescriptionAria: "Generer en beskrivelse",
			nameSuggestionsLabel: "Foreslåtte navn",
			originalNameLabel: "Din tekst",
			moreSuggestionsBtn: "Flere",
			descriptionSuggestionLabel: "Foreslått beskrivelse",
			descriptionGeneratedLabel: "Skrevet av KI",
			useSuggestionBtn: "Bruk",
			tryAnotherBtn: "Prøv en annen",
			discardSuggestionBtn: "Forkast",
			undoSuggestionBtn: "Angre",
			descriptionNeedsName: "Velg et navn først for å generere en beskrivelse.",
			generateNamesEmpty: "Skriv et navnehint før du genererer forslag.",
			draftSeveralBtn: "Lag flere utkast med KI",
			writeOneItemBtn: "Skriv ett element",
			dialogTitleDraft: "Lag elementutkast med KI",
			draftPromptLabel: "Hva skal elementene handle om?",
			draftPromptPlaceholder: "f.eks. Lanseringssjekkliste for Android-appen",
			draftBtn: "Lag utkast",
			draftMoreBtn: "Lag flere",
			acceptDraftBtn: "Godta",
			acceptAllDraftsBtn: "Godta alle",
			discardDraftBtn: "Forkast",
			doneBtn: "Ferdig",
			toasts: {
				created: "Element opprettet",
				createFailed: "Kunne ikke opprette element",
				generateNamesFailed: "Kunne ikke generere navneforslag.",
				generateDescriptionsFailed: "Kunne ikke generere en beskrivelse.",
				draftFailed: "Kunne ikke lage utkast.",
				draftsCreated: (count: number) =>
					count === 1 ? "1 element opprettet" : `${count} elementer opprettet`,
				tryAgain: "Prøv igjen.",
			},
		},
	},
	publicity: {
		badge: {
			label: "Synlighet",
			private: "Privat",
			shared: "Delt",
		},
		optionDescriptions: {
			private: "Bare du har tilgang til dette arbeidsområdet.",
			shared: "Samarbeidspartnere kan inviteres.",
		},
		description:
			"Private arbeidsområder er bare for deg. Delte arbeidsområder kan inkludere samarbeidspartnere.",
		shareDialog: {
			title: (name: string) => `Dele ${name}?`,
			body: "Andre kan inviteres til dette arbeidsområdet. Du forblir eier.",
			confirm: "Gjør delt",
			cancel: "Avbryt",
		},
		makePrivateDialog: {
			title: (name: string) => `Gjøre ${name} privat?`,
			body: "Ventende invitasjonslenker slutter å virke. Du kan dele arbeidsområdet igjen senere.",
			confirm: "Gjør privat",
			cancel: "Avbryt",
		},
		privateBlockedHint:
			"Fjern alle samarbeidspartnere før du gjør arbeidsområdet privat. Du kan også slette arbeidsområdet.",
		toasts: {
			shared: "Arbeidsområdet er nå delt.",
			private: "Arbeidsområdet er nå privat.",
			changeFailed: "Kunne ikke endre synlighet for arbeidsområdet.",
			tryAgain: "Prøv igjen.",
			hasMembers: "Arbeidsområdet har fortsatt samarbeidspartnere.",
		},
	},
	itemContainer: {
		boardNotFound: "Tavle ikke funnet",
		emptyHeading: "Ingenting her ennå",
		emptyBody: "Dra elementer inn i denne kolonnen",
		searchNoMatchesHeading: "Ingen treff",
		searchNoMatchesBody: "Prøv et annet søkeord",
		itemSearchPlaceholder: "Søk i elementer…",
		clearItemSearch: "Tøm søk",
		focusBoardAria: "Vis bare denne tavlen",
		exitFocusBoardAria: "Vis alle tavler",
		itemCountBadgeTitle: "Antall elementer",
		addNewItemButtonAria: "Legg til nytt element",
		loadingItems: "Laster elementer…",
		loadFailedHeading: "Kunne ikke laste elementene",
		loadFailedBody: "Sjekk tilkoblingen og prøv igjen",
	},
	notifications: {
		title: "Varsler",
		bellAriaLabel: "Varsler",
		bellAriaLabelUnread: (count: number) => `Varsler, ${count} uleste`,
		markAllRead: "Merk alle som lest",
		empty: "Du har ingen varsler",
		loadError: "Kunne ikke laste varsler",
		hide: "Fjern",
		close: "Lukk varsler",
		someone: "Noen",
		aWorkspace: "et arbeidsområde",
		justNow: "Akkurat nå",
		messages: {
			itemAssigned: (actor: string, item: string) =>
				`${actor} tildelte deg «${item}»`,
			permissionChanged: (actor: string, workspace: string) =>
				`${actor} endret tilgangen din til ${workspace}`,
			loggingEnabled: (actor: string, workspace: string) =>
				`${actor} skrudde på aktivitetsloggen i ${workspace}`,
			loggingDisabled: (actor: string, workspace: string) =>
				`${actor} skrudde av aktivitetsloggen i ${workspace}`,
			retentionChanged: (actor: string, workspace: string) =>
				`${actor} endret hvor lenge aktivitetsloggen lagres i ${workspace}`,
			fallback: "Du har et nytt varsel",
		},
		details: {
			retentionDays: (days: number) =>
				days === 1 ? "Lagres i 1 dag" : `Lagres i ${days} dager`,
			retentionChange: (from: number, to: number) => `${from} → ${to} dager`,
			loggingDisabled: "Eksisterende oppføringer blir slettet",
		},
	},
	archive: {
		heading: "Arkiv",
		itemCount: (count: number) =>
			count === 1 ? "1 arkivert element" : `${count} arkiverte elementer`,
		searchPlaceholder: "Søk i arkiverte elementer…",
		clearSearch: "Tøm søk",
		noResults: "Ingen arkiverte elementer matcher søket.",
		emptyTitle: "Ingenting er arkivert ennå",
		emptyBody:
			"Elementer du arkiverer fra en tavle havner her. Gjenopprett dem til en tavle eller slett dem for godt.",
		sortLabel: "Sorter",
		sortNewest: "Nyeste først",
		sortOldest: "Eldste først",
		sortName: "Navn (A–Å)",
		sortPriority: "Prioritet",
		colItem: "Element",
		colDetails: "Detaljer",
		colSourceBoard: "Fra tavle",
		colArchivedBy: "Arkivert av",
		colArchivedAt: "Arkivert",
		fromBoard: (board: string) => `Fra ${board}`,
		selectAllAria: "Velg alle rader på denne siden",
		selectRowAria: (name: string) => `Velg ${name}`,
		selectedCount: (count: number) =>
			count === 1 ? "1 valgt" : `${count} valgt`,
		clearSelection: "Fjern valg",
		pageRange: (from: number, to: number, total: number) =>
			`${from}–${to} av ${total}`,
		previous: "Forrige",
		next: "Neste",
		tooMany: (max: number) => `Velg maks ${max} elementer om gangen.`,
		restoreSelected: "Gjenopprett",
		restoreTitle: "Gjenopprett elementer",
		restoreBody: (count: number) =>
			`Velg en tavle for ${count === 1 ? "elementet" : `de ${count} elementene`}. ${count === 1 ? "Det" : "De"} legges øverst på tavlen.`,
		restoreChooseBoard: "Gjenopprett til tavle",
		restoreConfirm: (count: number) =>
			count === 1 ? "Gjenopprett 1 element" : `Gjenopprett ${count} elementer`,
		restoredToast: (count: number) =>
			count === 1
				? "1 element gjenopprettet"
				: `${count} elementer gjenopprettet`,
		restoreFailed: "Kunne ikke gjenopprette de valgte elementene.",
		restoreForbidden:
			"Du har ikke tillatelse til å gjenopprette arkiverte elementer.",
		restoreNotFound: "Ett eller flere elementer er ikke lenger i arkivet.",
		restoreValidationFailed:
			"Kunne ikke gjenopprette elementene. Sjekk tavlen og prøv igjen.",
		restoreConflict: "Noen andre oppdaterte tavlen. Prøv igjen.",
		deleteSelected: "Slett",
		deleteConfirmTitle: "Slette permanent?",
		deleteConfirmBody: (count: number) =>
			`${count === 1 ? "1 element" : `${count} elementer`} fjernes fra arkivet for godt. Dette kan ikke angres.`,
		deleteConfirmAction: "Slett permanent",
		deletedToast: (count: number) =>
			count === 1 ? "1 element slettet" : `${count} elementer slettet`,
		deleteFailed: "Kunne ikke slette arkiverte elementer.",
		deleteForbidden: "Du har ikke tillatelse til å slette arkiverte elementer.",
		deleteNotFound:
			"Ett eller flere valgte elementer finnes ikke lenger i arkivet.",
		deleteValidationFailed: "Kunne ikke slette de valgte elementene.",
		cancel: "Avbryt",
		onboardingTitle: "Sett opp arbeidsområdet først",
		onboardingBody:
			"Velg et tavleoppsett på kanban-visningen før du bruker arkivet.",
		onboardingCta: "Gå til kanban",
	},
	boardTable: {
		itemCount: (count: number) =>
			count === 1 ? "1 element" : `${count} elementer`,
		loadFailed: (boards: string) => `Kunne ikke laste ${boards}`,
		searchPlaceholder: "Søk i elementer…",
		clearSearch: "Tøm søk",
		noResults: "Ingen elementer matcher søket.",
		emptyTitle: "Ingen elementer ennå",
		emptyBody: "Elementer du legger til på tavlene dine vises her.",
		boardFilterLabel: "Tavle",
		allBoards: "Alle tavler",
		sortLabel: "Sorter",
		sortBoard: "Tavlerekkefølge",
		sortName: "Navn (A–Å)",
		sortPriority: "Prioritet",
		colItem: "Element",
		colBoard: "Tavle",
		colDetails: "Detaljer",
		colAssignee: "Tildelt",
		selectAllAria: "Velg alle rader på denne siden",
		selectRowAria: (name: string) => `Velg ${name}`,
		selectedCount: (count: number) =>
			count === 1 ? "1 valgt" : `${count} valgt`,
		clearSelection: "Fjern valg",
		pageRange: (from: number, to: number, total: number) =>
			`${from}–${to} av ${total}`,
		previous: "Forrige",
		next: "Neste",
		newItem: "Nytt element",
		archiveSelected: "Arkiver",
	},
	boardTemplates: {
		title: "Kom i gang",
		subtitle:
			"Velg et utgangspunkt—gi kolonner nye navn eller legg til flere når som helst.",
		columnsLabel: (count: number) =>
			count === 1 ? "1 kolonne" : `${count} kolonner`,
		threeColumn: {
			title: "Klassisk",
			blurb: "Tre kolonner—enkel flyt.",
			detail:
				"Legg inn arbeid, følg det som er aktivt, lukk når det er ferdig. Lett å tilpasse senere.",
			helpAria: "Om Klassisk-mal",
			boardNames: ["Å gjøre", "Pågår", "Fullført"] as const,
		},
		fourColumn: {
			title: "Utvidet",
			blurb: "Oppgavekø, aktivt arbeid og gjennomgang.",
			detail:
				"Skill uspesifiserte oppgaver fra planlagt arbeid—nyttig når mengden vokser.",
			helpAria: "Om Utvidet-mal",
			boardNames: [
				"Oppgavekø",
				"Pågår",
				"Til gjennomgang",
				"Fullført",
			] as const,
		},
		useTemplate: "Bruk denne malen",
		applyingTemplate: "Legger inn mal…",
		adminOnlySubtitle:
			"Be en eier eller administrator i arbeidsområdet om å velge et utgangspunkt for dette arbeidsområdet.",
		setup: {
			subtitle:
				"Gi arbeidsområdet et navn, velg språk og velg et utgangspunkt.",
			nameLabel: "Navn på arbeidsområdet",
			nameHelper: "Du kan endre navnet senere i innstillingene.",
			nameRequired: "Skriv inn et navn på arbeidsområdet.",
			languageLabel: "Språk",
			aiLabel: "KI-forslag",
			aiOff: "Av",
			aiOffDescription: "Ingen KI-funksjoner i dette arbeidsområdet.",
			aiOn: "På",
			aiOnDescription:
				"Forslag til kortnavn, beskrivelser og kategorier, og KI-utkast til kort. Det du skriver i disse feltene, sendes til en KI-modell.",
			aiHelper: "Du kan endre dette senere i innstillingene.",
			defaultWorkspaceName: "Standard arbeidsområde",
			nameTaken: "Du har allerede et arbeidsområde med dette navnet.",
			saveFailed: "Kunne ikke fullføre oppsettet av arbeidsområdet.",
			tryAgain: "Prøv igjen.",
		},
	},
	onboarding: {
		title: "Bli med i et arbeidsområde",
		badge: "Oppstart",
		joinTitle: "Klar til å bli med i arbeidsområdet?",
		joinPrompt:
			"Bli med i dette arbeidsområdet som {{username}} og begynn å samarbeide.",
		joinWorkspace: "Bli med i arbeidsområdet",
		missingLink: "Invitasjonslenken mangler informasjon. Be om en ny lenke.",
		joinFailed:
			"Kunne ikke bli med i arbeidsområdet. Invitasjonen kan være ugyldig, utløpt eller allerede brukt.",
	},
	authPages: {
		email: "E-post",
		password: "Passord",
		newPassword: "Nytt passord",
		showPassword: "Vis passord",
		hidePassword: "Skjul passord",
		passwordHint: (minLength) => `Minst ${minLength} tegn.`,
		passwordTooShort: (minLength) => `Bruk minst ${minLength} tegn.`,
		passwordStrengthLabel: "Passordstyrke:",
		passwordStrength: {
			weak: "Svakt",
			medium: "Middels",
			strong: "Sterkt",
			"very-strong": "Veldig sterkt",
		},
		unreachable:
			"Fikk ikke kontakt med Kunbord. Sjekk tilkoblingen og prøv igjen.",
		retry: "Prøv igjen",
		rateLimited: "For mange forsøk. Vent et minutt og prøv igjen.",
		lockedOut: "For mange feil passord. Prøv igjen om noen minutter.",
		checkFields: "Sjekk e-postadressen og passordet.",
		unexpected: "Noe gikk galt. Prøv igjen.",
		signInLink: "Logg inn",
		signIn: {
			title: "Logg inn",
			description: "Velkommen tilbake til Kunbord.",
			submit: "Logg inn",
			forgotPassword: "Glemt passordet?",
			noAccount: "Har du ikke konto?",
			signUpLink: "Registrer deg",
			invalidCredentials: "Feil e-post eller passord.",
			emailNotConfirmed:
				"Bekreft e-postadressen din først. Åpne lenken vi sendte deg.",
			resendConfirmation: "Send lenken på nytt",
			confirmationResent: "Sendt. Sjekk innboksen din.",
		},
		signUp: {
			title: "Opprett konto",
			description:
				"Velg et visningsnavn, og registrer deg med e-post og et passord.",
			ownerTitle: "Opprett eierkontoen",
			ownerDescription:
				"Dette er den første kontoen på denne Kunbord-en. Den blir eier og driver instansen.",
			inviteTitle: "Godta invitasjonen",
			inviteDescription:
				"Opprett en konto for å bli med i arbeidsområdet du er invitert til.",
			submit: "Opprett konto",
			haveAccount: "Har du allerede en konto?",
			closedTitle: "Registreringen er stengt",
			closedBody:
				"Denne Kunbord-en tar ikke imot nye kontoer. Spør den som driver den hvis du trenger en.",
			inviteRequiredTitle: "Du trenger en invitasjon",
			inviteRequiredBody:
				"Nye kontoer på denne Kunbord-en kommer inn via en invitasjonslenke. Be noen med et arbeidsområde her om å sende deg en.",
			inviteInvalid:
				"Denne invitasjonslenken kan ikke brukes lenger. Be om en ny.",
			emailTaken: "En konto bruker allerede den e-posten. Logg inn i stedet.",
			checkEmailTitle: "Sjekk e-posten din",
			checkEmailBody: (email) =>
				`Vi har sendt en lenke til ${email}. Åpne den for å bekrefte adressen, og logg så inn.`,
			resend: "Send lenken på nytt",
			resent: "Sendt. Sjekk innboksen din.",
		},
		forgotPassword: {
			title: "Glemt passordet?",
			description:
				"Skriv inn e-posten din, så sender vi deg en lenke for å velge et nytt.",
			submit: "Send lenke",
			sentTitle: "Sjekk e-posten din",
			sentBody: (email) =>
				`Hvis en konto bruker ${email}, har vi sendt den en lenke for å velge nytt passord. Lenken virker i 24 timer.`,
			emailDisabled:
				"Denne Kunbord-en kan ikke sende e-post, så passord kan ikke tilbakestilles her. Spør den som driver den om hjelp.",
			backToSignIn: "Tilbake til innlogging",
		},
		resetPassword: {
			title: "Velg et nytt passord",
			description: "Velg passordet du skal logge inn med fra nå av.",
			submit: "Lagre passord",
			doneTitle: "Passordet er lagret",
			doneBody: "Logg inn med det nye passordet. Andre enheter er logget ut.",
			invalidLinkTitle: "Denne lenken virker ikke",
			invalidLinkBody:
				"Den kan ha gått ut eller allerede være brukt. Be om en ny.",
			requestNewLink: "Send en ny lenke",
		},
		confirmEmail: {
			confirming: "Bekrefter e-posten din…",
			doneTitle: "E-posten er bekreftet",
			doneBody: "Takk. Nå kan du logge inn på Kunbord.",
			invalidLinkTitle: "Denne lenken virker ikke",
			invalidLinkBody:
				"Den kan ha gått ut. Logg inn, så tilbyr vi å sende en ny.",
			openApp: "Åpne Kunbord",
		},
		confirmEmailChange: {
			confirming: "Endrer e-posten din…",
			doneTitle: "E-posten er endret",
			doneBody: "Fra nå av logger du inn med den nye e-postadressen.",
			invalidLinkTitle: "Denne lenken virker ikke",
			invalidLinkBody:
				"Den kan ha gått ut, eller du har bedt om en annen endring siden. Endre e-posten på nytt fra kontoinnstillingene.",
			emailTaken: "En annen konto har tatt i bruk den e-posten i mellomtiden.",
			openApp: "Åpne Kunbord",
		},
	},
};
