import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, doublePrecision, foreignKey, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const Id = () => uuid().primaryKey().default(sql`gen_random_uuid()`);
const Stamp = () => timestamp({ withTimezone: true });
const CreatedAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const PlatformRole = pgEnum("platform_role", ["user", "support", "moderator", "admin"]);
export const CommunityKind = pgEnum("community_kind", ["neighborhood", "building", "group", "municipality"]);
export const CommunityPrivacy = pgEnum("community_privacy", ["public", "private", "invite"]);
export const MemberRole = pgEnum("member_role", ["member", "moderator", "admin", "owner"]);
export const MemberStatus = pgEnum("member_status", ["pending", "active", "banned"]);
export const PostCategory = pgEnum("post_category", ["general", "announcement", "question", "help", "lost_found", "event", "marketplace", "recommendation", "safety", "news", "poll", "issue"]);
export const Priority = pgEnum("priority", ["normal", "important", "urgent"]);
export const MediaScope = pgEnum("media_scope", ["public", "community", "conversation", "private"]);
export const EventVisibility = pgEnum("event_visibility", ["community", "public"]);
export const Recurrence = pgEnum("recurrence", ["none", "weekly", "biweekly", "monthly"]);
export const RsvpStatus = pgEnum("rsvp_status", ["going", "maybe", "declined", "waitlist"]);
export const ListingType = pgEnum("listing_type", ["sale", "free", "wanted", "borrow", "service"]);
export const ListingCondition = pgEnum("listing_condition", ["new", "like_new", "good", "fair", "for_parts"]);
export const ListingStatus = pgEnum("listing_status", ["available", "reserved", "sold", "given_away", "expired"]);
export const LoanStatus = pgEnum("loan_status", ["requested", "approved", "declined", "lent", "returned", "cancelled"]);
export const HelpDirection = pgEnum("help_direction", ["request", "offer"]);
export const HelpStatus = pgEnum("help_status", ["open", "responses", "in_progress", "completed", "cancelled"]);
export const IssueStatus = pgEnum("issue_status", ["submitted", "reviewed", "forwarded", "resolved", "declined"]);
export const ConversationState = pgEnum("conversation_state", ["accepted", "request", "declined"]);
export const ReportStatus = pgEnum("report_status", ["open", "escalated", "resolved", "dismissed"]);
export const ModerationKind = pgEnum("moderation_kind", ["remove_content", "restore_content", "warn", "restrict", "ban", "unban", "suspend", "unsuspend", "lock", "remove_member"]);
export const AppealStatus = pgEnum("appeal_status", ["open", "upheld", "overturned"]);
export const RequestStatus = pgEnum("request_status", ["pending", "approved", "rejected"]);
export const SubscriptionStatus = pgEnum("subscription_status", ["incomplete", "trialing", "active", "past_due", "canceled", "unpaid"]);

export const user = pgTable("user", {
	id: text().primaryKey(),
	name: text().notNull(),
	email: text().notNull().unique(),
	emailVerified: boolean().notNull().default(false),
	image: text(),
	createdAt: CreatedAt(),
	updatedAt: CreatedAt(),
}, (Table) => [index("user_search").using("gin", sql`fold(${Table.name}) gin_trgm_ops`)]);

export const session = pgTable("session", {
	id: text().primaryKey(),
	expiresAt: Stamp().notNull(),
	token: text().notNull().unique(),
	createdAt: CreatedAt(),
	updatedAt: CreatedAt(),
	ipAddress: text(),
	userAgent: text(),
	userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
}, (Table) => [index().on(Table.userId)]);

export const account = pgTable("account", {
	id: text().primaryKey(),
	accountId: text().notNull(),
	providerId: text().notNull(),
	userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	accessToken: text(),
	refreshToken: text(),
	idToken: text(),
	accessTokenExpiresAt: Stamp(),
	refreshTokenExpiresAt: Stamp(),
	scope: text(),
	password: text(),
	createdAt: CreatedAt(),
	updatedAt: CreatedAt(),
}, (Table) => [index().on(Table.userId)]);

export const verification = pgTable("verification", {
	id: text().primaryKey(),
	identifier: text().notNull(),
	value: text().notNull(),
	expiresAt: Stamp().notNull(),
	createdAt: CreatedAt(),
	updatedAt: CreatedAt(),
}, (Table) => [index().on(Table.identifier)]);

export const rateLimit = pgTable("auth_rate_limit", {
	id: text().primaryKey(),
	key: text().notNull().unique(),
	count: integer().notNull(),
	lastRequest: bigint({ mode: "number" }).notNull(),
});

export const Profiles = pgTable("profiles", {
	UserId: text().primaryKey().references(() => user.id, { onDelete: "cascade" }),
	Bio: text().notNull().default(""),
	Language: text().notNull().default("en"),
	Theme: text().notNull().default("system"),
	Interests: text().array().notNull().default(sql`'{}'::text[]`),
	PlaceId: uuid().references(() => Places.Id, { onDelete: "set null" }),
	PlatformRole: PlatformRole().notNull().default("user"),
	OnboardedAt: Stamp(),
	TermsAcceptedAt: Stamp(),
	SuspendedUntil: Stamp(),
	SuspendedReason: text(),
	ShowCommunities: boolean().notNull().default(false),
	ShowPosts: boolean().notNull().default(true),
	ShowListings: boolean().notNull().default(true),
	AllowMessages: text().notNull().default("neighbors"),
	ShowReadStatus: boolean().notNull().default(true),
	AnalyticsConsent: boolean().notNull().default(false),
	Digest: text().notNull().default("weekly"),
	DigestSentAt: Stamp(),
	LastSeenAt: Stamp(),
	LastCommunityId: uuid(),
	CreatedAt: CreatedAt(),
});

export const Places = pgTable("places", {
	Id: Id(),
	Name: text().notNull(),
	Region: text().notNull().default(""),
	PostalCode: text().notNull().default(""),
	CountryCode: text().notNull().default("SK"),
	Lat: doublePrecision().notNull(),
	Lng: doublePrecision().notNull(),
}, (Table) => [
	index("places_name_trgm").using("gin", Table.Name.op("gin_trgm_ops")),
	index().on(Table.PostalCode),
	uniqueIndex().on(Table.CountryCode, Table.Name, Table.PostalCode, Table.Region),
]);

export const Media = pgTable("media", {
	Id: Id(),
	OwnerId: text().references(() => user.id, { onDelete: "set null" }),
	Key: text().notNull().unique(),
	Mime: text().notNull(),
	Name: text().notNull().default(""),
	Width: integer(),
	Height: integer(),
	Bytes: integer().notNull(),
	Alt: text().notNull().default(""),
	Scope: MediaScope().notNull().default("private"),
	ScopeId: uuid(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.OwnerId), index().on(Table.Scope, Table.ScopeId)]);

export const Organizations = pgTable("organizations", {
	Id: Id(),
	Name: text().notNull(),
	Slug: text().notNull().unique(),
	Kind: text().notNull().default("property_manager"),
	Description: text().notNull().default(""),
	LogoId: uuid().references(() => Media.Id, { onDelete: "set null" }),
	VerifiedAt: Stamp(),
	CreatedAt: CreatedAt(),
});

export const OrganizationMembers = pgTable("organization_members", {
	OrganizationId: uuid().notNull().references(() => Organizations.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Role: MemberRole().notNull().default("member"),
	CreatedAt: CreatedAt(),
}, (Table) => [primaryKey({ columns: [Table.OrganizationId, Table.UserId] }), index().on(Table.UserId)]);

export const Communities = pgTable("communities", {
	Id: Id(),
	Slug: text().notNull().unique(),
	Name: text().notNull(),
	Kind: CommunityKind().notNull(),
	Privacy: CommunityPrivacy().notNull().default("public"),
	ParentId: uuid(),
	OrganizationId: uuid().references(() => Organizations.Id, { onDelete: "set null" }),
	PlaceId: uuid().references(() => Places.Id, { onDelete: "set null" }),
	Topic: text().notNull().default(""),
	Description: text().notNull().default(""),
	WelcomeMessage: text().notNull().default(""),
	Rules: text().notNull().default(""),
	Accent: text().notNull().default("green"),
	Shortcuts: jsonb().$type<{ Label: string; Url: string }[]>().notNull().default([]),
	LogoId: uuid().references(() => Media.Id, { onDelete: "set null" }),
	CoverId: uuid().references(() => Media.Id, { onDelete: "set null" }),
	Lat: doublePrecision(),
	Lng: doublePrecision(),
	RequiresVerification: boolean().notNull().default(false),
	VerifiedAt: Stamp(),
	CreatedBy: text().references(() => user.id, { onDelete: "set null" }),
	CreatedAt: CreatedAt(),
	DeletedAt: Stamp(),
}, (Table) => [
	foreignKey({ columns: [Table.ParentId], foreignColumns: [Table.Id] }).onDelete("set null"),
	index().on(Table.PlaceId),
	index().on(Table.ParentId),
	index().on(Table.OrganizationId),
	index("communities_search_text").using("gin", sql`search_text gin_trgm_ops`),
	index("communities_search_title").using("gin", sql`search_title gin_trgm_ops`),
	index("communities_name_trgm").using("gin", Table.Name.op("gin_trgm_ops")),
]);

export const Memberships = pgTable("memberships", {
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Role: MemberRole().notNull().default("member"),
	Status: MemberStatus().notNull().default("active"),
	RequestNote: text().notNull().default(""),
	AwaitsEmail: boolean().notNull().default(false),
	Flat: text().notNull().default(""),
	Entrance: text().notNull().default(""),
	VerifiedAt: Stamp(),
	VerifiedMethod: text(),
	RestrictedUntil: Stamp(),
	InvitedBy: text().references(() => user.id, { onDelete: "set null" }),
	InvitationId: uuid().references(() => Invitations.Id, { onDelete: "set null" }),
	Muted: boolean().notNull().default(false),
	CreatedAt: CreatedAt(),
}, (Table) => [
	primaryKey({ columns: [Table.CommunityId, Table.UserId] }),
	index().on(Table.UserId, Table.Status),
	index().on(Table.CommunityId, Table.Status, Table.CreatedAt),
]);

export const FormerMembers = pgTable("former_members", {
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Kind: text().$type<"removed" | "moved_out" | "declined">().notNull(),
	Reason: text().notNull().default(""),
	EndedAt: CreatedAt(),
}, (Table) => [primaryKey({ columns: [Table.CommunityId, Table.UserId] })]);

export const Invitations = pgTable("invitations", {
	Id: Id(),
	Code: text().notNull().unique(),
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	CreatedBy: text().references(() => user.id, { onDelete: "set null" }),
	Label: text().notNull().default(""),
	Email: text(),
	Flat: text().notNull().default(""),
	Entrance: text().notNull().default(""),
	GrantsVerified: boolean().notNull().default(false),
	SkipsApproval: boolean().notNull().default(false),
	MaxUses: integer(),
	Uses: integer().notNull().default(0),
	ExpiresAt: Stamp(),
	RevokedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.CommunityId)]);

export const CommunityEmailDomains = pgTable("community_email_domains", {
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	Domain: text().notNull(),
}, (Table) => [primaryKey({ columns: [Table.CommunityId, Table.Domain] })]);

export const Events = pgTable("events", {
	Id: Id(),
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	OrganizerId: text().references(() => user.id, { onDelete: "set null" }),
	SeriesId: uuid(),
	Title: text().notNull(),
	Description: text().notNull().default(""),
	Category: text().notNull().default("gathering"),
	CoverId: uuid().references(() => Media.Id, { onDelete: "set null" }),
	StartsAt: Stamp().notNull(),
	EndsAt: Stamp().notNull(),
	TimeZone: text().notNull().default("Europe/Bratislava"),
	Venue: text().notNull().default(""),
	Lat: doublePrecision(),
	Lng: doublePrecision(),
	Capacity: integer(),
	AllowMaybe: boolean().notNull().default(true),
	ShowAttendees: boolean().notNull().default(true),
	Visibility: EventVisibility().notNull().default("community"),
	Recurrence: Recurrence().notNull().default("none"),
	IsOfficial: boolean().notNull().default(false),
	NeedsVolunteers: boolean().notNull().default(false),
	PromotedUntil: Stamp(),
	CancelledAt: Stamp(),
	RemovedAt: Stamp(),
	CreatedAt: CreatedAt(),
	UpdatedAt: CreatedAt(),
}, (Table) => [
	index().on(Table.CommunityId, Table.StartsAt),
	index().on(Table.StartsAt),
	index().on(Table.SeriesId),
	index("events_search_text").using("gin", sql`search_text gin_trgm_ops`),
	index("events_search_title").using("gin", sql`search_title gin_trgm_ops`),
	index("events_cover").on(Table.CoverId).where(sql`${Table.CoverId} is not null`),
	index("events_organizer").on(Table.OrganizerId),
	check("events_time_order", sql`${Table.EndsAt} > ${Table.StartsAt}`),
]);

export const EventAttendees = pgTable("event_attendees", {
	EventId: uuid().notNull().references(() => Events.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Status: RsvpStatus().notNull(),
	RemindedAt: Stamp(),
	CheckedInAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [primaryKey({ columns: [Table.EventId, Table.UserId] }), index().on(Table.UserId)]);

export const Listings = pgTable("listings", {
	Id: Id(),
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	SellerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Type: ListingType().notNull(),
	Title: text().notNull(),
	Description: text().notNull().default(""),
	PriceCents: integer(),
	PriceNote: text().notNull().default(""),
	Currency: text().notNull().default("EUR"),
	Category: text().notNull(),
	Condition: ListingCondition(),
	Area: text().notNull().default(""),
	Availability: text().notNull().default(""),
	Status: ListingStatus().notNull().default("available"),
	ExpiresAt: Stamp().notNull(),
	RemovedAt: Stamp(),
	DeletedAt: Stamp(),
	CreatedAt: CreatedAt(),
	UpdatedAt: CreatedAt(),
}, (Table) => [
	index().on(Table.CommunityId, Table.Status, Table.CreatedAt),
	index().on(Table.SellerId),
	index("listings_search_text").using("gin", sql`search_text gin_trgm_ops`),
	index("listings_search_title").using("gin", sql`search_title gin_trgm_ops`),
	index("listings_title_trgm").using("gin", Table.Title.op("gin_trgm_ops")),
	check("listings_price", sql`${Table.PriceCents} is null or ${Table.PriceCents} >= 0`),
]);

export const ListingMedia = pgTable("listing_media", {
	ListingId: uuid().notNull().references(() => Listings.Id, { onDelete: "cascade" }),
	MediaId: uuid().notNull().references(() => Media.Id, { onDelete: "cascade" }),
	Position: integer().notNull().default(0),
}, (Table) => [primaryKey({ columns: [Table.ListingId, Table.MediaId] }), index("listing_media_media").on(Table.MediaId)]);

export const Loans = pgTable("loans", {
	Id: Id(),
	ListingId: uuid().notNull().references(() => Listings.Id, { onDelete: "cascade" }),
	BorrowerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Status: LoanStatus().notNull().default("requested"),
	Message: text().notNull().default(""),
	FromDate: date({ mode: "string" }).notNull(),
	DueDate: date({ mode: "string" }).notNull(),
	RemindedAt: Stamp(),
	ReturnedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.ListingId), index().on(Table.BorrowerId)]);

export const HelpRequests = pgTable("help_requests", {
	Id: Id(),
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	AuthorId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Direction: HelpDirection().notNull().default("request"),
	Title: text().notNull(),
	Description: text().notNull().default(""),
	Category: text().notNull(),
	Reward: text().notNull().default(""),
	Timing: text().notNull().default(""),
	Area: text().notNull().default(""),
	Status: HelpStatus().notNull().default("open"),
	HelperId: text().references(() => user.id, { onDelete: "set null" }),
	ThanksNote: text().notNull().default(""),
	ClosedAt: Stamp(),
	RemovedAt: Stamp(),
	DeletedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.CommunityId, Table.Status, Table.CreatedAt), index().on(Table.AuthorId), index("help_search_text").using("gin", sql`search_text gin_trgm_ops`), index("help_search_title").using("gin", sql`search_title gin_trgm_ops`)]);

export const HelpResponses = pgTable("help_responses", {
	Id: Id(),
	HelpRequestId: uuid().notNull().references(() => HelpRequests.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Message: text().notNull(),
	AcceptedAt: Stamp(),
	WithdrawnAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [uniqueIndex().on(Table.HelpRequestId, Table.UserId)]);

export const Polls = pgTable("polls", {
	Id: Id(),
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	Question: text().notNull(),
	Multiple: boolean().notNull().default(false),
	VerifiedOnly: boolean().notNull().default(false),
	ClosesAt: Stamp().notNull(),
	CreatedAt: CreatedAt(),
});

export const PollOptions = pgTable("poll_options", {
	Id: Id(),
	PollId: uuid().notNull().references(() => Polls.Id, { onDelete: "cascade" }),
	Label: text().notNull(),
	Position: integer().notNull().default(0),
}, (Table) => [index().on(Table.PollId)]);

export const PollVotes = pgTable("poll_votes", {
	PollId: uuid().notNull().references(() => Polls.Id, { onDelete: "cascade" }),
	OptionId: uuid().notNull().references(() => PollOptions.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	CreatedAt: CreatedAt(),
}, (Table) => [primaryKey({ columns: [Table.PollId, Table.UserId, Table.OptionId] }), index().on(Table.OptionId)]);

export const Issues = pgTable("issues", {
	Id: Id(),
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	ReporterId: text().references(() => user.id, { onDelete: "set null" }),
	Title: text().notNull(),
	Description: text().notNull().default(""),
	Category: text().notNull(),
	Location: text().notNull().default(""),
	Lat: doublePrecision(),
	Lng: doublePrecision(),
	Status: IssueStatus().notNull().default("submitted"),
	ForwardedTo: text().notNull().default(""),
	AssigneeId: text().references(() => user.id, { onDelete: "set null" }),
	DueOn: date({ mode: "string" }),
	StaffNote: text().notNull().default(""),
	RemindedAt: Stamp(),
	ResolvedAt: Stamp(),
	RemovedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.CommunityId, Table.Status)]);

export const IssueUpdates = pgTable("issue_updates", {
	Id: Id(),
	IssueId: uuid().notNull().references(() => Issues.Id, { onDelete: "cascade" }),
	ActorId: text().references(() => user.id, { onDelete: "set null" }),
	Status: IssueStatus().notNull(),
	Note: text().notNull().default(""),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.IssueId)]);

export const LostItems = pgTable("lost_items", {
	Id: Id(),
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	AuthorId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Kind: text().notNull(),
	Subject: text().notNull(),
	Title: text().notNull(),
	Area: text().notNull().default(""),
	SeenAt: Stamp(),
	ResolvedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.CommunityId, Table.ResolvedAt)]);

export const Posts = pgTable("posts", {
	Id: Id(),
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	AuthorId: text().references(() => user.id, { onDelete: "set null" }),
	Category: PostCategory().notNull().default("general"),
	Title: text().notNull().default(""),
	Body: text().notNull().default(""),
	Language: text().notNull().default("en"),
	Area: text().notNull().default(""),
	CommentsEnabled: boolean().notNull().default(true),
	IsOfficial: boolean().notNull().default(false),
	Priority: Priority().notNull().default("normal"),
	PublishAt: CreatedAt(),
	NotifiedAt: Stamp(),
	ExpiresAt: Stamp(),
	AboutOn: date({ mode: "string" }),
	Entrance: text().notNull().default(""),
	RemindedAt: Stamp(),
	PinnedAt: Stamp(),
	LockedAt: Stamp(),
	EventId: uuid().unique().references(() => Events.Id, { onDelete: "cascade" }),
	ListingId: uuid().unique().references(() => Listings.Id, { onDelete: "cascade" }),
	HelpRequestId: uuid().unique().references(() => HelpRequests.Id, { onDelete: "cascade" }),
	PollId: uuid().unique().references(() => Polls.Id, { onDelete: "cascade" }),
	IssueId: uuid().unique().references(() => Issues.Id, { onDelete: "cascade" }),
	LostItemId: uuid().unique().references(() => LostItems.Id, { onDelete: "cascade" }),
	SharedPostId: uuid(),
	BatchId: uuid(),
	CommentCount: integer().notNull().default(0),
	ReactionCount: integer().notNull().default(0),
	LastActivityAt: CreatedAt(),
	EditedAt: Stamp(),
	RemovedAt: Stamp(),
	DeletedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [
	foreignKey({ columns: [Table.SharedPostId], foreignColumns: [Table.Id] }).onDelete("set null"),
	index("posts_feed").on(Table.CommunityId, Table.PublishAt.desc(), Table.Id),
	index("posts_category").on(Table.CommunityId, Table.Category, Table.PublishAt.desc()),
	index().on(Table.AuthorId, Table.CreatedAt),
	index("posts_unnotified").on(Table.PublishAt).where(sql`${Table.NotifiedAt} is null`),
	index("posts_official").on(Table.CommunityId, Table.PublishAt.desc()).where(sql`${Table.IsOfficial}`),
	index("posts_highlights").on(Table.CommunityId, Table.PublishAt.desc()).where(sql`${Table.PinnedAt} is not null or ${Table.Priority} <> 'normal'`),
	index("posts_search_text").using("gin", sql`search_text gin_trgm_ops`),
	index("posts_search_title").using("gin", sql`search_title gin_trgm_ops`),
	index("posts_shared").on(Table.SharedPostId).where(sql`${Table.SharedPostId} is not null`),
]);

export const PostMedia = pgTable("post_media", {
	PostId: uuid().notNull().references(() => Posts.Id, { onDelete: "cascade" }),
	MediaId: uuid().notNull().references(() => Media.Id, { onDelete: "cascade" }),
	Position: integer().notNull().default(0),
}, (Table) => [primaryKey({ columns: [Table.PostId, Table.MediaId] }), index("post_media_media").on(Table.MediaId)]);

export const PostDocuments = pgTable("post_documents", {
	PostId: uuid().notNull().references(() => Posts.Id, { onDelete: "cascade" }),
	MediaId: uuid().notNull().references(() => Media.Id, { onDelete: "cascade" }),
	Position: integer().notNull().default(0),
}, (Table) => [primaryKey({ columns: [Table.PostId, Table.MediaId] }), index().on(Table.MediaId)]);

export const PostRevisions = pgTable("post_revisions", {
	Id: Id(),
	PostId: uuid().notNull().references(() => Posts.Id, { onDelete: "cascade" }),
	EditorId: text().references(() => user.id, { onDelete: "set null" }),
	IsImportant: boolean().notNull().default(false),
	Title: text().notNull(),
	Body: text().notNull(),
	Confirmed: integer().notNull().default(0),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.PostId, Table.CreatedAt)]);

export const AnnouncementReads = pgTable("announcement_reads", {
	PostId: uuid().notNull().references(() => Posts.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	ReadAt: CreatedAt(),
	AcknowledgedAt: Stamp(),
}, (Table) => [primaryKey({ columns: [Table.PostId, Table.UserId] }), index().on(Table.UserId)]);

export const Comments = pgTable("comments", {
	Id: Id(),
	PostId: uuid().notNull().references(() => Posts.Id, { onDelete: "cascade" }),
	ParentId: uuid(),
	Depth: integer().notNull().default(0),
	AuthorId: text().references(() => user.id, { onDelete: "set null" }),
	Body: text().notNull(),
	HelpfulCount: integer().notNull().default(0),
	EditedAt: Stamp(),
	RemovedAt: Stamp(),
	DeletedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [
	foreignKey({ columns: [Table.ParentId], foreignColumns: [Table.Id] }).onDelete("cascade"),
	index().on(Table.PostId, Table.CreatedAt),
	index().on(Table.AuthorId, Table.CreatedAt),
	index("comments_parent").on(Table.ParentId).where(sql`${Table.ParentId} is not null`),
]);

export const Reactions = pgTable("reactions", {
	PostId: uuid().notNull().references(() => Posts.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Kind: text().notNull().default("like"),
	CreatedAt: CreatedAt(),
}, (Table) => [primaryKey({ columns: [Table.PostId, Table.UserId] }), index().on(Table.UserId)]);

export const CommentHelpfuls = pgTable("comment_helpfuls", {
	CommentId: uuid().notNull().references(() => Comments.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
}, (Table) => [primaryKey({ columns: [Table.CommentId, Table.UserId] })]);

export const PostFollows = pgTable("post_follows", {
	PostId: uuid().notNull().references(() => Posts.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	CreatedAt: CreatedAt(),
}, (Table) => [primaryKey({ columns: [Table.PostId, Table.UserId] }), index().on(Table.UserId)]);

export const UserFollows = pgTable("user_follows", {
	FollowerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	FollowedId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	CreatedAt: CreatedAt(),
}, (Table) => [primaryKey({ columns: [Table.FollowerId, Table.FollowedId] })]);

export const HiddenPosts = pgTable("hidden_posts", {
	PostId: uuid().notNull().references(() => Posts.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
}, (Table) => [primaryKey({ columns: [Table.UserId, Table.PostId] }), index("hidden_posts_post").on(Table.PostId)]);

export const DismissedNotices = pgTable("dismissed_notices", {
	PostId: uuid().notNull().references(() => Posts.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	CreatedAt: CreatedAt(),
}, (Table) => [primaryKey({ columns: [Table.UserId, Table.PostId] })]);

export const Blocks = pgTable("blocks", {
	BlockerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	BlockedId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	CreatedAt: CreatedAt(),
}, (Table) => [primaryKey({ columns: [Table.BlockerId, Table.BlockedId] }), index().on(Table.BlockedId)]);

export const Mutes = pgTable("mutes", {
	MuterId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	MutedId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	CreatedAt: CreatedAt(),
}, (Table) => [primaryKey({ columns: [Table.MuterId, Table.MutedId] })]);

export const Businesses = pgTable("businesses", {
	Id: Id(),
	Slug: text().notNull().unique(),
	Name: text().notNull(),
	Category: text().notNull(),
	Description: text().notNull().default(""),
	Address: text().notNull().default(""),
	ServiceArea: text().notNull().default(""),
	Phone: text().notNull().default(""),
	Email: text().notNull().default(""),
	Website: text().notNull().default(""),
	Hours: jsonb().$type<Record<string, { Open: string; Close: string } | { Open: string; Close: string }[] | null>>().notNull().default({}),
	HourExceptions: jsonb().$type<{ From: string; To: string; Note: string; Hours: { Open: string; Close: string }[] }[]>().notNull().default([]),
	PlaceId: uuid().references(() => Places.Id, { onDelete: "set null" }),
	Lat: doublePrecision(),
	Lng: doublePrecision(),
	LogoId: uuid().references(() => Media.Id, { onDelete: "set null" }),
	CoverId: uuid().references(() => Media.Id, { onDelete: "set null" }),
	OwnerId: text().references(() => user.id, { onDelete: "set null" }),
	AddedBy: text().references(() => user.id, { onDelete: "set null" }),
	VerifiedAt: Stamp(),
	RatingSum: integer().notNull().default(0),
	RatingCount: integer().notNull().default(0),
	RemovedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [
	index().on(Table.PlaceId, Table.Category),
	index().on(Table.OwnerId),
	index("businesses_search_text").using("gin", sql`search_text gin_trgm_ops`),
	index("businesses_search_title").using("gin", sql`search_title gin_trgm_ops`),
	index("businesses_logo").on(Table.LogoId).where(sql`${Table.LogoId} is not null`),
	index("businesses_cover").on(Table.CoverId).where(sql`${Table.CoverId} is not null`),
	index("businesses_name_trgm").using("gin", Table.Name.op("gin_trgm_ops")),
]);

export const BusinessMedia = pgTable("business_media", {
	BusinessId: uuid().notNull().references(() => Businesses.Id, { onDelete: "cascade" }),
	MediaId: uuid().notNull().references(() => Media.Id, { onDelete: "cascade" }),
	Position: integer().notNull().default(0),
}, (Table) => [primaryKey({ columns: [Table.BusinessId, Table.MediaId] })]);

export const BusinessServices = pgTable("business_services", {
	Id: Id(),
	BusinessId: uuid().notNull().references(() => Businesses.Id, { onDelete: "cascade" }),
	Name: text().notNull(),
	Description: text().notNull().default(""),
	PriceLabel: text().notNull().default(""),
	Position: integer().notNull().default(0),
}, (Table) => [index().on(Table.BusinessId)]);

export const BusinessUpdates = pgTable("business_updates", {
	Id: Id(),
	BusinessId: uuid().notNull().references(() => Businesses.Id, { onDelete: "cascade" }),
	Body: text().notNull(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.BusinessId, Table.CreatedAt)]);

export const BusinessReviews = pgTable("business_reviews", {
	Id: Id(),
	BusinessId: uuid().notNull().references(() => Businesses.Id, { onDelete: "cascade" }),
	AuthorId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Rating: integer().notNull(),
	Body: text().notNull().default(""),
	Reply: text(),
	RepliedAt: Stamp(),
	RemovedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [
	uniqueIndex().on(Table.BusinessId, Table.AuthorId),
	check("review_rating", sql`${Table.Rating} between 1 and 5`),
]);

export const ReviewMedia = pgTable("review_media", {
	ReviewId: uuid().notNull().references(() => BusinessReviews.Id, { onDelete: "cascade" }),
	MediaId: uuid().notNull().references(() => Media.Id, { onDelete: "cascade" }),
}, (Table) => [primaryKey({ columns: [Table.ReviewId, Table.MediaId] })]);

export const BusinessClaims = pgTable("business_claims", {
	Id: Id(),
	BusinessId: uuid().notNull().references(() => Businesses.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Evidence: text().notNull(),
	DocumentId: uuid().references(() => Media.Id, { onDelete: "set null" }),
	Status: RequestStatus().notNull().default("pending"),
	DecisionNote: text().notNull().default(""),
	DecidedBy: text().references(() => user.id, { onDelete: "set null" }),
	DecidedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.Status, Table.CreatedAt), index().on(Table.UserId)]);

export const BusinessChanges = pgTable("business_changes", {
	Id: Id(),
	BusinessId: uuid().notNull().references(() => Businesses.Id, { onDelete: "cascade" }),
	RequestedBy: text().references(() => user.id, { onDelete: "set null" }),
	OldName: text().notNull(),
	OldCategory: text().notNull(),
	Name: text().notNull(),
	Category: text().notNull(),
	IsFlagged: boolean().notNull().default(false),
	Status: RequestStatus().notNull().default("pending"),
	DecisionNote: text().notNull().default(""),
	DecidedBy: text().references(() => user.id, { onDelete: "set null" }),
	DecidedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [
	index().on(Table.Status, Table.CreatedAt),
	uniqueIndex("business_changes_one_pending").on(Table.BusinessId).where(sql`${Table.Status} = 'pending'`),
]);

export const HiddenBusinessNews = pgTable("hidden_business_news", {
	BusinessId: uuid().notNull().references(() => Businesses.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
}, (Table) => [primaryKey({ columns: [Table.UserId, Table.BusinessId] })]);

export const BusinessStats = pgTable("business_stats", {
	BusinessId: uuid().notNull().references(() => Businesses.Id, { onDelete: "cascade" }),
	Day: date({ mode: "string" }).notNull(),
	Views: integer().notNull().default(0),
	Contacts: integer().notNull().default(0),
	Clicks: integer().notNull().default(0),
}, (Table) => [primaryKey({ columns: [Table.BusinessId, Table.Day] })]);

export const Sponsorships = pgTable("sponsorships", {
	Id: Id(),
	BusinessId: uuid().notNull().references(() => Businesses.Id, { onDelete: "cascade" }),
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	Title: text().notNull(),
	Body: text().notNull().default(""),
	Status: RequestStatus().notNull().default("pending"),
	PriceCents: integer(),
	PaidCents: integer(),
	PaidAt: Stamp(),
	StartsAt: Stamp().notNull(),
	EndsAt: Stamp().notNull(),
	ShownName: text(),
	ShownCategory: text(),
	ShownMediaId: uuid().references(() => Media.Id, { onDelete: "set null" }),
	PausedAt: Stamp(),
	StoppedAt: Stamp(),
	Impressions: integer().notNull().default(0),
	Clicks: integer().notNull().default(0),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.CommunityId, Table.Status, Table.EndsAt)]);

export const HiddenSponsorships = pgTable("hidden_sponsorships", {
	SponsorshipId: uuid().notNull().references(() => Sponsorships.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
}, (Table) => [primaryKey({ columns: [Table.UserId, Table.SponsorshipId] })]);

export const SavedItems = pgTable("saved_items", {
	Id: Id(),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	PostId: uuid().references(() => Posts.Id, { onDelete: "cascade" }),
	EventId: uuid().references(() => Events.Id, { onDelete: "cascade" }),
	ListingId: uuid().references(() => Listings.Id, { onDelete: "cascade" }),
	BusinessId: uuid().references(() => Businesses.Id, { onDelete: "cascade" }),
	CreatedAt: CreatedAt(),
}, (Table) => [
	uniqueIndex().on(Table.UserId, Table.PostId),
	uniqueIndex().on(Table.UserId, Table.EventId),
	uniqueIndex().on(Table.UserId, Table.ListingId),
	uniqueIndex().on(Table.UserId, Table.BusinessId),
	check("saved_one_target", sql`num_nonnulls(${Table.PostId}, ${Table.EventId}, ${Table.ListingId}, ${Table.BusinessId}) = 1`),
]);

export const Facilities = pgTable("facilities", {
	Id: Id(),
	CommunityId: uuid().notNull().references(() => Communities.Id, { onDelete: "cascade" }),
	Name: text().notNull(),
	Description: text().notNull().default(""),
	OpenHour: integer().notNull().default(8),
	CloseHour: integer().notNull().default(22),
	SlotMinutes: integer().notNull().default(60),
	MaxDaysAhead: integer().notNull().default(30),
	MaxActive: integer().notNull().default(2),
	ArchivedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.CommunityId)]);

export const FacilityBookings = pgTable("facility_bookings", {
	Id: Id(),
	FacilityId: uuid().notNull().references(() => Facilities.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	StartsAt: Stamp().notNull(),
	EndsAt: Stamp().notNull(),
	CancelledAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [
	uniqueIndex("booking_slot").on(Table.FacilityId, Table.StartsAt).where(sql`${Table.CancelledAt} is null`),
	index().on(Table.UserId),
]);

export const CalendarFeeds = pgTable("calendar_feeds", {
	Id: Id(),
	UserId: text().notNull().unique().references(() => user.id, { onDelete: "cascade" }),
	CreatedAt: CreatedAt(),
});

export const Conversations = pgTable("conversations", {
	Id: Id(),
	PairKey: text().notNull().unique(),
	ListingId: uuid().references(() => Listings.Id, { onDelete: "set null" }),
	EventId: uuid().references(() => Events.Id, { onDelete: "set null" }),
	HelpRequestId: uuid().references(() => HelpRequests.Id, { onDelete: "set null" }),
	BusinessId: uuid().references(() => Businesses.Id, { onDelete: "set null" }),
	LastMessageAt: CreatedAt(),
	CreatedAt: CreatedAt(),
});

export const ConversationMembers = pgTable("conversation_members", {
	ConversationId: uuid().notNull().references(() => Conversations.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	State: ConversationState().notNull().default("accepted"),
	LastReadAt: Stamp(),
	ClearedAt: Stamp(),
	MutedAt: Stamp(),
	DeclinedAt: Stamp(),
}, (Table) => [primaryKey({ columns: [Table.ConversationId, Table.UserId] }), index().on(Table.UserId)]);

export const Messages = pgTable("messages", {
	Id: Id(),
	ConversationId: uuid().notNull().references(() => Conversations.Id, { onDelete: "cascade" }),
	SenderId: text().references(() => user.id, { onDelete: "set null" }),
	Body: text().notNull().default(""),
	MediaId: uuid().references(() => Media.Id, { onDelete: "set null" }),
	IsWithheld: boolean().notNull().default(false),
	DeletedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.ConversationId, Table.CreatedAt), index("messages_sender").on(Table.SenderId), index("messages_media").on(Table.MediaId).where(sql`${Table.MediaId} is not null`)]);

export const Notifications = pgTable("notifications", {
	Id: Id(),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	ActorId: text().references(() => user.id, { onDelete: "cascade" }),
	CommunityId: uuid().references(() => Communities.Id, { onDelete: "cascade" }),
	Kind: text().notNull(),
	Template: text().notNull(),
	Params: jsonb().$type<Record<string, string>>().notNull().default({}),
	Href: text().notNull(),
	GroupKey: text(),
	Priority: Priority().notNull().default("normal"),
	WantsPush: boolean().notNull().default(false),
	InApp: boolean().notNull().default(true),
	WantsEmail: boolean().notNull().default(false),
	Attempts: integer().notNull().default(0),
	DeliverAfter: Stamp(),
	DeliveredAt: Stamp(),
	ReadAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [
	index().on(Table.UserId, Table.CreatedAt),
	index("notifications_unread").on(Table.UserId).where(sql`${Table.ReadAt} is null and ${Table.InApp}`),
	index("notifications_undelivered").on(Table.CreatedAt).where(sql`${Table.DeliveredAt} is null`),
]);

export const NotificationPreferences = pgTable("notification_preferences", {
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Kind: text().notNull(),
	InApp: boolean().notNull(),
	Push: boolean().notNull(),
	Email: boolean().notNull(),
}, (Table) => [primaryKey({ columns: [Table.UserId, Table.Kind] })]);

export const PushSubscriptions = pgTable("push_subscriptions", {
	Endpoint: text().primaryKey(),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	P256dh: text().notNull(),
	Auth: text().notNull(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.UserId)]);

export const Reports = pgTable("reports", {
	Id: Id(),
	CommunityId: uuid().references(() => Communities.Id, { onDelete: "cascade" }),
	ReporterId: text().references(() => user.id, { onDelete: "set null" }),
	TargetUserId: text().references(() => user.id, { onDelete: "set null" }),
	PostId: uuid().references(() => Posts.Id, { onDelete: "set null" }),
	CommentId: uuid().references(() => Comments.Id, { onDelete: "set null" }),
	MessageId: uuid().references(() => Messages.Id, { onDelete: "set null" }),
	ReviewId: uuid().references(() => BusinessReviews.Id, { onDelete: "set null" }),
	BusinessId: uuid().references(() => Businesses.Id, { onDelete: "set null" }),
	TargetKind: text().notNull().default(""),
	TargetReference: text().notNull().default(""),
	TargetAccount: text().notNull().default(""),
	TargetLeftAt: Stamp(),
	Reason: text().notNull(),
	Details: text().notNull().default(""),
	Snapshot: jsonb().$type<{ Title?: string; Body?: string; MediaIds?: string[] }>().notNull().default({}),
	Status: ReportStatus().notNull().default("open"),
	IsAutomatic: boolean().notNull().default(false),
	Triage: integer().notNull().default(0),
	ResolvedBy: text().references(() => user.id, { onDelete: "set null" }),
	ResolvedAt: Stamp(),
	ResolutionNote: text().notNull().default(""),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.CommunityId, Table.Status, Table.CreatedAt), index().on(Table.TargetUserId), index().on(Table.Status)]);

export const ModerationActions = pgTable("moderation_actions", {
	Id: Id(),
	CommunityId: uuid().references(() => Communities.Id, { onDelete: "cascade" }),
	ModeratorId: text().references(() => user.id, { onDelete: "set null" }),
	TargetUserId: text().references(() => user.id, { onDelete: "set null" }),
	ReportId: uuid().references(() => Reports.Id, { onDelete: "set null" }),
	PostId: uuid().references(() => Posts.Id, { onDelete: "set null" }),
	CommentId: uuid().references(() => Comments.Id, { onDelete: "set null" }),
	TargetAccount: text().notNull().default(""),
	TargetLeftAt: Stamp(),
	Kind: ModerationKind().notNull(),
	Reason: text().notNull(),
	ExpiresAt: Stamp(),
	ReversedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.CommunityId, Table.CreatedAt), index().on(Table.TargetUserId, Table.CreatedAt)]);

export const Appeals = pgTable("appeals", {
	Id: Id(),
	ActionId: uuid().notNull().unique().references(() => ModerationActions.Id, { onDelete: "cascade" }),
	UserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
	Body: text().notNull(),
	Status: AppealStatus().notNull().default("open"),
	Decision: text().notNull().default(""),
	DecidedBy: text().references(() => user.id, { onDelete: "set null" }),
	DecidedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.Status)]);

export const AuditLogs = pgTable("audit_logs", {
	Id: Id(),
	ActorId: text().references(() => user.id, { onDelete: "set null" }),
	CommunityId: uuid().references(() => Communities.Id, { onDelete: "set null" }),
	Action: text().notNull(),
	TargetType: text().notNull().default(""),
	TargetId: text().notNull().default(""),
	Data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.CommunityId, Table.CreatedAt), index().on(Table.CreatedAt)]);

export const Subscriptions = pgTable("subscriptions", {
	Id: Id(),
	CommunityId: uuid().unique().references(() => Communities.Id, { onDelete: "cascade" }),
	BusinessId: uuid().unique().references(() => Businesses.Id, { onDelete: "cascade" }),
	OrganizationId: uuid().unique().references(() => Organizations.Id, { onDelete: "cascade" }),
	Plan: text().notNull(),
	Interval: text().notNull().default("month"),
	Status: SubscriptionStatus().notNull().default("incomplete"),
	StripeCustomerId: text(),
	StripeSubscriptionId: text().unique(),
	CurrentPeriodEnd: Stamp(),
	CancelAtPeriodEnd: boolean().notNull().default(false),
	LastEventAt: Stamp(),
	BilledBy: text().references(() => user.id, { onDelete: "set null" }),
	CreatedAt: CreatedAt(),
	UpdatedAt: CreatedAt(),
}, (Table) => [
	index().on(Table.Status),
	check("subscription_one_target", sql`num_nonnulls(${Table.CommunityId}, ${Table.BusinessId}, ${Table.OrganizationId}) = 1`),
]);

export const PlanGrants = pgTable("plan_grants", {
	Id: Id(),
	CommunityId: uuid().references(() => Communities.Id, { onDelete: "cascade" }),
	BusinessId: uuid().references(() => Businesses.Id, { onDelete: "cascade" }),
	OrganizationId: uuid().references(() => Organizations.Id, { onDelete: "cascade" }),
	Plan: text().notNull(),
	Reason: text().notNull(),
	GrantedBy: text().references(() => user.id, { onDelete: "set null" }),
	EndsAt: Stamp().notNull(),
	RevokedAt: Stamp(),
	RevokedReason: text().notNull().default(""),
	CreatedAt: CreatedAt(),
}, (Table) => [
	uniqueIndex("grant_community").on(Table.CommunityId).where(sql`${Table.RevokedAt} is null`),
	uniqueIndex("grant_business").on(Table.BusinessId).where(sql`${Table.RevokedAt} is null`),
	uniqueIndex("grant_organization").on(Table.OrganizationId).where(sql`${Table.RevokedAt} is null`),
	check("grant_one_target", sql`num_nonnulls(${Table.CommunityId}, ${Table.BusinessId}, ${Table.OrganizationId}) = 1`),
]);

export const PlanRequests = pgTable("plan_requests", {
	Id: Id(),
	CommunityId: uuid().references(() => Communities.Id, { onDelete: "cascade" }),
	BusinessId: uuid().references(() => Businesses.Id, { onDelete: "cascade" }),
	OrganizationId: uuid().references(() => Organizations.Id, { onDelete: "cascade" }),
	RequestedBy: text().references(() => user.id, { onDelete: "set null" }),
	Note: text().notNull(),
	Status: RequestStatus().notNull().default("pending"),
	DecisionNote: text().notNull().default(""),
	DecidedBy: text().references(() => user.id, { onDelete: "set null" }),
	DecidedAt: Stamp(),
	CreatedAt: CreatedAt(),
}, (Table) => [
	uniqueIndex("request_community").on(Table.CommunityId).where(sql`${Table.Status} = 'pending'`),
	uniqueIndex("request_business").on(Table.BusinessId).where(sql`${Table.Status} = 'pending'`),
	uniqueIndex("request_organization").on(Table.OrganizationId).where(sql`${Table.Status} = 'pending'`),
	index().on(Table.Status, Table.CreatedAt),
	check("request_one_target", sql`num_nonnulls(${Table.CommunityId}, ${Table.BusinessId}, ${Table.OrganizationId}) = 1`),
]);

export const Payments = pgTable("payments", {
	Id: Id(),
	SubscriptionId: uuid().references(() => Subscriptions.Id, { onDelete: "set null" }),
	StripeInvoiceId: text().unique(),
	AmountCents: integer().notNull(),
	Currency: text().notNull().default("EUR"),
	Status: text().notNull(),
	InvoiceUrl: text(),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.SubscriptionId)]);

export const WebhookEvents = pgTable("webhook_events", {
	Id: text().primaryKey(),
	Kind: text().notNull(),
	ProcessedAt: Stamp(),
	Error: text(),
	CreatedAt: CreatedAt(),
});

export const FeatureFlags = pgTable("feature_flags", {
	Key: text().primaryKey(),
	Description: text().notNull().default(""),
	Enabled: boolean().notNull().default(false),
	CommunityIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
	UpdatedAt: CreatedAt(),
});

export const AnalyticsEvents = pgTable("analytics_events", {
	Id: Id(),
	Kind: text().notNull(),
	CommunityId: uuid().references(() => Communities.Id, { onDelete: "cascade" }),
	UserId: text().references(() => user.id, { onDelete: "set null" }),
	Meaningful: boolean().notNull().default(false),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.CommunityId, Table.CreatedAt), index().on(Table.Kind, Table.CreatedAt), index().on(Table.UserId)]);

export const ErrorLogs = pgTable("error_logs", {
	Id: Id(),
	Source: text().notNull(),
	Message: text().notNull(),
	Stack: text().notNull().default(""),
	Path: text().notNull().default(""),
	CreatedAt: CreatedAt(),
}, (Table) => [index().on(Table.CreatedAt)]);

export const JobRuns = pgTable("job_runs", {
	Id: Id(),
	Name: text().notNull(),
	StartedAt: CreatedAt(),
	FinishedAt: Stamp(),
	Processed: integer().notNull().default(0),
	Error: text(),
}, (Table) => [index().on(Table.Name, Table.StartedAt)]);

export const EmailOutbox = pgTable("email_outbox", {
	Id: Id(),
	ToAddress: text().notNull(),
	Subject: text().notNull(),
	Text: text().notNull(),
	Html: text().notNull(),
	UnsubscribeUrl: text(),
	Priority: integer().notNull().default(2),
	NextAttemptAt: Stamp(),
	SentAt: Stamp(),
	Attempts: integer().notNull().default(0),
	Error: text(),
	CreatedAt: CreatedAt(),
}, (Table) => [index("email_waiting").on(Table.Priority, Table.CreatedAt).where(sql`${Table.SentAt} is null`)]);

export const RateLimits = pgTable("rate_limits", {
	Key: text().primaryKey(),
	Count: integer().notNull(),
	ResetAt: Stamp().notNull(),
});

export const Translations = pgTable("translations", {
	SourceHash: text().notNull(),
	Language: text().notNull(),
	Text: text().notNull(),
	CreatedAt: CreatedAt(),
}, (Table) => [primaryKey({ columns: [Table.SourceHash, Table.Language] })]);

export const SupportTickets = pgTable("support_tickets", {
	Id: Id(),
	UserId: text().references(() => user.id, { onDelete: "set null" }),
	Email: text().notNull(),
	Topic: text().notNull(),
	Body: text().notNull(),
	Status: text().notNull().default("open"),
	Reply: text().notNull().default(""),
	CreatedAt: CreatedAt(),
	ClosedAt: Stamp(),
}, (Table) => [index().on(Table.Status, Table.CreatedAt)]);

export const AmbassadorApplications = pgTable("ambassador_applications", {
	UserId: text().primaryKey().references(() => user.id, { onDelete: "cascade" }),
	Area: text().notNull(),
	Motivation: text().notNull(),
	Status: RequestStatus().notNull().default("pending"),
	DecidedAt: Stamp(),
	CreatedAt: CreatedAt(),
});
