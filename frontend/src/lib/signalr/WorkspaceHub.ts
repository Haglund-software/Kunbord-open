import type { HubConnection } from "@microsoft/signalr";
import {
	HubConnectionBuilder,
	HubConnectionState,
	LogLevel,
} from "@microsoft/signalr";
import { CSRF_HEADER } from "@/api/client";
import type { IWorkspaceHubEventRouter } from "./WorkspaceHubEventRouter";
import type { WorkspaceHubMethods } from "./workspaceHubContract";
import {
	setSignalRConnectionId,
	tryInvokeHubMethod,
} from "./workspaceHubContract";
import type { HubEventName, WorkspaceHubEvents } from "./workspaceHubEvents";
import { workspaceHubRegistry } from "./workspaceHubEvents";

const RECONNECT_DELAYS = [0, 2000, 10000, 30000];

/** The parts of `HubConnection` the hub uses, so tests can pass a fake. */
export type HubConnectionLike = Pick<
	HubConnection,
	| "state"
	| "connectionId"
	| "start"
	| "stop"
	| "invoke"
	| "on"
	| "onclose"
	| "onreconnecting"
	| "onreconnected"
>;

export type WorkspaceHubSnapshot = {
	status: HubConnectionState;
	/** Set only while connected. */
	connectionId: string | null;
	/** The shared workspace being watched, or null. */
	workspaceId: string | null;
};

export interface IWorkspaceHub {
	start: () => Promise<void>;
	stop: () => Promise<void>;
	/** Manual retry once automatic reconnect has given up (status Disconnected). */
	reconnect: () => Promise<void>;
	/** Join this workspace's group (leaving the previous one), or leave with null. */
	watch: (workspaceId: string | null) => Promise<void>;
	subscribe: (listener: () => void) => () => void;
	getSnapshot: () => WorkspaceHubSnapshot;
}

type WorkspaceHubOptions = {
	createConnection: () => HubConnectionLike;
	router: IWorkspaceHubEventRouter;
	/** Receives the live connection id for API requests. */
	publishConnectionId?: (connectionId: string | null) => void;
};

/**
 * Signs in with the session cookie. Negotiate is a POST, so it carries the CSRF header like every other write;
 * the WebSocket that follows is a GET, where browsers cannot add headers and the API does not ask for one.
 */
export function createWorkspaceHubConnection(url: string): HubConnection {
	return (
		new HubConnectionBuilder()
			.withUrl(url, {
				withCredentials: true,
				headers: { [CSRF_HEADER]: "1" },
			})
			.withAutomaticReconnect(RECONNECT_DELAYS)
			// Connection chatter is only useful while developing.
			.configureLogging(
				import.meta.env.DEV ? LogLevel.Information : LogLevel.Warning,
			)
			.build()
	);
}

/**
 * Owns one hub connection and the workspace group it is in.
 *
 * The connection opens on the first `watch(id)` and then stays open until
 * `stop()`, so switching workspace or changing publicity only moves the group.
 * Group changes run one at a time and always converge on the latest `watch`.
 */
export class WorkspaceHub implements IWorkspaceHub {
	private readonly connection: HubConnectionLike;
	private readonly router: IWorkspaceHubEventRouter;
	private readonly publishConnectionId: (connectionId: string | null) => void;
	private readonly listeners = new Set<() => void>();

	private snapshot: WorkspaceHubSnapshot = {
		status: HubConnectionState.Disconnected,
		connectionId: null,
		workspaceId: null,
	};

	/** Group the caller asked for. */
	private desired: string | null = null;
	/** Group the server has this connection in. */
	private joined: string | null = null;
	/** Bumped when the server drops our groups (reconnect or close). */
	private connectionEpoch = 0;
	/** Bumped by start and stop, so work from an older run can tell it is stale. */
	private run = 0;
	private started = false;
	private stopping: Promise<void> | null = null;
	private groupQueue: Promise<void> = Promise.resolve();

	constructor(options: WorkspaceHubOptions) {
		this.connection = options.createConnection();
		this.router = options.router;
		this.publishConnectionId =
			options.publishConnectionId ?? setSignalRConnectionId;

		this.connection.onreconnecting(() => {
			this.dropGroup();
			this.publish();
		});
		this.connection.onclose(() => {
			this.dropGroup();
			this.publish();
		});
		// SignalR drops groups on reconnect, so re-join the watched workspace,
		// then refetch because events sent while disconnected were never received.
		this.connection.onreconnected(() => {
			if (!this.started) return;
			this.publish();
			void this.syncGroup().then(() => this.resyncJoined());
		});

		for (const event of Object.keys(
			workspaceHubRegistry,
		) as Array<HubEventName>) {
			this.bindEvent(event);
		}
	}

	subscribe = (listener: () => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	getSnapshot = () => this.snapshot;

	async start() {
		if (this.started) return;
		this.started = true;
		this.run += 1;
		this.addRetryListeners();
		await this.connect();
	}

	async stop() {
		this.desired = null;
		if (!this.started) {
			this.publish();
			return;
		}
		this.started = false;
		this.run += 1;
		this.dropGroup();
		this.removeRetryListeners();
		this.publish();

		const stopping = this.connection.stop().catch(() => {});
		this.stopping = stopping;
		await stopping;
		if (this.stopping === stopping) this.stopping = null;
	}

	async reconnect() {
		if (
			!this.started ||
			this.connection.state !== HubConnectionState.Disconnected
		) {
			return;
		}
		// Events sent while we were down were missed, same as in onreconnected.
		if (await this.connect()) this.resyncJoined();
	}

	async watch(workspaceId: string | null) {
		this.desired = workspaceId;
		if (workspaceId && !this.started) {
			// Users who only have private workspaces never open a connection.
			// start() joins the desired group once connected.
			await this.start();
			return;
		}
		this.publish();
		await this.syncGroup();
	}

	/** Returns true when the hub connected. */
	private async connect() {
		const run = this.run;
		try {
			if (this.stopping) await this.stopping;
			if (run !== this.run) return false;

			const starting = this.connection.start();
			this.publish(); // "Connecting", avoids a Disconnected flash on load
			await starting;
			if (run !== this.run) return false;

			this.publish();
			await this.syncGroup();
			return true;
		} catch {
			this.publish();
			return false;
		}
	}

	/** Queues one step towards `desired`; every step reads the latest value. */
	private syncGroup() {
		const step = this.groupQueue.then(() => this.applyDesiredGroup());
		this.groupQueue = step.catch(() => {});
		return step;
	}

	private async applyDesiredGroup() {
		if (!this.isConnected() || this.joined === this.desired) return;

		if (this.joined) {
			const previous = this.joined;
			this.joined = null;
			this.router.clearPresence();
			await this.invoke("LeaveWorkspace", previous);
		}

		const target = this.desired;
		if (!target || !this.isConnected()) return;

		const epoch = this.connectionEpoch;
		const result = await this.invoke("AddToGroup", target);
		if (!result.ok) return;
		// A reconnect in between already dropped the group; onreconnected re-joins.
		if (epoch === this.connectionEpoch) this.joined = target;
	}

	private resyncJoined() {
		if (this.started && this.joined) this.router.resync(this.joined);
	}

	private dropGroup() {
		this.connectionEpoch += 1;
		this.joined = null;
	}

	private isConnected() {
		return (
			this.started && this.connection.state === HubConnectionState.Connected
		);
	}

	private async invoke<TMethod extends keyof WorkspaceHubMethods>(
		method: TMethod,
		workspaceId: string,
	) {
		const result = await tryInvokeHubMethod(
			this.connection,
			method,
			...([workspaceId] as Parameters<WorkspaceHubMethods[TMethod]>),
		);
		if (!result.ok) {
			console.warn(`[SignalR] ${method} failed for workspace`, workspaceId);
		}
		return result;
	}

	private publish() {
		const status = this.started
			? this.connection.state
			: HubConnectionState.Disconnected;
		const connectionId =
			status === HubConnectionState.Connected
				? (this.connection.connectionId ?? null)
				: null;
		const workspaceId = this.desired;
		const prev = this.snapshot;
		if (
			prev.status === status &&
			prev.connectionId === connectionId &&
			prev.workspaceId === workspaceId
		) {
			return;
		}

		this.snapshot = { status, connectionId, workspaceId };
		if (prev.connectionId !== connectionId) {
			this.publishConnectionId(connectionId);
		}
		if (status !== HubConnectionState.Connected) this.router.clearPresence();
		for (const listener of this.listeners) listener();
	}

	private bindEvent<TEvent extends HubEventName>(event: TEvent) {
		this.connection.on(event, (...args: WorkspaceHubEvents[TEvent]) => {
			if (this.started) this.router.handle(event, args);
		});
	}

	// After sleep or a network drop the automatic retries may have given up.
	// Retry when the tab is visible or the browser is back online (no-op unless
	// Disconnected).
	private readonly retry = () => {
		if (document.visibilityState === "visible") void this.reconnect();
	};

	private addRetryListeners() {
		if (typeof window === "undefined") return;
		window.addEventListener("online", this.retry);
		document.addEventListener("visibilitychange", this.retry);
	}

	private removeRetryListeners() {
		if (typeof window === "undefined") return;
		window.removeEventListener("online", this.retry);
		document.removeEventListener("visibilitychange", this.retry);
	}
}
