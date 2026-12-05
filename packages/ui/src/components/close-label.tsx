"use client";

import { createContext, type ReactNode, useContext } from "react";

const CloseLabelContext = createContext("Close");

function CloseLabelProvider({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	return (
		<CloseLabelContext.Provider value={label}>
			{children}
		</CloseLabelContext.Provider>
	);
}

function useCloseLabel() {
	return useContext(CloseLabelContext);
}

export { CloseLabelProvider, useCloseLabel };
