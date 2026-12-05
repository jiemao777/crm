import type { ComponentProps } from "react";

type RailIconProps = Omit<ComponentProps<"svg">, "children">;

function RailIcon({
	children,
	...props
}: RailIconProps & { children: React.ReactNode }) {
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			viewBox="0 0 24 24"
			fill="currentColor"
			aria-hidden="true"
			focusable="false"
			{...props}
		>
			{children}
		</svg>
	);
}

export function WorkbenchRailIcon(props: RailIconProps) {
	return (
		<RailIcon {...props}>
			<path
				fillRule="evenodd"
				d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 10v4h2.2v-4H7Zm3.9-4v8h2.2V9h-2.2Zm3.9-2v10H17V7h-2.2Z"
			/>
		</RailIcon>
	);
}

export function MailRailIcon(props: RailIconProps) {
	return (
		<RailIcon {...props}>
			<path d="M3.4 5h17.2a1.4 1.4 0 0 1 1.2.7L12 11.6 2.2 5.7A1.4 1.4 0 0 1 3.4 5Z" />
			<path d="M2 7.9l10 6 10-6v9.7A1.4 1.4 0 0 1 20.6 19H3.4A1.4 1.4 0 0 1 2 17.6V7.9Z" />
		</RailIcon>
	);
}

export function CustomersRailIcon(props: RailIconProps) {
	return (
		<RailIcon {...props}>
			<circle cx="9" cy="7.5" r="3.5" />
			<path d="M2 19.5a7 7 0 0 1 14 0V20H2v-.5Z" />
			<circle cx="17" cy="8.5" r="2.6" />
			<path d="M16.2 13.1A5.6 5.6 0 0 1 22 18.7V20h-4.4v-.5a8.4 8.4 0 0 0-1.4-6.4Z" />
		</RailIcon>
	);
}

export function ContactsRailIcon(props: RailIconProps) {
	return (
		<RailIcon {...props}>
			<circle cx="12" cy="7.5" r="4" />
			<path d="M4 20a8 8 0 0 1 16 0v1H4v-1Z" />
		</RailIcon>
	);
}

export function InquiriesRailIcon(props: RailIconProps) {
	return (
		<RailIcon {...props}>
			<path
				fillRule="evenodd"
				d="M6 2h8.2L20 7.8V21a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm2 9v1.8h8V11H8Zm0 4v1.8h8V15H8Zm0-8v1.8h4.5V7H8Z"
			/>
		</RailIcon>
	);
}

export function ProductsRailIcon(props: RailIconProps) {
	return (
		<RailIcon {...props}>
			<path d="M12 2.4l8.2 4.5L12 11.4 3.8 6.9 12 2.4Z" />
			<path d="M3 8.6l8.1 4.5v9L3 17.6v-9Z" />
			<path d="M21 8.6v9l-8.1 4.5v-9L21 8.6Z" />
		</RailIcon>
	);
}

export function SuppliersRailIcon(props: RailIconProps) {
	return (
		<RailIcon {...props}>
			<path d="M2 6a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v9H2V6Z" />
			<path d="M16 9h3.2a1 1 0 0 1 .8.4l1.8 2.4a1 1 0 0 1 .2.6V15h-6V9Z" />
			<path d="M2 16h20v1a1 1 0 0 1-1 1h-1.2a2.8 2.8 0 0 0-5.6 0H9.8a2.8 2.8 0 0 0-5.6 0H3a1 1 0 0 1-1-1v-1Z" />
			<circle cx="7" cy="18.5" r="1.8" />
			<circle cx="17" cy="18.5" r="1.8" />
		</RailIcon>
	);
}

export function SettingsRailIcon(props: RailIconProps) {
	return (
		<RailIcon {...props}>
			<path
				fillRule="evenodd"
				d="M13.7 2l.5 2.6a7.8 7.8 0 0 1 2 1.2l2.5-.9 1.7 3-2 1.7a8 8 0 0 1 0 2.4l2 1.7-1.7 3-2.5-.9a7.8 7.8 0 0 1-2 1.2l-.5 2.6h-3.4l-.5-2.6a7.8 7.8 0 0 1-2-1.2l-2.5.9-1.7-3 2-1.7a8 8 0 0 1 0-2.4l-2-1.7 1.7-3 2.5.9a7.8 7.8 0 0 1 2-1.2l.5-2.6h3.4ZM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z"
			/>
		</RailIcon>
	);
}
