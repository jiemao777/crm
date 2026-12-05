"use client";

import {
	SALES_GUIDE_DEFAULT_FLOW,
	type SalesGuideLink,
} from "@crm/db/mail-sales-guide";
import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTRPC } from "@/lib/trpc/client";

export function SalesGuideLinks({
	value,
	onChange,
}: {
	value: SalesGuideLink[];
	onChange: (value: SalesGuideLink[]) => void;
}) {
	const [search, setSearch] = useState("");
	const trpc = useTRPC();
	const query = useQuery(trpc.mailLibrary.guideConfiguration.queryOptions());
	const flows = query.data?.flows ?? [SALES_GUIDE_DEFAULT_FLOW];
	return (
		<div className="grid gap-2">
			<span className="text-sm">销售环节</span>
			<div className="flex flex-wrap gap-1 rounded-md border p-2">
				{value.map((link) => (
					<Button
						key={link.stepId ?? `${link.stage}/${link.step}`}
						type="button"
						variant="secondary"
						size="xs"
						aria-label={`移除环节${link.step}`}
						onClick={() => onChange(value.filter((item) => item !== link))}
					>
						{link.step} ×
					</Button>
				))}
				<Popover>
					<PopoverTrigger asChild>
						<Button
							type="button"
							variant="ghost"
							size="xs"
							aria-label="选择销售环节"
						>
							{value.length ? "添加环节" : "请选择销售环节"}
						</Button>
					</PopoverTrigger>
					<PopoverContent align="start" className="w-80">
						<Input
							aria-label="搜索销售环节"
							value={search}
							onChange={(event) => setSearch(event.target.value)}
							placeholder="搜索流程、阶段或环节"
						/>
						{query.error ? <p role="alert">{query.error.message}</p> : null}
						<div className="max-h-72 overflow-y-auto">
							{flows.map((flow) => (
								<div key={flow.id}>
									<p className="my-2 text-xs font-medium">
										{flow.id === "standard" ? "默认 · " : ""}
										{flow.name}
									</p>
									{flow.stages.map((stage) => (
										<details
											key={stage.id}
											open={
												!!search ||
												stage.steps.some((step) =>
													value.some((link) => link.stepId === step.id),
												) ||
												undefined
											}
										>
											<summary className="cursor-pointer py-2 text-sm">
												{stage.name}
											</summary>
											{stage.steps
												.filter(
													(step) =>
														!search ||
														`${flow.name}${stage.name}${step.name}`.includes(
															search,
														),
												)
												.map((step) => {
													const checked = value.some(
														(item) => item.stepId === step.id,
													);
													return (
														<label
															key={step.id}
															className="flex items-center gap-2 py-1.5 pl-5 text-sm"
														>
															<input
																type="checkbox"
																checked={checked}
																onChange={() =>
																	onChange(
																		checked
																			? value.filter(
																					(item) => item.stepId !== step.id,
																				)
																			: [
																					...value,
																					{
																						flowId: flow.id,
																						stageId: stage.id,
																						stepId: step.id,
																						stage: stage.name,
																						step: step.name,
																					},
																				],
																	)
																}
															/>
															{step.name}
														</label>
													);
												})}
										</details>
									))}
								</div>
							))}
						</div>
					</PopoverContent>
				</Popover>
			</div>
			<p className="text-xs text-muted-foreground">
				可关联一个或多个环节。移除关联不会删除内容；未关联内容可在资料列表中管理。
			</p>
		</div>
	);
}
