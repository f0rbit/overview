import solidPlugin from "@opentui/solid/bun-plugin";

// The `bun build --compile` CLI can't load the Solid plugin, so its binary had broken JSX.
const result = await Bun.build({
	entrypoints: ["packages/render/src/overview.tsx"],
	// A bunfig.toml in the user's cwd must not change how the binary starts.
	compile: { outfile: "overview", autoloadBunfig: false },
	plugins: [solidPlugin],
});

if (!result.success) {
	for (const log of result.logs) console.error(log);
	process.exit(1);
}
