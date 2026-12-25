"use client";

export type MapPoint = { Id: string; Kind: "event" | "listing" | "business" | "issue" | "help" | "community"; Lat: number; Lng: number; Title: string; Subtitle?: string; Href: string; MediaId?: string | null; IsApproximate?: boolean };

export function MapView(_Props: { Points: MapPoint[]; Center?: { Lat: number; Lng: number; Zoom?: number }; className?: string; OnPick?: (Position: { Lat: number; Lng: number }) => void; Picked?: { Lat: number; Lng: number } | null }) {
	return null;
}
