(() => {
	if (window.top !== window || !window.NeighborlyNative) return;
	const Send = (Message) => window.NeighborlyNative.postMessage(JSON.stringify(Message));
	const ReportTheme = () => {
		const Root = document.documentElement;
		const Canvas = getComputedStyle(Root).getPropertyValue("--canvas").trim();
		if (Canvas) Send({ Type: "Theme", Canvas, IsDark: Root.dataset.theme === "dark" });
	};
	document.addEventListener("DOMContentLoaded", () => {
		ReportTheme();
		new MutationObserver(ReportTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
	});
	window.addEventListener("load", ReportTheme);
	if (!navigator.share) {
		const CanShare = (Data) => Boolean(Data && !Data.files?.length && (Data.title || Data.text || Data.url));
		Object.defineProperty(navigator, "canShare", { value: CanShare });
		Object.defineProperty(navigator, "share", {
			value: async (Data) => {
				if (!CanShare(Data)) throw new TypeError("Nothing to share");
				Send({ Type: "Share", Title: Data.title ?? "", Text: Data.text ?? "", Url: Data.url ? new URL(Data.url, location.href).href : "" });
			},
		});
	}
})();
