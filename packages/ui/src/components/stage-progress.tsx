"use client";

import { cn } from "@crm/ui/lib/utils";
import { Check } from "lucide-react";

export function StageProgress({
	steps,
	currentIndex,
	disabled,
	onSelect,
}: {
	steps: { value: string; label: string; terminal?: boolean }[];
	currentIndex: number;
	disabled?: boolean;
	onSelect: (value: string) => void;
}) {
	return (
		<div className="@container/stage-progress">
			<ol
				aria-label="询盘阶段"
				className="grid grid-cols-3 gap-x-2 gap-y-3 @2xl/stage-progress:grid-cols-9"
			>
				{steps.map((step, index) => {
					const current = index === currentIndex;
					const complete =
						!steps[currentIndex]?.terminal && index < currentIndex;
					return (
						<li key={step.value} className="min-w-0">
							<button
								type="button"
								aria-current={current ? "step" : undefined}
								aria-label={`${step.label}${current ? "，当前阶段" : complete ? "，已完成" : ""}`}
								disabled={disabled || step.terminal}
								onClick={() => onSelect(step.value)}
								className={cn(
									"flex w-full min-w-0 flex-col items-start gap-2 border-t-2 pt-2 text-left text-xs/5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
									current
										? "border-primary font-semibold text-primary"
										: complete
											? "border-primary/40 text-foreground"
											: "border-border text-muted-foreground",
									!disabled &&
										!step.terminal &&
										"hover:border-primary hover:text-primary",
								)}
							>
								<span
									aria-hidden="true"
									className={cn(
										"flex size-5 items-center justify-center rounded-full text-xs",
										current
											? "bg-primary text-primary-foreground"
											: complete
												? "bg-primary/10 text-primary"
												: "bg-muted text-muted-foreground",
									)}
								>
									{complete ? <Check className="size-3" /> : index + 1}
								</span>
								<span className="break-words">{step.label}</span>
							</button>
						</li>
					);
				})}
			</ol>
		</div>
	);
}
