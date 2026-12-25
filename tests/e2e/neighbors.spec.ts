import { Choose, ExpectMissing, Open, Send, WritePost, expect, test } from "./support";

test("a post is written, discussed, edited, and deleted", async ({ Town }) => {
	const Author = await Town.Person("Adam Autor");
	const Neighbor = await Town.Person("Beata Suseda");
	const Home = await Town.Community("Jarná", [[Author, "owner"], [Neighbor, "member"]]);
	const Post = await WritePost(Author, Home, "Courtyard gate", "The gate closes at ten.");

	const { Page } = Neighbor;
	await Open(Page, `/c/${Home.Slug}`);
	await Page.getByRole("link", { name: "Courtyard gate" }).click();
	await expect(Page.getByText("No comments yet.")).toBeVisible();
	await Page.getByLabel("Write a comment").fill("Thank you for teling us.");
	await Page.getByRole("button", { name: "Add a comment" }).click();
	const Discussion = Page.getByRole("region", { name: "Discussion" });
	await expect(Discussion.getByRole("heading", { name: "1 comment" })).toBeVisible();
	await Choose(Discussion, "Options for this comment", "Edit");
	await Discussion.getByLabel("Edit comment").fill("Thank you for telling us.");
	await Discussion.getByRole("button", { name: "Save" }).click();
	await expect(Discussion.getByText("Thank you for telling us.")).toBeVisible();
	await expect(Discussion.getByText("(edited)")).toBeVisible();

	await Open(Author.Page, Post);
	await expect(Author.Page.getByRole("region", { name: "Discussion" }).getByText("Thank you for telling us.")).toBeVisible();
	await Choose(Author.Page.getByRole("article"), "More options", "Edit");
	await expect(Author.Page.getByRole("heading", { name: "Edit post" })).toBeVisible();
	await Author.Page.getByLabel("Text", { exact: true }).fill("The gate closes at eleven.");
	await Send(Author.Page, "Save changes");
	await expect(Author.Page).toHaveURL(new RegExp(`${Post}$`));
	await expect(Author.Page.getByText("The gate closes at eleven.")).toBeVisible();

	await Open(Page, Post);
	await expect(Page.getByText("The gate closes at eleven.")).toBeVisible();
	await Choose(Discussion, "Options for this comment", "Delete");
	await expect(Page.getByText("Thank you for telling us.")).toBeHidden();

	await Choose(Author.Page.getByRole("article"), "More options", "Delete");
	await expect(Author.Page).toHaveURL(/\/home$/);
	await ExpectMissing(Page, Post);
});

test("the first press on Publish right after typing publishes the post", async ({ Town }, Info) => {
	test.fail(Info.project.name === "phone", "The bottom bar returns when the text field loses focus, Publish moves up under the finger, and the press is lost.");
	const { Page, ...Author } = await Town.Person("Adam Autor");
	const Home = await Town.Community("Rýchla", [[{ Page, ...Author }, "owner"]]);
	await Open(Page, `/create?community=${Home.Id}`);
	await Page.getByLabel("Text", { exact: true }).fill("Hello from the ground floor.");
	const Publish = Page.getByRole("button", { name: "Publish", exact: true });
	await (Info.project.name === "phone" ? Publish.tap() : Publish.click());
	await expect(Page).toHaveURL(/\/p\//, { timeout: 5000 });
});

test("a full event keeps a waitlist and moves people up", async ({ Town }) => {
	const Host = await Town.Person("Hugo Hostiteľ");
	const First = await Town.Person("Filip Prvý");
	const Second = await Town.Person("Dana Druhá");
	const Home = await Town.Community("Letná", [[Host, "owner"], [First, "member"], [Second, "member"]]);
	const { Page } = Host;
	await Open(Page, `/events/new?community=${Home.Id}`);
	await Page.getByLabel("Title").fill("Board games in the hall");
	await Page.getByLabel("Date").fill(new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10));
	await Page.getByLabel("Starts").fill("18:00");
	await Page.getByLabel("Ends", { exact: true }).fill("20:00");
	await Page.getByLabel("Place", { exact: true }).fill("Ground floor hall");
	await Page.getByRole("switch", { name: "Limit the number of places" }).click();
	await Page.getByLabel("Places", { exact: true }).fill("2");
	await Page.getByRole("button", { name: "Publish event" }).click();
	await expect(Page.getByRole("heading", { name: "Board games in the hall", level: 1 })).toBeVisible();
	const Event = new URL(Page.url()).pathname;

	await Open(First.Page, Event);
	await First.Page.getByRole("button", { name: "Going", exact: true }).click();
	await expect(First.Page.getByRole("heading", { name: "You are going" })).toBeVisible();
	await expect(First.Page.getByText("No places left")).toBeVisible();

	await Open(Second.Page, Event);
	await expect(Second.Page.getByRole("heading", { name: "This event is full" })).toBeVisible();
	await Second.Page.getByRole("button", { name: "Join the waitlist" }).click();
	await expect(Second.Page.getByRole("heading", { name: "You are number 1 on the waitlist" })).toBeVisible();

	await First.Page.getByRole("button", { name: "Can't go" }).click();
	await expect(First.Page.getByRole("heading", { name: "You are not going" })).toBeVisible();
	await expect(First.Page.getByRole("group", { name: "Your answer" })).toHaveAttribute("aria-busy", "false");
	await Open(Second.Page, Event);
	await expect(Second.Page.getByRole("heading", { name: "You are going" })).toBeVisible();
});

test("a listing leads to a conversation and is marked as sold", async ({ Town }) => {
	const Seller = await Town.Person("Sára Predáva");
	const Buyer = await Town.Person("Boris Kupuje");
	const Home = await Town.Community("Trhová", [[Seller, "owner"], [Buyer, "member"]]);
	await Open(Seller.Page, `/market/new?community=${Home.Id}`);
	await Seller.Page.getByLabel("Title").fill("Oak bookshelf");
	await Seller.Page.getByRole("textbox", { name: "Price" }).fill("35");
	await Seller.Page.getByLabel("Category").selectOption({ label: "Furniture" });
	await Seller.Page.getByRole("button", { name: "Publish listing" }).click();
	await expect(Seller.Page.getByRole("heading", { name: "Oak bookshelf", level: 1 })).toBeVisible();
	const Listing = new URL(Seller.Page.url()).pathname;

	await Open(Buyer.Page, Listing);
	await expect(Buyer.Page.getByText("€35")).toBeVisible();
	await Buyer.Page.getByRole("button", { name: "Message the seller" }).click();
	await expect(Buyer.Page.getByLabel("Your message")).toHaveValue("Hello, is Oak bookshelf still available?");
	await Buyer.Page.getByRole("dialog").getByRole("button", { name: "Send" }).click();
	const BuyerLog = Buyer.Page.getByRole("log", { name: "Conversation with Sára Predáva" });
	await expect(BuyerLog.getByText("Hello, is Oak bookshelf still available?")).toBeVisible();

	await Open(Seller.Page, "/messages");
	await Seller.Page.getByRole("link", { name: /Boris Kupuje/ }).click();
	await Seller.Page.getByLabel("Message to Boris Kupuje").fill("Yes, come by at six.");
	await Seller.Page.getByRole("button", { name: "Send" }).click();
	await expect(BuyerLog.getByText("Yes, come by at six.")).toBeVisible();

	await Open(Seller.Page, Listing);
	await Seller.Page.getByRole("radio", { name: "Sold" }).click();
	await expect(Seller.Page.getByRole("radio", { name: "Sold" })).toBeChecked();
	await Open(Buyer.Page, Listing);
	await expect(Buyer.Page.getByText("No longer available")).toBeVisible();
	await expect(Buyer.Page.getByRole("button", { name: "Message the seller" })).toBeHidden();
});

test("a request for help ends with a public thank you", async ({ Town }) => {
	const Asker = await Town.Person("Alena Prosí");
	const Helper = await Town.Person("Pavol Pomáha");
	const Home = await Town.Community("Dobrá", [[Asker, "owner"], [Helper, "member"]]);
	await Open(Asker.Page, `/help/new?community=${Home.Id}`);
	await Asker.Page.getByRole("radio", { name: /I could use a hand/ }).click();
	await Asker.Page.getByLabel("What do you need a hand with?").fill("Carrying a wardrobe upstairs");
	await Asker.Page.getByRole("radiogroup", { name: "What kind of help?" }).getByRole("radio").first().click();
	await Asker.Page.getByRole("button", { name: "Ask neighbors" }).click();
	await expect(Asker.Page.getByRole("heading", { name: "Carrying a wardrobe upstairs", level: 1 })).toBeVisible();
	const Request = new URL(Asker.Page.url()).pathname;

	await Open(Helper.Page, Request);
	await Helper.Page.getByLabel("Can you lend a hand?").fill("I am free on Saturday.");
	await Helper.Page.getByRole("button", { name: "I can help" }).click();
	await expect(Helper.Page.getByText("Your answer")).toBeVisible();

	await Open(Asker.Page, Request);
	await expect(Asker.Page.getByText("I am free on Saturday.")).toBeVisible();
	await Asker.Page.getByRole("button", { name: "Yes, please" }).click();
	await expect(Asker.Page.getByText("Pavol Pomáha is helping you")).toBeVisible();
	await Asker.Page.getByRole("button", { name: "It is done" }).click();
	const Thanks = Asker.Page.getByRole("dialog", { name: "Say thank you to Pavol Pomáha" });
	await Thanks.getByLabel(/A thank-you note/).fill("You saved my back.");
	await Thanks.getByRole("button", { name: "It is done" }).click();
	await expect(Asker.Page.getByText("Done, with help from Pavol Pomáha.")).toBeVisible();

	await Open(Helper.Page, Request);
	await expect(Helper.Page.getByText("You saved my back.")).toBeVisible();
});
