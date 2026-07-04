import { describe, expect, test } from "bun:test";
import { truncate } from "../../components/repo-list";

describe("truncate", () => {
	test("returns the string unchanged when it fits", () => {
		expect(truncate("hello", 10)).toBe("hello");
		expect(truncate("hello", 5)).toBe("hello");
	});

	test("clips with an ellipsis when too long", () => {
		expect(truncate("hello-world", 5)).toBe("hell…");
	});

	test("result never exceeds max width", () => {
		const out = truncate("a-very-long-repository-name", 8);
		expect(out.length).toBe(8);
		expect(out.endsWith("…")).toBe(true);
	});

	test("max of 1 yields a lone ellipsis", () => {
		expect(truncate("anything", 1)).toBe("…");
	});

	test("non-positive width yields empty string (renders nothing gracefully)", () => {
		expect(truncate("anything", 0)).toBe("");
		expect(truncate("anything", -3)).toBe("");
	});
});
