import { basename } from "node:path";

import { app } from "electron";

import type { Arguments } from "./setup.js";
import { WriteAtomic } from "./store.js";

let IsReported = false;

export function ReportHealth(Given: Arguments, State: "Ready" | "HandedOver") {
	if (IsReported || !Given.Marker || !Given.Token || basename(Given.Marker) !== `${Given.Token}.json`) return;
	IsReported = true;
	try {
		WriteAtomic(Given.Marker, { Token: Given.Token, State, Version: app.getVersion() });
	} catch (Problem) {
		console.error(Problem);
	}
}
