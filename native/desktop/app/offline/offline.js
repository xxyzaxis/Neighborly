const Query = new URLSearchParams(location.search);
const Target = Query.get("to") ?? "";
const Again = document.getElementById("again");
if (Query.get("language") === "sk") {
	document.documentElement.lang = "sk";
	document.getElementById("title").textContent = "Nedarí sa spojiť s Neighborly";
	document.getElementById("text").textContent = "Skontrolujte pripojenie na internet. Stránka to skúša znova sama.";
	Again.textContent = "Skúsiť znova";
}
if (/^https?:/.test(Target)) {
	Again.href = Target;
	const Retry = () => location.assign(Target);
	addEventListener("online", Retry);
	setTimeout(Retry, 20_000);
}
