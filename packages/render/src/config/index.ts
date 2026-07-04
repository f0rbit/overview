import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { type DeepPartial, type Result, err, merge_deep, ok } from "@f0rbit/corpus";
import { type OverviewConfig, defaultConfig } from "@overview/core";

export type ConfigError =
	| { kind: "parse_error"; path: string; cause: string }
	| { kind: "write_error"; path: string; cause: string };

const CONFIG_DIR = join(homedir(), ".config", "overview");
const CONFIG_PATH = join(CONFIG_DIR, "config.json");

const expandTilde = (p: string): string => (p.startsWith("~/") ? join(homedir(), p.slice(2)) : p);

const isEnoent = (e: unknown): boolean =>
	e instanceof Error && "code" in e && (e as NodeJS.ErrnoException).code === "ENOENT";

export async function loadConfig(): Promise<Result<OverviewConfig, ConfigError>> {
	let raw: string;
	try {
		raw = await readFile(CONFIG_PATH, "utf-8");
	} catch (e) {
		if (isEnoent(e)) return ok(defaultConfig());
		return err({ kind: "parse_error", path: CONFIG_PATH, cause: String(e) });
	}

	try {
		const parsed = JSON.parse(raw) as DeepPartial<OverviewConfig>;
		const merged = merge_deep(
			defaultConfig() as unknown as Record<string, unknown>,
			parsed as unknown as Record<string, unknown>,
		) as unknown as OverviewConfig;
		return ok(merged);
	} catch (e) {
		return err({ kind: "parse_error", path: CONFIG_PATH, cause: `Invalid JSON: ${e}` });
	}
}

export async function writeDefaultConfig(): Promise<Result<void, ConfigError>> {
	try {
		await readFile(CONFIG_PATH, "utf-8");
		return ok(undefined);
	} catch (e) {
		if (!isEnoent(e)) return err({ kind: "write_error", path: CONFIG_PATH, cause: String(e) });
		await mkdir(CONFIG_DIR, { recursive: true });
		await writeFile(CONFIG_PATH, `${JSON.stringify(defaultConfig(), null, 2)}\n`, "utf-8");
		return ok(undefined);
	}
}

export interface CliArgs {
	dir?: string;
	depth?: number;
	sort?: "name" | "status" | "last-commit";
	filter?: "all" | "dirty" | "clean" | "ahead" | "behind";
}

export function parseCliArgs(argv: string[]): CliArgs {
	const args = argv.slice(2);
	const result: CliArgs = {};

	for (let i = 0; i < args.length; i++) {
		const flag = args[i];
		const next = args[i + 1];

		if ((flag === "--dir" || flag === "-d") && next) {
			result.dir = next;
			i++;
		} else if (flag === "--depth" && next) {
			result.depth = Number.parseInt(next, 10);
			i++;
		} else if (flag === "--sort" && next) {
			result.sort = next as CliArgs["sort"];
			i++;
		} else if (flag === "--filter" && next) {
			result.filter = next as CliArgs["filter"];
			i++;
		}
	}

	return result;
}

export function mergeCliArgs(config: OverviewConfig, args: CliArgs): OverviewConfig {
	const result = { ...config };

	if (args.depth !== undefined) result.depth = args.depth;
	if (args.sort !== undefined) result.sort = args.sort;
	if (args.filter !== undefined) result.filter = args.filter;

	return result;
}

/**
 * Resolve the directory to scan. Defaults to the current working directory;
 * `--dir X` overrides it (with `~` expansion and resolution to an absolute path).
 */
export function resolveScanRoot(args: CliArgs): string {
	if (args.dir !== undefined) return resolve(expandTilde(args.dir));
	return process.cwd();
}
