import type { ComponentProps, ReactNode } from "react";

export function WorkbenchList(props: ComponentProps<"ul">) {
	return (
		<ul data-slot="workbench-list" className="divide-y text-sm" {...props} />
	);
}

export function WorkbenchListItem({
	leading,
	title,
	description,
	details,
}: {
	leading?: ReactNode;
	title: ReactNode;
	description?: ReactNode;
	details?: ReactNode;
}) {
	return (
		<li
			data-slot="workbench-list-item"
			className="flex min-w-0 items-center gap-3 p-3"
		>
			{leading}
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<div className="truncate font-medium">{title}</div>
				{description ? (
					<div className="truncate text-xs text-muted-foreground">
						{description}
					</div>
				) : null}
			</div>
			{details ? (
				<div className="max-w-40 shrink-0 text-right text-xs text-muted-foreground">
					{details}
				</div>
			) : null}
		</li>
	);
}
