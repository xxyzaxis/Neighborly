import { Admin } from "./admin";
import { Business } from "./business";
import { Common } from "./common";
import { Community } from "./community";
import { Events } from "./events";
import { Feed } from "./feed";
import { Inbox } from "./inbox";
import { Market } from "./market";
import { Platform } from "./platform";
import { Site } from "./site";
import { Staff } from "./staff";

export const Slovak: Record<string, string> = { ...Admin, ...Business, ...Community, ...Events, ...Feed, ...Inbox, ...Market, ...Platform, ...Site, ...Staff, ...Common };
