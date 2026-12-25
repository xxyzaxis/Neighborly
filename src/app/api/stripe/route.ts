import { HandleWebhook } from "@/server/services/billing";

export async function POST(Request: Request) {
	const Outcome = await HandleWebhook(await Request.text(), Request.headers.get("stripe-signature"));
	return Response.json({ received: Outcome.Status === 200 }, { status: Outcome.Status });
}
