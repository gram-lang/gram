import { describe, expect, it } from "bun:test";
import { IdleTracker } from "../src/utils/idle";

/** Whether `promise` has settled once the pending callbacks have run. */
async function settled(promise: Promise<unknown>): Promise<boolean> {
	let done = false;
	promise.then(
		() => {
			done = true;
		},
		() => {
			done = true;
		},
	);
	await new Promise((resolve) => setTimeout(resolve, 0));
	return done;
}

describe("IdleTracker", () => {
	it("is idle when nothing was started", async () => {
		expect(await settled(new IdleTracker().whenIdle())).toBe(true);
	});

	it("waits for every piece of work started, then releases every waiter", async () => {
		const idle = new IdleTracker();
		const a = idle.begin();
		const b = idle.begin();
		const first = idle.whenIdle();
		const second = idle.whenIdle();
		a();
		expect(await settled(first)).toBe(false);
		b();
		expect(await settled(first)).toBe(true);
		expect(await settled(second)).toBe(true);
	});

	it("ends a piece of work only once", async () => {
		const idle = new IdleTracker();
		const a = idle.begin();
		const b = idle.begin();
		a();
		a();
		expect(await settled(idle.whenIdle())).toBe(false);
		b();
		expect(await settled(idle.whenIdle())).toBe(true);
	});

	it("counts a promise until it settles, rejected too, and passes it on", async () => {
		const idle = new IdleTracker();
		let fail!: (reason: Error) => void;
		const work = idle.track(
			new Promise<number>((_, reject) => {
				fail = reject;
			}),
		);
		const waiting = idle.whenIdle();
		expect(await settled(waiting)).toBe(false);
		fail(new Error("refresh failed"));
		await expect(work).rejects.toThrow("refresh failed");
		expect(await settled(waiting)).toBe(true);
		expect(await idle.track(Promise.resolve(3))).toBe(3);
	});

	it("waits again for work started after it was idle", async () => {
		const idle = new IdleTracker();
		idle.begin()();
		const end = idle.begin();
		const waiting = idle.whenIdle();
		expect(await settled(waiting)).toBe(false);
		end();
		expect(await settled(waiting)).toBe(true);
	});
});
