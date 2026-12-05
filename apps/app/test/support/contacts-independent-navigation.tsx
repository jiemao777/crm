import type { AnchorHTMLAttributes } from "react";

export function useParams() {
	return { slug: "isolated" };
}
export function usePathname() {
	return "/isolated/contacts";
}
export function useRouter() {
	return {
		push: (url: string) => {
			location.href = url;
		},
		replace: (url: string) => {
			location.replace(url);
		},
		refresh: () => location.reload(),
		prefetch: async () => undefined,
	};
}
export default function Link(props: AnchorHTMLAttributes<HTMLAnchorElement>) {
	return <a {...props} />;
}
export function AgentPanel() {
	return <div>Agent disabled in contact fixture</div>;
}
