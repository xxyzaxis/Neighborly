"use client";

import { Crosshair, MapPin, Minus, Plus, X } from "lucide-react";
import { Map as LibreMap, LngLatBounds, Marker, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { LangOf } from "@/features/feed/text";
import { useT } from "@/i18n/client";
import { Button, IconButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { MediaUrl } from "@/ui/display";

import { CircleAround, ClusterPoints } from "./geometry";
import { KindIcon, KindIcons, KindLabels, KindTones } from "./kinds";
import type { MapPoint, MapViewProps } from "./map-view";

import "maplibre-gl/dist/maplibre-gl.css";

setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

function Pin(Props: { Map: LibreMap; Lat: number; Lng: number; Anchor?: "center" | "bottom"; children: ReactNode }) {
	const Element = useMemo(() => document.createElement("div"), []);
	useEffect(() => {
		const Placed = new Marker({ element: Element, anchor: Props.Anchor ?? "center" }).setLngLat([Props.Lng, Props.Lat]).addTo(Props.Map);
		for (const Name of ["role", "aria-label", "tabindex", "aria-roledescription"]) Element.removeAttribute(Name);
		return () => void Placed.remove();
	}, [Props.Map, Props.Lat, Props.Lng, Props.Anchor, Element]);
	return createPortal(Props.children, Element);
}

function Fit(Map: LibreMap, Points: { Lat: number; Lng: number }[], IsInstant: boolean) {
	if (Points.length === 0) return;
	const Bounds = Points.reduce((All, Point) => All.extend([Point.Lng, Point.Lat]), new LngLatBounds());
	Map.fitBounds(Bounds, { padding: { top: 56, right: 96, bottom: 56, left: 48 }, maxZoom: 16, animate: !IsInstant });
}

export default function MapCanvas(Props: MapViewProps) {
	const T = useT();
	const Frame = useRef<HTMLDivElement>(null);
	const Card = useRef<HTMLDivElement>(null);
	const Opener = useRef<HTMLElement | null>(null);
	const Latest = useRef(Props);
	const [Map, SetMap] = useState<LibreMap | null>(null);
	const [Zoom, SetZoom] = useState(Props.Center?.Zoom ?? 14);
	const [IsDrawn, SetIsDrawn] = useState(false);
	const [HasFailed, SetHasFailed] = useState(false);
	const [Selected, SetSelected] = useState<MapPoint[]>([]);
	useEffect(() => {
		Latest.current = Props;
	});

	useEffect(() => {
		let Instance: LibreMap | null = null;
		let IsGone = false;
		const Root = document.documentElement;
		const Start = async () => {
			const Styles = (await fetch("/api/map").then((Response) => Response.json())) as { Light: string; Dark: string };
			if (IsGone || !Frame.current) return;
			const { Center, Points } = Latest.current;
			const Origin = Center ?? Points[0] ?? { Lat: 48.7, Lng: 19.5 };
			const Current = () => (Root.dataset.theme === "dark" ? Styles.Dark : Styles.Light);
			Instance = new LibreMap({
				container: Frame.current,
				style: Current(),
				center: [Origin.Lng, Origin.Lat],
				zoom: Center?.Zoom ?? (Center || Points[0] ? 14 : 6),
				maxZoom: 18,
				attributionControl: { compact: true },
				cooperativeGestures: !Latest.current.IsFull,
				dragRotate: false,
				pitchWithRotate: false,
				locale: {
					"Map.Title": T("Map"),
					"CooperativeGesturesHandler.WindowsHelpText": T("Use Ctrl and scroll to zoom the map"),
					"CooperativeGesturesHandler.MacHelpText": T("Use ⌘ and scroll to zoom the map"),
					"CooperativeGesturesHandler.MobileHelpText": T("Use two fingers to move the map"),
					"AttributionControl.ToggleAttribution": T("Show map sources"),
				},
			});
			const Live = Instance;
			Live.touchZoomRotate.disableRotation();
			Live.on("style.load", () => {
				const Color = getComputedStyle(Root).getPropertyValue("--brand").trim();
				Live.addSource("areas", { type: "geojson", data: Areas(Latest.current.Points) });
				Live.addLayer({ id: "areas", type: "fill", source: "areas", paint: { "fill-color": Color, "fill-opacity": 0.1 } });
				Live.addLayer({ id: "areas-edge", type: "line", source: "areas", paint: { "line-color": Color, "line-opacity": 0.5, "line-width": 1.5, "line-dasharray": [2, 2] } });
			});
			Live.on("zoom", () => SetZoom(Math.round(Live.getZoom() * 2) / 2));
			Live.on("click", (Event) => {
				SetSelected([]);
				if (Latest.current.OnPick && Live.getZoom() < 11) return void Live.easeTo({ center: Event.lngLat, zoom: Live.getZoom() + 3 });
				Latest.current.OnPick?.({ Lat: Round(Event.lngLat.lat), Lng: Round(Event.lngLat.lng) });
			});
			Live.on("error", () => !Live.isStyleLoaded() && Live.getStyle()?.layers === undefined && SetHasFailed(true));
			if (!Center) Fit(Live, Points, true);
			const Sources = Live.getContainer().querySelector(".maplibregl-ctrl-attrib");
			const Folding = new MutationObserver(() => {
				if (!Sources!.classList.contains("maplibregl-compact-show")) return;
				Folding.disconnect();
				Sources!.classList.remove("maplibregl-compact-show");
			});
			if (Sources) Folding.observe(Sources, { attributes: true, attributeFilter: ["class"] });
			Live.once("idle", () => SetIsDrawn(true));
			SetMap(Live);
			Watcher = new MutationObserver(() => Live.setStyle(Current(), { diff: false }));
			Watcher.observe(Root, { attributes: true, attributeFilter: ["data-theme"] });
		};
		let Watcher: MutationObserver | null = null;
		Start().catch(() => SetHasFailed(true));
		return () => {
			IsGone = true;
			Watcher?.disconnect();
			Instance?.remove();
			SetMap(null);
		};
	}, []);

	const Signature = Props.Points.map((Point) => `${Point.Id}:${Point.Lat}:${Point.Lng}`).join();
	const Shown = useRef(Signature);
	useEffect(() => {
		if (!Map || Shown.current === Signature) return;
		Shown.current = Signature;
		SetSelected([]);
		Map.getSource<GeoJSONSource>("areas")?.setData(Areas(Latest.current.Points));
		if (!Latest.current.OnPick) Fit(Map, Latest.current.Points, false);
	}, [Map, Signature]);

	const Groups = useMemo(() => ClusterPoints(Props.Points, Zoom), [Signature, Zoom]);
	useEffect(() => {
		if (Selected.length > 0) Card.current?.querySelector<HTMLElement>("a")?.focus({ preventScroll: true });
	}, [Selected]);
	const Dismiss = () => {
		SetSelected([]);
		if (Opener.current?.isConnected) Opener.current.focus();
	};
	const Open = (Items: MapPoint[], Target: HTMLElement) => {
		const IsSplittable = Map!.getZoom() < 16.5 && ClusterPoints(Items, 17).length > 1;
		if (IsSplittable) return Fit(Map!, Items, false);
		Opener.current = Target;
		SetSelected(Items);
	};

	if (HasFailed) return <div role="alert" className="flex h-full flex-col items-center justify-center gap-1 px-6 text-center"><p className="font-medium">{T("The map could not load")}</p><p className="text-sm text-muted">{Props.OnPick ? T("You can continue without choosing a place on the map.") : T("Everything on it is also in the list.")}</p></div>;
	return (
		<>
			<div ref={Frame} className="absolute! inset-0" />
			{!IsDrawn && <p role="status" className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-md max-w-[70%] bg-surface px-2.5 py-1 text-sm text-muted shadow-float">{T("Loading the map")}</p>}
			{Map && Groups.map((Group) => {
				const First = Group.Items[0]!;
				const IsSelected = Selected.length > 0 && Selected.some((Item) => Group.Items.includes(Item));
				const Icon = KindIcons[First.Kind];
				const IsCluster = Group.Items.length > 1;
				const Kinds = new Set(Group.Items.map((Item) => Item.Kind));
				return (
					<Pin key={Group.Key} Map={Map} Lat={Group.Lat} Lng={Group.Lng}>
						<button
							type="button"
							aria-label={IsCluster ? T.Count(Group.Items.length, "{n} place here, open", "{n} places here, open") : `${T(KindLabels[First.Kind])}: ${First.Title}`}
							aria-expanded={IsSelected}
							onClick={(Event) => { Event.stopPropagation(); Open(Group.Items, Event.currentTarget); }}
							className={Cx("relative flex items-center justify-center rounded-full border-2 border-surface font-semibold tabular-nums shadow-float transition-transform before:absolute before:-inset-1.5 before:content-[''] hover:scale-110 [&_svg]:size-4", IsCluster ? "size-10 text-sm" : "size-9", IsCluster && Kinds.size > 1 ? "bg-ink text-canvas" : KindTones[First.Kind], IsSelected && "scale-110 outline-2 outline-offset-2 outline-ink")}
						>
							{IsCluster ? Group.Items.length : <Icon aria-hidden />}
						</button>
					</Pin>
				);
			})}
			{Map && Props.Picked && <Pin Map={Map} Lat={Props.Picked.Lat} Lng={Props.Picked.Lng} Anchor="bottom"><MapPin className="size-9 fill-brand stroke-surface drop-shadow" role="img" aria-label={T("Chosen place")} /></Pin>}
			{Map && (
				<div className="absolute top-3 right-3 z-10 flex flex-col rounded-md border border-line bg-surface">
					<IconButton Label={T("Zoom in")} onClick={() => Map.zoomIn()}><Plus /></IconButton>
					<IconButton Label={T("Zoom out")} onClick={() => Map.zoomOut()}><Minus /></IconButton>
				</div>
			)}
			{Map && Props.OnPick && (
				<>
					<Crosshair aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 z-10 size-5 -translate-1/2 text-ink/70" />
					<div className="absolute top-3 left-3 z-10"><Button Size="sm" Icon={<MapPin />} disabled={Zoom < 11} onClick={() => { const Middle = Map.getCenter(); Props.OnPick!({ Lat: Round(Middle.lat), Lng: Round(Middle.lng) }); }}>{Zoom < 11 ? T("Zoom in to choose a spot") : T("Use the middle of the map")}</Button></div>
				</>
			)}
			{Selected.length > 0 && (
				<div ref={Card} role="dialog" aria-label={T("Places on the map")} onKeyDown={(Event) => { if (Event.key !== "Escape") return; Event.stopPropagation(); Dismiss(); }} className="absolute inset-x-3 bottom-3 z-20 max-h-[60%] animate-rise overflow-y-auto rounded-lg border border-line bg-surface shadow-float sm:right-auto sm:w-80">
					<IconButton Label={T("Close")} onClick={Dismiss} className="absolute top-1.5 right-1.5 z-10"><X /></IconButton>
					<ul className="divide-y divide-line">
						{Selected.map((Point, Position) => (
							<li key={Point.Id}>
								<Link href={Point.Href} className={Cx("flex items-center gap-3 p-3 hover:bg-hover", Position === 0 && "pr-12")}>
									{Point.MediaId ? <img src={MediaUrl(Point.MediaId, 160)} alt="" className="size-14 shrink-0 rounded-md bg-sunken object-cover" /> : <KindIcon Kind={Point.Kind} />}
									<span className="min-w-0"><span lang={LangOf(Point.Title, T.Language)} className="line-clamp-2 font-medium">{Point.Title}</span><span className="block truncate text-sm text-muted">{Point.Subtitle || T(KindLabels[Point.Kind])}</span></span>
								</Link>
							</li>
						))}
					</ul>
				</div>
			)}
		</>
	);
}

function Round(Value: number) {
	return Math.round(Value * 1000) / 1000;
}

function Areas(Points: MapPoint[]) {
	return { type: "FeatureCollection" as const, features: Points.filter((Point, Position) => Point.IsApproximate && Points.findIndex((Other) => Other.IsApproximate && Other.Lat === Point.Lat && Other.Lng === Point.Lng) === Position).map((Point) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [CircleAround(Point, 350)] } })) };
}
