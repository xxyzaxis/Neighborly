export const PostCategories = {
	general: "General",
	announcement: "Announcement",
	question: "Question",
	help: "Help",
	lost_found: "Lost & found",
	event: "Event",
	marketplace: "Marketplace",
	recommendation: "Recommendation",
	safety: "Safety",
	news: "Local news",
	poll: "Poll",
	issue: "Issue report",
} as const;
export type PostCategory = keyof typeof PostCategories;

export const Interests = {
	events: "Local events",
	families: "Families",
	sports: "Sports",
	pets: "Pets",
	gardening: "Gardening",
	helping: "Helping neighbors",
	second_hand: "Second-hand items",
	businesses: "Local businesses",
} as const;

export const CommunityKinds = { neighborhood: "Neighborhood", building: "Building", group: "Group", municipality: "Municipality" } as const;
export const Roles = { member: "Resident", moderator: "Moderator", admin: "Administrator", owner: "Owner" } as const;

export const EventCategories = { gathering: "Gathering", meeting: "Meeting", sports: "Sports", kids: "For children", workshop: "Workshop", garage_sale: "Garage sale", celebration: "Celebration", volunteering: "Volunteering", club: "Club", culture: "Culture" } as const;
export const ListingTypes = { sale: "For sale", free: "Free", wanted: "Wanted", borrow: "To borrow", service: "Service" } as const;
export const ListingCategories = { furniture: "Furniture", electronics: "Electronics", home: "Home and garden", tools: "Tools", kids: "Kids and baby", clothing: "Clothing", sports: "Sports and outdoors", books: "Books and media", pets: "Pets", vehicles: "Bikes and vehicles", services: "Services", other: "Other" } as const;
export const ListingConditions = { new: "New", like_new: "Like new", good: "Good", fair: "Fair", for_parts: "For parts" } as const;
export const ListingStatuses = { available: "Available", reserved: "Reserved", sold: "Sold", given_away: "Given away", expired: "Expired" } as const;
export const HelpCategories = { carrying: "Carrying and moving", errands: "Errands and shopping", repairs: "Small repairs", pets: "Pet care", tutoring: "Tutoring", tech: "Phones and computers", company: "Company and check-ins", borrowing: "Borrowing something", other: "Other" } as const;
export const HelpStatuses = { open: "Open", responses: "Responses received", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" } as const;
export const IssueCategories = { lighting: "Street lighting", road: "Road or pavement", facility: "Public facility", building: "Building maintenance", greenery: "Greenery", waste: "Waste", other: "Other" } as const;
export const IssueStatuses = { submitted: "Submitted by a resident", reviewed: "Reviewed by an administrator", forwarded: "Forwarded", resolved: "Resolved", declined: "Closed without action" } as const;
export const BusinessCategories = { food: "Restaurants and cafés", grocery: "Grocery stores", repair: "Repair services", plumbing: "Plumbers", electrical: "Electricians", hair: "Hairdressers", fitness: "Fitness and sports", pets: "Pet services", health: "Healthcare", education: "Education and tutoring", childcare: "Childcare", other: "Other services" } as const;
export const ReportReasons = { spam: "Spam or advertising", harassment: "Harassment or threats", hate: "Hate speech", scam: "Scam or fraud", privacy: "Shares private information", illegal: "Illegal content or goods", misinformation: "False safety information", other: "Something else" } as const;

export const OrganizationKinds = { property_manager: "Property manager", association: "Housing association", municipality: "Municipality", nonprofit: "Nonprofit or club", other: "Something else" } as const;
export type OrganizationKind = keyof typeof OrganizationKinds;

export type NotificationKind = "reply" | "mention" | "message" | "event" | "announcement" | "safety" | "invitation" | "listing" | "help" | "membership" | "moderation" | "business";
export const NotificationKinds: Record<NotificationKind, string> = {
	announcement: "Official announcements",
	safety: "Safety alerts",
	message: "Messages",
	reply: "Replies and followed discussions",
	mention: "Mentions",
	event: "Event reminders and changes",
	help: "Help requests and responses",
	listing: "Marketplace",
	invitation: "Invitations",
	membership: "Membership",
	business: "Business activity",
	moderation: "Moderation decisions",
};
export const NotificationDefaults: Record<NotificationKind, { InApp: boolean; Push: boolean; Email: boolean }> = {
	announcement: { InApp: true, Push: true, Email: true },
	safety: { InApp: true, Push: true, Email: true },
	message: { InApp: true, Push: true, Email: false },
	reply: { InApp: true, Push: false, Email: false },
	mention: { InApp: true, Push: true, Email: false },
	event: { InApp: true, Push: true, Email: false },
	help: { InApp: true, Push: true, Email: false },
	listing: { InApp: true, Push: false, Email: false },
	invitation: { InApp: true, Push: true, Email: true },
	membership: { InApp: true, Push: false, Email: false },
	business: { InApp: true, Push: false, Email: true },
	moderation: { InApp: true, Push: false, Email: true },
};
