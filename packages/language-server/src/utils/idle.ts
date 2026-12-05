/**
 * The work the server has in progress: a refresh waiting in its debounce or
 * running, a reload of the settings or of the ingredient database waiting on
 * the client. `whenIdle()` resolves once none is left.
 *
 * The end-to-end tests wait on it (`gram/test/idle`, answered only when the
 * server is started with `GRAM_LSP_TEST=1`) instead of a quiet period: a
 * notification that is not sent is then known not to come, rather than
 * presumed after 500 ms of silence. Counting costs nothing to an editor that
 * never asks.
 */
export class IdleTracker {
	private busy = 0;
	private waiters: (() => void)[] = [];

	/** Starts a piece of work; the function returned ends it (once). */
	begin(): () => void {
		this.busy += 1;
		let ended = false;
		return () => {
			if (ended) return;
			ended = true;
			this.busy -= 1;
			if (this.busy === 0) this.release();
		};
	}

	/** Counts `work` until it settles, fulfilled or rejected. */
	track<T>(work: Promise<T>): Promise<T> {
		const end = this.begin();
		return work.finally(end);
	}

	/** Resolves when no work is in progress: now, or when the last one ends. */
	whenIdle(): Promise<void> {
		if (this.busy === 0) return Promise.resolve();
		return new Promise((resolve) => this.waiters.push(resolve));
	}

	private release(): void {
		const waiters = this.waiters;
		this.waiters = [];
		for (const resolve of waiters) resolve();
	}
}
