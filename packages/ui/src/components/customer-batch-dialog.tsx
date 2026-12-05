"use client";

import type { ComponentProps } from "react";
import { Button } from "./button";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { DialogContent } from "./dialog";
import "./customer-batch-dialog.css";

export function CustomerBatchDialogContent({ kind, ...props }: ComponentProps<typeof DialogContent> & { kind: "tags" | "groups" | "fields" | "follow-up" | "ownership" | "pool-release" }) {
 return <DialogContent {...props} surface="customer" size="wide" data-customer-batch={kind} />;
}

export function CustomerBatchDialogBody(props: ComponentProps<"div">) {
 return <div data-slot="customer-batch-body" {...props} />;
}

export function CustomerBatchOption({ label, children }: { label: string; children: React.ReactNode }) {
 return <Popover><PopoverTrigger asChild><Button variant="ghost" size="sm">{label}</Button></PopoverTrigger><PopoverContent align="start" data-slot="customer-followup-options" aria-label={label}>{children}</PopoverContent></Popover>;
}
