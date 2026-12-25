const Week = 604_800_000;

export function Refresh(Core, BuiltAt, Now) {
	const Shift = Now - BuiltAt;
	if (Shift < 60_000) return;
	const Run = (Text) => {
		const Answer = Core.Query(Text);
		if (Answer.Error) throw new Error(`${Answer.Error.message} in ${Text.slice(0, 200)}`);
		if (Core.Files.Dirty.size > 128) Core.Files.Flush();
		return Answer.Rows;
	};
	const Built = `'${new Date(BuiltAt).toISOString()}'::timestamptz`;
	const Exact = `interval '${Math.round(Shift / 1000)} seconds'`;
	const Later = `interval '${Math.max(0, Math.ceil((Shift - 172_800_000) / Week)) * 7} days'`;
	const Earlier = `interval '${Math.floor(Shift / Week) * 7} days'`;
	const Days = Math.floor(Now / 86_400_000) - Math.floor(BuiltAt / 86_400_000);
	const Tables = new Map();
	for (const [Table, Column, Type] of Run("select table_name, column_name, data_type from information_schema.columns where table_schema = 'public' and data_type in ('date', 'timestamp with time zone')")) Tables.set(Table, [...(Tables.get(Table) ?? []), [Column, Type]]);
	const Move = (Table, Column, Type) => {
		if (Type === "date") return Column === "about_on" ? `(about_on + case when about_on >= (${Built})::date then ${Later} else ${Earlier} end)::date` : `${Column} + ${Days}`;
		if (["events", "facility_bookings"].includes(Table) && ["starts_at", "ends_at"].includes(Column)) return `(${Column} at time zone 'Europe/Bratislava' + case when starts_at > ${Built} then ${Later} else ${Earlier} end) at time zone 'Europe/Bratislava'`;
		if (Table === "posts" && ["publish_at", "last_activity_at", "expires_at"].includes(Column)) return `case when ${Column} > ${Built} then ${Column} + ${Later} else ${Column} + ${Exact} end`;
		return `${Column} + ${Exact}`;
	};
	for (const [Table, Columns] of Tables) {
		if (Table === "business_stats") {
			if (Days === 0) continue;
			Run(`update business_stats set day = day + ${Days + 100_000}`);
			Run("update business_stats set day = day - 100000");
			Run("vacuum business_stats");
			continue;
		}
		Run(`update "${Table}" set ${Columns.map(([Column, Type]) => `${Column} = ${Move(Table, Column, Type)}`).join(", ")}`);
		Run(`vacuum "${Table}"`);
	}
	Run("checkpoint");
}
