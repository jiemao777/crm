import type * as React from "react";

const Logo = (props: React.SVGProps<SVGSVGElement>) => (
	<svg
		xmlns="http://www.w3.org/2000/svg"
		width={512}
		height={512}
		viewBox="0 0 64 64"
		fill="none"
		{...props}
		role="img"
		aria-label="PANGOO"
	>
		<path
			d="M18 52V12h18c10 0 16 6 16 15s-6 15-16 15h-8v10H18Zm10-20h8c4 0 6-2 6-5s-2-5-6-5h-8v10Z"
			fill="currentColor"
		/>
	</svg>
);
export default Logo;
