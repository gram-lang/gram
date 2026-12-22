import { describe, expect, it } from "bun:test";
import { longestInterval } from "../src/availability";

describe("longestInterval", () => {
	it("is the length of the longest interval, wherever it is", () => {
		expect(
			longestInterval([
				{ start: 0, end: 10 },
				{ start: 20, end: 50 },
				{ start: 60, end: 65 },
			]),
		).toBe(30);
	});

	it("is 0 without any availability", () => {
		expect(longestInterval([])).toBe(0);
	});

	it("takes the availability of a rest of centuries (#525)", () => {
		const intervals = Array.from({ length: 1_000_000 }, (_, day) => ({
			start: day * 1440,
			end: day * 1440 + 840,
		}));
		expect(longestInterval(intervals)).toBe(840);
	});
});
