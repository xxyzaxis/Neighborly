"use client";

import { Printer } from "lucide-react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";

export function PrintButton() {
	const T = useT();
	return <Button Kind="primary" Icon={<Printer />} onClick={() => window.print()}>{T("Print")}</Button>;
}
