import type { RepoNode } from "@overview/core";

const DELIMS = new Set(["-", "_", ".", "/"]);
const MIN_PREFIX = 3;

const isUpper = (c: string): boolean => c >= "A" && c <= "Z";
const isLower = (c: string): boolean => c >= "a" && c <= "z";

/** Character-level longest common prefix of a list of strings. */
export function commonPrefix(names: string[]): string {
	if (names.length < 2) return "";
	let lcp = names[0] ?? "";
	for (const n of names.slice(1)) {
		let i = 0;
		while (i < lcp.length && i < n.length && lcp[i] === n[i]) i++;
		lcp = lcp.slice(0, i);
		if (!lcp) return "";
	}
	return lcp;
}

/**
 * Longest common prefix of `names`, trimmed back to a word boundary so it never
 * cuts mid-word. Boundaries are: a delimiter (-_./), a camelCase hump
 * (lower/digit → Upper), or an acronym→Word transition (Upper → Upper followed
 * by lower, e.g. "HWMS|Inspector"). Returns "" if no clean prefix of at least
 * MIN_PREFIX chars exists.
 */
export function boundaryPrefix(names: string[]): string {
	const lcp = commonPrefix(names);
	if (lcp.length < MIN_PREFIX) return "";
	const sample = names[0] ?? "";

	let best = 0;
	for (let i = 1; i <= lcp.length; i++) {
		const prev = sample[i - 1] ?? "";
		const cur = sample[i]; // undefined when i === sample.length
		let boundary = false;
		if (cur === undefined)
			boundary = true; // end of the sample: the whole name is a shared prefix
		else if (DELIMS.has(prev)) boundary = true;
		else if (isUpper(cur) && !isUpper(prev)) boundary = true;
		else if (isUpper(cur) && isUpper(prev) && isLower(sample[i + 1] ?? "")) boundary = true;
		if (boundary) best = i;
	}

	let prefix = sample.slice(0, best);
	while (prefix.length && DELIMS.has(prefix[prefix.length - 1] ?? "")) prefix = prefix.slice(0, -1);
	return prefix.length >= MIN_PREFIX ? prefix : "";
}

/** Strip `prefix` (plus any leading delimiter) from `name`; keep original if that empties it. */
export function stripPrefix(name: string, prefix: string): string {
	if (!prefix || !name.startsWith(prefix)) return name;
	let rest = name.slice(prefix.length);
	while (rest.length && DELIMS.has(rest[0] ?? "")) rest = rest.slice(1);
	return rest || name;
}

/**
 * Compute display-name overrides for a repo tree, keyed by node path. For each
 * directory whose leaf children share a boundary-aligned common prefix, the
 * folder gets a `/{prefix}` suffix and each such child has the prefix stripped.
 * Nodes with no override are absent from the map (callers fall back to node.name).
 */
export function computeDisplayNames(repos: RepoNode[]): Map<string, string> {
	const out = new Map<string, string>();

	const visit = (nodes: RepoNode[]): void => {
		for (const node of nodes) {
			if (node.type !== "directory") continue;

			const leaves = node.children.filter((c) => c.type !== "directory");
			if (leaves.length >= 2) {
				const prefix = boundaryPrefix(leaves.map((l) => l.name));
				if (prefix) {
					out.set(node.path, `${node.name}/${prefix}`);
					for (const leaf of leaves) out.set(leaf.path, stripPrefix(leaf.name, prefix));
				}
			}

			visit(node.children);
		}
	};

	visit(repos);
	return out;
}
