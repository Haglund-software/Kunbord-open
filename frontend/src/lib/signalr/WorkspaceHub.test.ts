// @vitest-environment jsdom
import { HubConnectionState } from "@microsoft/signalr";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HubConnectionLike } from "./WorkspaceHub";
import { WorkspaceHub } from "./WorkspaceHub";
import type { IWorkspaceHubEventRouter } from "./WorkspaceHubEventRouter";

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** In-memory stand-in for a SignalR connection that tracks server-side groups. */
class FakeHubConnection implements HubConnectionLike {
	state = HubConnectionState.Disconnected;
	connectionId: string | null = null;
	/** Groups the "server" has this connection in. */
	readonly groups = new Set<string>();
	readonly calls: Array<string> = [];
	/** Per-call latency, so tests can make calls overlap. */
	latency: (method: string, workspaceId: string) => number = () => 0;
	startCount = 0;
	stopCount = 0;

	private readonly handlers = new Map<
		string,
		(...args: Array<unknown>) => void
	>();
	private readonly closeCallbacks: Array<() => void> = [];
	private readonly reconnectingCallbacks: Array<() => void> = [];
	private readonly reconnectedCallbacks: Array<(id?: string) => void> = [];
	private nextId = 1;

	async start() {
		this.startCount += 1;
		this.state = HubConnectionState.Connecting;
		await tick();
		this.state = HubConnectionState.Connected;
		this.connectionId = `conn-${this.nextId++}`;
	}

	async stop() {
		this.stopCount += 1;
		this.state = HubConnectionState.Disconnected;
		this.connectionId = null;
		this.groups.clear();
		for (const callback of this.closeCallbacks) callback();
		await tick();
	}

	async invoke<T = unknown>(
		method: string,
		...args: Array<unknown>
	): Promise<T> {
		const workspaceId = String(args[0]);
		this.calls.push(`${method}:${workspaceId}`);
		await tick(this.latency(method, workspaceId));
		if (this.state !== HubConnectionState.Connected) {
			throw new Error("not connected");
		}
		if (method === "AddToGroup") this.groups.add(workspaceId);
		if (method === "LeaveWorkspace") this.groups.delete(workspaceId);
		return undefined as T;
	}

	on(event: string, handler: (...args: Array<unknown>) => void) {
		this.handlers.set(event, handler);
	}

	onclose(callback: () => void) {
		this.closeCallbacks.push(callback);
	}

	onreconnecting(callback: () => void) {
		this.reconnectingCallbacks.push(callback);
	}

	onreconnected(callback: (id?: string) => void) {
		this.reconnectedCallbacks.push(callback);
	}

	emit(event: string, ...args: Array<unknown>) {
		this.handlers.get(event)?.(...args);
	}

	/** Automatic reconnect gave up. */
	simulateClose() {
		this.state = HubConnectionState.Disconnected;
		this.connectionId = null;
		this.groups.clear();
		for (const callback of this.closeCallbacks) callback();
	}

	/** Transport dropped and came back: the server forgot every group. */
	simulateReconnect() {
		this.state = HubConnectionState.Reconnecting;
		this.connectionId = null;
		this.groups.clear();
		for (const callback of this.reconnectingCallbacks) callback();
		this.state = HubConnectionState.Connected;
		this.connectionId = `conn-${this.nextId++}`;
		for (const callback of this.reconnectedCallbacks) {
			callback(this.connectionId);
		}
	}
}

function setup() {
	const connection = new FakeHubConnection();
	const router = {
		handle: vi.fn(),
		resync: vi.fn(),
		clearPresence: vi.fn(),
	} satisfies IWorkspaceHubEventRouter;
	const publishConnectionId = vi.fn();
	const hub = new WorkspaceHub({
		createConnection: () => connection,
		router,
		publishConnectionId,
	});
	return { hub, connection, router, publishConnectionId };
}

let active: WorkspaceHub | null = null;
afterEach(async () => {
	await active?.stop();
	active = null;
});

async function connectedHub(workspaceId: string | null = "A") {
	const parts = setup();
	active = parts.hub;
	await parts.hub.watch(workspaceId);
	if (!workspaceId) await parts.hub.start();
	return parts;
}

describe("WorkspaceHub", () => {
	it("does not connect until a workspace is watched", async () => {
		const { hub, connection } = setup();
		active = hub;

		await hub.watch(null);

		expect(connection.startCount).toBe(0);
		expect(hub.getSnapshot().status).toBe(HubConnectionState.Disconnected);
	});

	it("connects, joins the watched group and publishes the connection id", async () => {
		const { hub, connection, publishConnectionId } = await connectedHub("A");

		expect(connection.groups).toEqual(new Set(["A"]));
		expect(hub.getSnapshot()).toEqual({
			status: HubConnectionState.Connected,
			connectionId: "conn-1",
			workspaceId: "A",
		});
		expect(publishConnectionId).toHaveBeenLastCalledWith("conn-1");
	});

	it("watch(A) → watch(B) ends in group B only, even when the calls overlap", async () => {
		const { hub, connection } = await connectedHub(null);
		// Joining A is slow, so B is requested while A is still in flight.
		connection.latency = (method, id) =>
			method === "AddToGroup" && id === "A" ? 20 : 1;

		const first = hub.watch("A");
		const second = hub.watch("B");
		await Promise.all([first, second]);

		expect(connection.groups).toEqual(new Set(["B"]));
		expect(hub.getSnapshot().workspaceId).toBe("B");
	});

	it("a fast A → B → A switch stays in A without extra group calls", async () => {
		const { hub, connection } = await connectedHub("A");
		connection.calls.length = 0;
		connection.latency = () => 5;

		await Promise.all([hub.watch("B"), hub.watch("A")]);

		expect(connection.groups).toEqual(new Set(["A"]));
		expect(connection.calls).toEqual([]);
	});

	it("watch(null) leaves the group without stopping the connection", async () => {
		const { hub, connection, router } = await connectedHub("A");
		router.clearPresence.mockClear();

		await hub.watch(null);

		expect(connection.groups.size).toBe(0);
		expect(connection.stopCount).toBe(0);
		expect(connection.state).toBe(HubConnectionState.Connected);
		expect(hub.getSnapshot().workspaceId).toBeNull();
		expect(router.clearPresence).toHaveBeenCalled();

		// Watching again reuses the same connection.
		await hub.watch("B");
		expect(connection.startCount).toBe(1);
		expect(connection.groups).toEqual(new Set(["B"]));
	});

	it("a reconnect rejoins the group and calls resync", async () => {
		const { hub, connection, router } = await connectedHub("A");

		connection.simulateReconnect();
		await tick(5);

		expect(connection.groups).toEqual(new Set(["A"]));
		expect(router.resync).toHaveBeenCalledWith("A");
		expect(hub.getSnapshot().connectionId).toBe("conn-2");
	});

	it("a manual reconnect after the connection closed rejoins and resyncs", async () => {
		const { hub, connection, router } = await connectedHub("A");
		connection.simulateClose();
		expect(hub.getSnapshot().status).toBe(HubConnectionState.Disconnected);

		await hub.reconnect();

		expect(connection.groups).toEqual(new Set(["A"]));
		expect(router.resync).toHaveBeenCalledWith("A");
	});

	it("routes server events while running and ignores them after stop", async () => {
		const { hub, connection, router } = await connectedHub("A");

		connection.emit("WorkspaceChange", "A");
		expect(router.handle).toHaveBeenCalledWith("WorkspaceChange", ["A"]);

		await hub.stop();
		router.handle.mockClear();
		connection.emit("WorkspaceChange", "A");
		expect(router.handle).not.toHaveBeenCalled();
	});

	it("stop() removes the window listeners and clears the connection id", async () => {
		const removeWindow = vi.spyOn(window, "removeEventListener");
		const removeDocument = vi.spyOn(document, "removeEventListener");
		const { hub, connection, publishConnectionId } = await connectedHub("A");

		await hub.stop();

		expect(removeWindow).toHaveBeenCalledWith("online", expect.any(Function));
		expect(removeDocument).toHaveBeenCalledWith(
			"visibilitychange",
			expect.any(Function),
		);
		expect(connection.stopCount).toBe(1);
		expect(publishConnectionId).toHaveBeenLastCalledWith(null);
		expect(hub.getSnapshot().status).toBe(HubConnectionState.Disconnected);

		// The retry listener is gone, so going online does not reconnect.
		window.dispatchEvent(new Event("online"));
		await tick(5);
		expect(connection.startCount).toBe(1);

		removeWindow.mockRestore();
		removeDocument.mockRestore();
	});

	it("notifies subscribers only when the snapshot changes", async () => {
		const { hub } = setup();
		active = hub;
		const listener = vi.fn();
		const unsubscribe = hub.subscribe(listener);

		await hub.watch("A");
		const calls = listener.mock.calls.length;
		const snapshot = hub.getSnapshot();

		await hub.watch("A");
		expect(listener.mock.calls.length).toBe(calls);
		expect(hub.getSnapshot()).toBe(snapshot);

		unsubscribe();
		await hub.watch(null);
		expect(listener.mock.calls.length).toBe(calls);
	});
});
