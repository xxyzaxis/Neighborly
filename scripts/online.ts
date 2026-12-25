import type { Pool } from "pg";

const Searchable = { posts: "title", events: "title", listings: "title", help_requests: "title", businesses: "name", communities: "name" };

const Indexes: Record<string, string> = {
	posts_search_text: "posts using gin (search_text gin_trgm_ops)",
	posts_search_title: "posts using gin (search_title gin_trgm_ops)",
	events_search_text: "events using gin (search_text gin_trgm_ops)",
	events_search_title: "events using gin (search_title gin_trgm_ops)",
	listings_search_text: "listings using gin (search_text gin_trgm_ops)",
	listings_search_title: "listings using gin (search_title gin_trgm_ops)",
	help_search_text: "help_requests using gin (search_text gin_trgm_ops)",
	help_search_title: "help_requests using gin (search_title gin_trgm_ops)",
	businesses_search_text: "businesses using gin (search_text gin_trgm_ops)",
	businesses_search_title: "businesses using gin (search_title gin_trgm_ops)",
	communities_search_text: "communities using gin (search_text gin_trgm_ops)",
	communities_search_title: "communities using gin (search_title gin_trgm_ops)",
	email_waiting: "email_outbox (priority, created_at) where sent_at is null",
	notifications_unread: "notifications (user_id) where read_at is null and in_app",
	comments_parent: "comments (parent_id) where parent_id is not null",
	posts_shared: "posts (shared_post_id) where shared_post_id is not null",
	messages_sender: "messages (sender_id)",
	messages_media: "messages (media_id) where media_id is not null",
	listing_media_media: "listing_media (media_id)",
	post_media_media: "post_media (media_id)",
	hidden_posts_post: "hidden_posts (post_id)",
	events_cover: "events (cover_id) where cover_id is not null",
	events_organizer: "events (organizer_id)",
	businesses_logo: "businesses (logo_id) where logo_id is not null",
	businesses_cover: "businesses (cover_id) where cover_id is not null",
};

const Replaced = ["posts_search", "events_search", "listings_search", "help_search", "businesses_search", "communities_search", "email_unsent"];

export async function FillSearchText(Connection: Pool, Size = 1000) {
	let Filled = 0;
	for (const [Table, Column] of Object.entries(Searchable)) {
		const Missing = await Connection.query(`select 1 from ${Table} where search_text is null limit 1`);
		if (Missing.rows.length === 0) continue;
		for (let After: string | null = "00000000-0000-0000-0000-000000000000"; After; ) {
			const Part: { rows: { last: string | null; filled: number }[] } = await Connection.query(`
				with part as (select id, search_text is null as is_missing from ${Table} where id > $1 order by id limit ${Size}),
				filled as (update ${Table} t set ${Column} = t.${Column} from part where t.id = part.id and part.is_missing returning 1)
				select (select id from part order by id desc limit 1) as last, (select count(*)::int from filled) as filled`, [After]);
			After = Part.rows[0]!.last;
			Filled += Part.rows[0]!.filled;
		}
	}
	return Filled;
}

export async function BuildIndexes(Connection: Pool) {
	const Broken = await Connection.query<{ name: string }>("select c.relname as name from pg_index i join pg_class c on c.oid = i.indexrelid where not i.indisvalid and c.relname = any($1)", [Object.keys(Indexes)]);
	for (const Row of Broken.rows) await Connection.query(`drop index concurrently if exists ${Row.name}`);
	for (const [Name, Definition] of Object.entries(Indexes)) await Connection.query(`create index concurrently if not exists ${Name} on ${Definition}`);
	for (const Name of Replaced) await Connection.query(`drop index concurrently if exists ${Name}`);
}
