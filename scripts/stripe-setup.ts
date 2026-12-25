import "./env";

import Stripe from "stripe";

import { SetUpCatalog } from "@/server/services/billing";

const Key = process.env.STRIPE_SECRET_KEY;
if (!Key) throw new Error("Set STRIPE_SECRET_KEY first. Use a test key while trying things out.");
for (const Line of await SetUpCatalog(new Stripe(Key))) console.log(Line);
process.exit(0);
