"use client";

import { Button } from "@crm/ui/components/button";
import { useCloseLabel } from "@crm/ui/components/close-label";
import { cn } from "@crm/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import { XIcon } from "lucide-react";
import { Dialog as SheetPrimitive } from "radix-ui";
import type * as React from "react";
import "./customer-form.css";

const sheetContentVariants = cva(
	"fixed z-50 flex flex-col bg-popover bg-clip-padding text-xs/relaxed text-popover-foreground shadow-lg duration-300 ease-out data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-open:animate-in data-[side=bottom]:data-open:slide-in-from-bottom-full data-[side=left]:data-open:slide-in-from-left-full data-[side=right]:data-open:slide-in-from-right-full data-[side=top]:data-open:slide-in-from-top-full data-closed:animate-out data-[side=bottom]:data-closed:slide-out-to-bottom-full data-[side=left]:data-closed:slide-out-to-left-full data-[side=right]:data-closed:slide-out-to-right-full data-[side=top]:data-closed:slide-out-to-top-full",
	{
		variants: {
			size: {
				"mail-contacts":
					"data-[side=left]:w-full data-[side=right]:w-full data-[side=left]:sm:max-w-[62.5rem] data-[side=right]:sm:max-w-[62.5rem]",
				"customer-create":
					"data-[side=left]:w-full data-[side=right]:w-full data-[side=left]:sm:max-w-[52.5rem] data-[side=right]:sm:max-w-[52.5rem]",
				customer:
					"data-[side=left]:w-full data-[side=right]:w-full data-[side=left]:sm:max-w-[37.5rem] data-[side=right]:sm:max-w-[37.5rem]",
				workspace:
					"data-[side=left]:w-full data-[side=right]:w-full data-[side=left]:sm:max-w-7xl data-[side=right]:sm:max-w-7xl data-[side=left]:lg:w-[90vw] data-[side=right]:lg:w-[90vw]",
				sm: "data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm",
				lg: "data-[side=left]:sm:max-w-3xl data-[side=right]:sm:max-w-3xl",
				xl: "data-[side=left]:sm:max-w-4xl data-[side=right]:sm:max-w-4xl",
				"2xl":
					"data-[side=left]:sm:max-w-5xl data-[side=right]:sm:max-w-5xl data-[side=left]:lg:w-[68vw] data-[side=right]:lg:w-[68vw]",
			},
		},
		defaultVariants: {
			size: "sm",
		},
	},
);

export type SheetSize = NonNullable<
	VariantProps<typeof sheetContentVariants>["size"]
>;

function Sheet({ ...props }: React.ComponentProps<typeof SheetPrimitive.Root>) {
	return <SheetPrimitive.Root data-slot="sheet" {...props} />;
}

function SheetTrigger({
	...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
	return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({
	...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
	return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({
	...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
	return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetOverlay({
	className,
	...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
	return (
		<SheetPrimitive.Overlay
			data-slot="sheet-overlay"
			className={cn(
				"fixed inset-0 z-50 bg-overlay text-xs/relaxed duration-300 ease-out supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
				className,
			)}
			{...props}
		/>
	);
}

function SheetContent({
	className,
	children,
	side = "right",
	size,
	showCloseButton = true,
	closeLabel,
	surface = "default",
	...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
	side?: "top" | "right" | "bottom" | "left";
	size?: SheetSize;
	showCloseButton?: boolean;
	closeLabel?: string;
	surface?: "default" | "customer";
}) {
	const defaultCloseLabel = useCloseLabel();
	return (
		<SheetPortal>
			<SheetOverlay data-surface={surface} />
			<SheetPrimitive.Content
				data-slot="sheet-content"
				data-side={side}
				data-surface={surface}
				className={cn(sheetContentVariants({ size }), className)}
				{...props}
			>
				{children}
				{showCloseButton && (
					<SheetPrimitive.Close data-slot="sheet-close" asChild>
						<Button
							variant="ghost"
							className="absolute top-3 right-3"
							size="icon-sm"
						>
							<XIcon />
							<span className="sr-only">{closeLabel ?? defaultCloseLabel}</span>
						</Button>
					</SheetPrimitive.Close>
				)}
			</SheetPrimitive.Content>
		</SheetPortal>
	);
}

function SheetBody({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sheet-body"
			className={cn("min-h-0 flex-1 overflow-y-auto px-6 py-4", className)}
			{...props}
		/>
	);
}

function SheetHeader({
	className,
	expanded = false,
	...props
}: React.ComponentProps<"div"> & { expanded?: boolean }) {
	return (
		<div
			data-slot="sheet-header"
			className={cn(
				"flex flex-col justify-center gap-0.5 border-b border-surface-divider px-5",
				expanded ? "h-auto shrink-0 py-3" : "h-14 py-0",
				className,
			)}
			{...props}
		/>
	);
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sheet-footer"
			className={cn(
				"mt-auto flex flex-col gap-2 border-t border-surface-divider px-6 py-[15.5px]",
				className,
			)}
			{...props}
		/>
	);
}

const sheetTitleVariants = cva("font-heading font-medium text-foreground", {
	variants: {
		size: {
			default: "text-base font-medium",
			lg: "text-lg leading-tight tracking-tight",
		},
	},
	defaultVariants: {
		size: "default",
	},
});

function SheetTitle({
	className,
	size,
	...props
}: React.ComponentProps<typeof SheetPrimitive.Title> &
	VariantProps<typeof sheetTitleVariants>) {
	return (
		<SheetPrimitive.Title
			data-slot="sheet-title"
			className={cn(sheetTitleVariants({ size }), className)}
			{...props}
		/>
	);
}

function SheetDescription({
	className,
	...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
	return (
		<SheetPrimitive.Description
			data-slot="sheet-description"
			className={cn("text-xs/relaxed text-muted-foreground", className)}
			{...props}
		/>
	);
}

export {
	Sheet,
	SheetBody,
	SheetClose,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
	sheetContentVariants,
};
