import type { RepoStatus } from "@overview/core";
import { For } from "solid-js";
import { theme } from "../theme";

interface StatusBadgeProps {
	status: RepoStatus | null;
}

interface BadgePart {
	text: string;
	color: string;
}

function buildBadgeParts(status: RepoStatus): BadgePart[] {
	const parts: BadgePart[] = [];

	if (status.ocn_status) {
		switch (status.ocn_status.status) {
			case "busy":
				parts.push({ text: "*", color: theme.yellow });
				break;
			case "prompting":
				parts.push({ text: ">", color: theme.magenta });
				break;
			case "error":
				parts.push({ text: "!", color: theme.red });
				break;
		}
	}

	if (status.health === "conflict") {
		parts.push({ text: "!", color: theme.status.conflict });
	} else if (status.health === "clean" && status.modified_count === 0 && status.untracked_count === 0) {
		parts.push({ text: "✓", color: theme.status.clean });
	} else {
		if (status.modified_count > 0) {
			parts.push({ text: `~${status.modified_count}`, color: theme.status.modified });
		}

		if (status.untracked_count > 0 && status.modified_count === 0 && status.ahead === 0 && status.behind === 0) {
			parts.push({ text: "?", color: theme.status.untracked });
		}

		if (status.ahead > 0) {
			parts.push({ text: `↑${status.ahead}`, color: theme.status.ahead });
		}

		if (status.behind > 0) {
			parts.push({ text: `↓${status.behind}`, color: theme.status.behind });
		}
	}

	return parts;
}

function partsFor(status: RepoStatus | null): BadgePart[] {
	if (!status) return [{ text: "…", color: theme.fg_dim }];
	return buildBadgeParts(status);
}

/** Display width (in cells) of the rendered badge, used for label truncation. */
export function badgeWidth(status: RepoStatus | null): number {
	return partsFor(status).reduce((n, p) => n + p.text.length, 0);
}

export function StatusBadge(props: StatusBadgeProps) {
	const parts = () => partsFor(props.status);

	return (
		<box flexDirection="row">
			<For each={parts()}>{(p) => <text fg={p.color} content={p.text} />}</For>
		</box>
	);
}
