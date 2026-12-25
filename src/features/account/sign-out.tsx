"use client";

import { LogOut } from "lucide-react";

import { useT } from "@/i18n/client";
import { SignOut } from "@/lib/auth-client";
import { Button } from "@/ui/button";

export function SignOutButton() {
	const T = useT();
	return <Button className="mt-8" Icon={<LogOut />} onClick={() => SignOut()}>{T("Sign out")}</Button>;
}
