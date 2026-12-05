"use client";

import { useSyncExternalStore } from "react";
import WorkspaceLoading from "../loading";
import { Mailbox } from "./mailbox";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function MailboxClient() {
	const ready = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
	return ready ? <Mailbox /> : <WorkspaceLoading />;
}
