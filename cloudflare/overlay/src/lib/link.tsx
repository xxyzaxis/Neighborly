"use client";

import NextLink from "next/link";
import type { ComponentProps } from "react";

export default function Link(Props: ComponentProps<typeof NextLink>) {
	return <NextLink prefetch={false} {...Props} />;
}
