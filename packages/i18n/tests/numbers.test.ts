import { describe, expect, it, spyOn } from "bun:test";
import {
	amountDecimals,
	commonFraction,
	decimalSeparator,
	formatAmount,
	formatNumber,
	localizeDecimals,
	looksLikeThousands,
	toKitchenFraction,
	roundAmount,
} from "../src/numbers";
import { round2, roundQuantity } from "../src/quantity";

describe("formatNumber", () => {
	it("writes the decimal separator of the reader's language", () => {
		expect(formatNumber(1.5, "en")).toBe("1.5");
		expect(formatNumber(1.5, "fr")).toBe("1,5");
		expect(formatNumber(1.5)).toBe("1.5");
	});

	it("rounds to 2 decimals by default, or to the ones asked", () => {
		expect(formatNumber(1.23456, "fr")).toBe("1,23");
		expect(formatNumber(147.46, "fr", 1)).toBe("147,5");
		expect(formatNumber(3, "fr")).toBe("3");
	});

	it("writes no thousands separator, as a recipe does (1500 g)", () => {
		expect(formatNumber(1500, "en")).toBe("1500");
		expect(formatNumber(12500.5, "fr")).toBe("12500,5");
	});

	it("falls back to English for a language tag it cannot read", () => {
		expect(formatNumber(1.5, "not a language!")).toBe("1.5");
		expect(formatNumber(1.5, "not a language!")).toBe("1.5");
	});

	it("lets English's refusal of the options surface, even behind a bad tag", () => {
		expect(() => formatNumber(1.5, "en", 500)).toThrow(/maximumFractionDigits/);
		expect(() => formatNumber(1.5, "not a language!", 500)).toThrow(
			/maximumFractionDigits/,
		);
	});

	it("forgets its oldest formatters instead of growing without bound", () => {
		const create = spyOn(Intl, "NumberFormat");
		try {
			expect(formatNumber(1.5, "fr-CA", 7)).toBe("1,5");
			for (let i = 0; i <= 64; i++) formatNumber(1.5, "de", 20 + i);
			const calls = create.mock.calls.length;
			// The newest formatter is still kept, the oldest one was dropped.
			expect(formatNumber(1.5, "de", 84)).toBe("1,5");
			expect(create.mock.calls.length).toBe(calls);
			expect(formatNumber(1.5, "fr-CA", 7)).toBe("1,5");
			expect(create.mock.calls.length).toBe(calls + 1);
		} finally {
			create.mockRestore();
		}
	});

	it("shares one formatter between tags that read as the same locale", () => {
		const create = spyOn(Intl, "NumberFormat");
		try {
			formatNumber(1.5, "C", 9);
			const calls = create.mock.calls.length;
			for (const lang of ["POSIX", "not a tag", "_", undefined]) {
				expect(formatNumber(1.5, lang, 9)).toBe("1.5");
			}
			expect(create.mock.calls.length).toBe(calls);
		} finally {
			create.mockRestore();
		}
	});
});

describe("decimalSeparator", () => {
	it("is a point in English, a comma in French", () => {
		expect(decimalSeparator("en")).toBe(".");
		expect(decimalSeparator("fr")).toBe(",");
	});
});

describe("localizeDecimals", () => {
	it("changes the points between two digits only", () => {
		expect(localizeDecimals("1.5-2", "fr")).toBe("1,5-2");
		expect(localizeDecimals("1/2", "fr")).toBe("1/2");
		expect(localizeDecimals("2 c.à.s", "fr")).toBe("2 c.à.s");
		expect(localizeDecimals("1.5", "en")).toBe("1.5");
	});

	it("writes a decimal comma of the source in the reader's language too", () => {
		expect(localizeDecimals("1,5", "en")).toBe("1.5");
		expect(localizeDecimals("1,5-2,5", "en")).toBe("1.5-2.5");
		expect(localizeDecimals("1,5", "fr")).toBe("1,5");
	});
});

describe("looksLikeThousands", () => {
	it("flags a comma followed by exactly three digits after a non-zero whole part", () => {
		for (const text of ["1,000", "12,500", "250,000", "1,000-2,000"]) {
			expect(looksLikeThousands(text)).toBe(true);
		}
	});

	it("leaves a decimal that cannot be a thousands separator alone", () => {
		for (const text of [
			"0,125",
			"1,5",
			"1,25",
			"1,2500",
			"1234,567",
			"1.000",
			"0.125",
			"1000",
		]) {
			expect(looksLikeThousands(text)).toBe(false);
		}
	});
});

describe("toKitchenFraction", () => {
	it("writes a spoon, cup or imperial quantity as a whole number and a common fraction", () => {
		expect(toKitchenFraction(1.75, "cup")).toBe("1 3/4");
		expect(toKitchenFraction(2.5, "tbsp")).toBe("2 1/2");
		expect(toKitchenFraction(1 + 1 / 3, "tasse", "fr")).toBe("1 1/3");
		expect(toKitchenFraction(0.5, "tsp")).toBe("1/2");
		expect(toKitchenFraction(1.875, "cups")).toBe("1 7/8");
		expect(toKitchenFraction(1.5, "lb")).toBe("1 1/2");
	});

	it("gives nothing when no common fraction is near, or for a whole number", () => {
		expect(toKitchenFraction(1.6, "cup")).toBeUndefined();
		expect(toKitchenFraction(2, "cup")).toBeUndefined();
	});

	it("gives nothing for a metric unit or a count: they keep decimals", () => {
		expect(toKitchenFraction(1.5, "kg")).toBeUndefined();
		expect(toKitchenFraction(1.25, "l")).toBeUndefined();
		expect(toKitchenFraction(2.5, "")).toBeUndefined();
		expect(toKitchenFraction(2.5, null)).toBeUndefined();
	});
});

describe("commonFraction", () => {
	it("is a fraction a cook reads, strictly between 0 and 1", () => {
		expect(commonFraction(0.25)).toBe("1/4");
		expect(commonFraction(2 / 3)).toBe("2/3");
		expect(commonFraction(0.3)).toBeUndefined();
		expect(commonFraction(0)).toBeUndefined();
		expect(commonFraction(1)).toBeUndefined();
	});
});

// #230: an amount is rounded to its size, not to a decimal of its unit:
// `0.15 kg` read `0.2 kg`, `0.02 kg` read `0 kg`.
describe("formatAmount", () => {
	for (const [value, en, fr] of [
		[0.15, "0.15", "0,15"],
		[0.02, "0.02", "0,02"],
		[0.0047, "0.0047", "0,0047"],
		[0.333, "0.33", "0,33"],
		[1.15, "1.15", "1,15"],
		[15.24, "15.2", "15,2"],
		[152.37, "152", "152"],
		[1234.5, "1235", "1235"],
		[0, "0", "0"],
	] as const) {
		it(`writes ${value} as ${en} (${fr} in French)`, () => {
			expect(formatAmount(value)).toBe(en);
			expect(formatAmount(value, "fr")).toBe(fr);
			expect(roundAmount(value)).toBe(Number(en));
		});
	}

	it("keeps 2 significant digits below 1, 3 from 1 upwards", () => {
		expect([0.5, 0.05, 0.005, 5, 50, 500].map(amountDecimals)).toEqual([
			2, 3, 4, 2, 1, 0,
		]);
	});
});

// #230: a stored quantity keeps 2 decimals, like round2, but never fewer
// than 2 significant digits, so a small amount is not stored as 0.
describe("roundQuantity", () => {
	for (const [value, stored] of [
		[1.234, 1.23],
		[152.375, 152.38],
		[0.333, 0.33],
		[0.05, 0.05],
		[0.0046875, 0.0047],
		[0.002, 0.002],
		[0, 0],
		[-0.0046875, -0.0047],
	] as const) {
		it(`stores ${value} as ${stored}`, () => {
			expect(roundQuantity(value)).toBe(stored);
		});
	}

	it("is round2 whenever 2 significant digits are left", () => {
		for (const value of [0.12345, 0.5, 3.14159, 1234.5678]) {
			expect(roundQuantity(value)).toBe(round2(value));
		}
	});
});
