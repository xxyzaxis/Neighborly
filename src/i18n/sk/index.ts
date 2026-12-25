import { Admin } from "./admin";
import { Business } from "./business";
import { Common } from "./common";
import { Events } from "./events";
import { Feed } from "./feed";
import { Inbox } from "./inbox";
import { Market } from "./market";
import { Platform } from "./platform";
import { Site } from "./site";

export const Slovak: Record<string, string> = { ...Admin, ...Business, ...Events, ...Feed, ...Inbox, ...Market, ...Platform, ...Site, ...Common };
