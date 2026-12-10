export interface RateLimitOptions {
	perMinute: number;
	perHour: number;
	maxTrackedIps?: number;
	now?: () => number;
}

interface IpBuckets {
	minuteStart: number;
	minuteCount: number;
	hourStart: number;
	hourCount: number;
}

export type RateLimitDecision =
	| { allowed: true }
	| { allowed: false; retryAfterSec: number };

/**
 * Lightweight bounded in-memory per-IP rate limiter (minute + hour windows).
 * Caps the number of tracked IPs so distributed probes cannot exhaust RAM.
 */
export class IpRateLimiter {
	private readonly buckets = new Map<string, IpBuckets>();
	private readonly perMinute: number;
	private readonly perHour: number;
	private readonly maxTrackedIps: number;
	private readonly now: () => number;

	constructor(options: RateLimitOptions) {
		this.perMinute = options.perMinute;
		this.perHour = options.perHour;
		this.maxTrackedIps = options.maxTrackedIps ?? 10_000;
		this.now = options.now ?? (() => Math.floor(Date.now() / 1000));
	}

	check(ip: string): RateLimitDecision {
		const nowSec = this.now();
		let entry = this.buckets.get(ip);

		if (!entry) {
			if (this.buckets.size >= this.maxTrackedIps) {
				this.sweep(nowSec);
				if (this.buckets.size >= this.maxTrackedIps) {
					const oldestKey = this.buckets.keys().next().value;
					if (oldestKey !== undefined) this.buckets.delete(oldestKey);
				}
			}
			entry = {
				minuteStart: nowSec,
				minuteCount: 0,
				hourStart: nowSec,
				hourCount: 0,
			};
			this.buckets.set(ip, entry);
		}

		if (nowSec - entry.minuteStart >= 60) {
			entry.minuteStart = nowSec;
			entry.minuteCount = 0;
		}
		if (nowSec - entry.hourStart >= 3600) {
			entry.hourStart = nowSec;
			entry.hourCount = 0;
		}

		if (entry.minuteCount >= this.perMinute) {
			return {
				allowed: false,
				retryAfterSec: Math.max(1, 60 - (nowSec - entry.minuteStart)),
			};
		}
		if (entry.hourCount >= this.perHour) {
			return {
				allowed: false,
				retryAfterSec: Math.max(1, 3600 - (nowSec - entry.hourStart)),
			};
		}

		entry.minuteCount++;
		entry.hourCount++;
		return { allowed: true };
	}

	private sweep(nowSec: number): void {
		for (const [ip, entry] of this.buckets) {
			if (nowSec - entry.hourStart >= 3600) {
				this.buckets.delete(ip);
			}
		}
	}
}
