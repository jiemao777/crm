"use client";

import {
	Field,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@crm/ui/components/field";
import { cn } from "@crm/ui/lib/utils";
import type { ComponentProps, ReactNode } from "react";

export function FormLayout({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			data-slot="form-layout"
			className={cn(
				"@container/form-layout flex w-full min-w-0 max-w-5xl flex-col gap-5",
				className,
			)}
			{...props}
		/>
	);
}

export function FormSection({
	title,
	children,
	className,
	...props
}: Omit<ComponentProps<typeof FieldSet>, "title"> & { title: ReactNode }) {
	return (
		<FieldSet
			className={cn(
				"min-w-0 border-t pt-4 first:border-t-0 first:pt-0",
				className,
			)}
			{...props}
		>
			<FieldLegend>{title}</FieldLegend>
			{children}
		</FieldSet>
	);
}

export function FormGrid({
	className,
	...props
}: ComponentProps<typeof FieldGroup>) {
	return (
		<FieldGroup
			className={cn(
				"grid min-w-0 grid-cols-1 gap-x-6 gap-y-4 @xl/form-layout:grid-cols-2",
				className,
			)}
			{...props}
		/>
	);
}

export function FormField({
	span = "auto",
	width = "default",
	className,
	...props
}: ComponentProps<typeof Field> & {
	span?: "auto" | "full";
	width?: "default" | "short";
}) {
	return (
		<Field
			className={cn(
				"min-w-0",
				span === "full" && "col-span-full",
				width === "short" && "max-w-60",
				className,
			)}
			{...props}
		/>
	);
}

export function FormFieldLabel({
	required = false,
	children,
	...props
}: ComponentProps<typeof FieldLabel> & { required?: boolean }) {
	return (
		<FieldLabel {...props}>
			{required ? (
				<span aria-hidden="true" className="text-destructive">
					*
				</span>
			) : null}
			{children}
			{required ? <span className="sr-only">（必填）</span> : null}
		</FieldLabel>
	);
}

export function FormActions({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			data-slot="form-actions"
			className={cn(
				"flex flex-wrap items-center justify-end gap-2 border-t pt-4",
				className,
			)}
			{...props}
		/>
	);
}
