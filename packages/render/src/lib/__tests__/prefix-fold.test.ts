import { describe, expect, test } from "bun:test";
import type { RepoNode } from "@overview/core";
import { boundaryPrefix, commonPrefix, computeDisplayNames, stripPrefix } from "../prefix-fold";

// ── commonPrefix ────────────────────────────────────────────────────────────

describe("commonPrefix", () => {
	test("returns char-level LCP", () => {
		expect(commonPrefix(["FooBar", "FooBaz"])).toBe("FooBa");
	});
	test("empty for a single name", () => {
		expect(commonPrefix(["Foo"])).toBe("");
	});
	test("empty when nothing shared", () => {
		expect(commonPrefix(["Foo", "Bar"])).toBe("");
	});
});

// ── boundaryPrefix ──────────────────────────────────────────────────────────

describe("boundaryPrefix", () => {
	test("cuts CamelCase family at the hump before the divergent word", () => {
		expect(boundaryPrefix(["HWMSInspector", "HWMSInspectorModel", "HWMSInspectorEventTypescriptClient"])).toBe(
			"HWMSInspector",
		);
	});

	test("extends the prefix to the deepest shared word", () => {
		expect(boundaryPrefix(["HWMSInspectorEventTypescriptClient", "HWMSInspectorEventJavaClient"])).toBe(
			"HWMSInspectorEvent",
		);
	});

	test("never cuts mid-word (FooBar/FooBaz has no clean boundary)", () => {
		// LCP is "FooBa" which is mid-word; the only clean boundary is "Foo".
		expect(boundaryPrefix(["FooBar", "FooBaz"])).toBe("Foo");
	});

	test("handles delimiter-separated names", () => {
		expect(boundaryPrefix(["my-service-api", "my-service-worker"])).toBe("my-service");
	});

	test("returns empty when common prefix is too short", () => {
		expect(boundaryPrefix(["ab-one", "ab-two"])).toBe("");
	});

	test("returns empty when there is no shared prefix", () => {
		expect(boundaryPrefix(["Alpha", "Beta"])).toBe("");
	});
});

// ── stripPrefix ─────────────────────────────────────────────────────────────

describe("stripPrefix", () => {
	test("strips the prefix", () => {
		expect(stripPrefix("HWMSInspectorEventClient", "HWMSInspector")).toBe("EventClient");
	});
	test("strips a leading delimiter left behind", () => {
		expect(stripPrefix("my-service-api", "my-service")).toBe("api");
	});
	test("keeps the original when stripping would empty it", () => {
		expect(stripPrefix("HWMSInspector", "HWMSInspector")).toBe("HWMSInspector");
	});
	test("leaves non-matching names untouched", () => {
		expect(stripPrefix("Other", "HWMSInspector")).toBe("Other");
	});
});

// ── computeDisplayNames ─────────────────────────────────────────────────────

function dir(name: string, path: string, children: RepoNode[]): RepoNode {
	return { name, path, type: "directory", status: null, worktrees: [], children, depth: 0, expanded: true };
}
function repo(name: string, path: string): RepoNode {
	return { name, path, type: "repo", status: null, worktrees: [], children: [], depth: 1, expanded: false };
}

describe("computeDisplayNames", () => {
	test("folds a src dir of prefixed packages", () => {
		const tree = [
			dir("src", "/ws/src", [
				repo("HWMSInspector", "/ws/src/HWMSInspector"),
				repo("HWMSInspectorModel", "/ws/src/HWMSInspectorModel"),
				repo("HWMSInspectorEventTypescriptClient", "/ws/src/HWMSInspectorEventTypescriptClient"),
			]),
		];
		const names = computeDisplayNames(tree);
		expect(names.get("/ws/src")).toBe("src/HWMSInspector");
		expect(names.get("/ws/src/HWMSInspectorModel")).toBe("Model");
		expect(names.get("/ws/src/HWMSInspectorEventTypescriptClient")).toBe("EventTypescriptClient");
		// the package that IS the prefix keeps its full name
		expect(names.get("/ws/src/HWMSInspector")).toBe("HWMSInspector");
	});

	test("no folding when fewer than two leaves or no shared prefix", () => {
		const tree = [
			dir("src", "/ws/src", [repo("OnlyOne", "/ws/src/OnlyOne")]),
			dir("other", "/ws/other", [repo("Alpha", "/ws/other/Alpha"), repo("Beta", "/ws/other/Beta")]),
		];
		const names = computeDisplayNames(tree);
		expect(names.size).toBe(0);
	});

	test("recurses into nested directories", () => {
		const tree = [
			dir("root", "/ws", [
				dir("src", "/ws/src", [
					repo("my-service-api", "/ws/src/my-service-api"),
					repo("my-service-worker", "/ws/src/my-service-worker"),
				]),
			]),
		];
		const names = computeDisplayNames(tree);
		expect(names.get("/ws/src")).toBe("src/my-service");
		expect(names.get("/ws/src/my-service-api")).toBe("api");
		expect(names.get("/ws/src/my-service-worker")).toBe("worker");
	});
});
