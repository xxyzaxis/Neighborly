export type CommunityPlan = "free" | "pro" | "plus" | "organization" | "municipal";
export type CommunityEntitlements = {
	Admins: number;
	Moderators: number;
	ScheduledAnnouncements: boolean;
	Analytics: boolean;
	Exports: boolean;
	Branding: boolean;
	MemberImport: boolean;
	AdvancedModeration: boolean;
	Facilities: boolean;
	LinkedCommunities: boolean;
	PrioritySupport: boolean;
};

const Everything = { ScheduledAnnouncements: true, Analytics: true, Exports: true, Branding: true, MemberImport: true, AdvancedModeration: true, Facilities: true };

export const CommunityPlans: Record<CommunityPlan, { Name: string; Audience: string; MonthCents: number | null; YearCents: number | null; Entitlements: CommunityEntitlements }> = {
	free: { Name: "Community Free", Audience: "Small communities", MonthCents: 0, YearCents: 0, Entitlements: { Admins: 2, Moderators: 3, ScheduledAnnouncements: false, Analytics: false, Exports: false, Branding: false, MemberImport: false, AdvancedModeration: false, Facilities: false, LinkedCommunities: false, PrioritySupport: false } },
	pro: { Name: "Community Pro", Audience: "Apartment buildings and smaller communities", MonthCents: 1900, YearCents: 19000, Entitlements: { Admins: 10, Moderators: 20, ...Everything, LinkedCommunities: false, PrioritySupport: false } },
	plus: { Name: "Community Plus", Audience: "Larger, active communities", MonthCents: 3900, YearCents: 39000, Entitlements: { Admins: 50, Moderators: 100, ...Everything, LinkedCommunities: false, PrioritySupport: true } },
	organization: { Name: "Organization", Audience: "Property managers with several communities", MonthCents: 9900, YearCents: 99000, Entitlements: { Admins: 200, Moderators: 500, ...Everything, LinkedCommunities: true, PrioritySupport: true } },
	municipal: { Name: "Municipal", Audience: "Towns and municipalities", MonthCents: null, YearCents: null, Entitlements: { Admins: 500, Moderators: 1000, ...Everything, LinkedCommunities: true, PrioritySupport: true } },
};

export const BusinessPlans = {
	business_free: { Name: "Business listing", MonthCents: 0, YearCents: 0, Entitlements: { GalleryImages: 3, Services: 3, Updates: false, Analytics: false, Featured: false } },
	business_pro: { Name: "Business Pro", MonthCents: 1200, YearCents: 12000, Entitlements: { GalleryImages: 20, Services: 50, Updates: true, Analytics: true, Featured: true } },
};
