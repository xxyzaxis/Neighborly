type Located = { Id: string; Lat: number; Lng: number };
export type Cluster<Item extends Located> = { Key: string; Lat: number; Lng: number; Items: Item[] };

function Project(Point: { Lat: number; Lng: number }, Zoom: number) {
	const Size = 512 * 2 ** Zoom;
	const Sine = Math.sin((Math.max(-85, Math.min(85, Point.Lat)) * Math.PI) / 180);
	return { X: ((Point.Lng + 180) / 360) * Size, Y: (0.5 - Math.log((1 + Sine) / (1 - Sine)) / (4 * Math.PI)) * Size };
}

export function ClusterPoints<Item extends Located>(Points: Item[], Zoom: number, Radius = 46): Cluster<Item>[] {
	const Found: { X: number; Y: number; Items: Item[] }[] = [];
	for (const Point of Points) {
		const { X, Y } = Project(Point, Zoom);
		const Near = Found.find((Group) => Math.hypot(Group.X - X, Group.Y - Y) < Radius);
		if (Near) Near.Items.push(Point);
		else Found.push({ X, Y, Items: [Point] });
	}
	return Found.map((Group) => ({
		Key: Group.Items.map((Item) => Item.Id).join("|"),
		Lat: Group.Items.reduce((Sum, Item) => Sum + Item.Lat, 0) / Group.Items.length,
		Lng: Group.Items.reduce((Sum, Item) => Sum + Item.Lng, 0) / Group.Items.length,
		Items: Group.Items,
	}));
}

export function CircleAround(Point: { Lat: number; Lng: number }, Meters: number): [number, number][] {
	return Array.from({ length: 49 }, (_Unused, Step) => {
		const Angle = (Step / 48) * 2 * Math.PI;
		return [Point.Lng + (Math.cos(Angle) * Meters) / (111_320 * Math.cos((Point.Lat * Math.PI) / 180)), Point.Lat + (Math.sin(Angle) * Meters) / 110_540];
	});
}

export function DistanceKm(First: { Lat: number; Lng: number }, Second: { Lat: number; Lng: number }) {
	const Scale = Math.PI / 180;
	const X = (Second.Lng - First.Lng) * Scale * Math.cos(((First.Lat + Second.Lat) / 2) * Scale);
	return Math.hypot(X, (Second.Lat - First.Lat) * Scale) * 6371;
}
