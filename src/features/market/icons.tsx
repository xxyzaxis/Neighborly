import { Armchair, Bike, BookOpen, Building2, Coffee, Ellipsis, GraduationCap, Hammer, HandHelping, Headphones, Lamp, LampCeiling, Milestone, Package, PawPrint, Puzzle, Shirt, ShoppingBasket, Smartphone, Sprout, Tent, Trash2, Trees, Truck, Wrench, type LucideIcon } from "lucide-react";

import type { HelpCategories, IssueCategories, ListingCategories } from "@/lib/catalog";

export const ListingIcons: Record<keyof typeof ListingCategories, LucideIcon> = { furniture: Armchair, electronics: Headphones, home: Sprout, tools: Hammer, kids: Puzzle, clothing: Shirt, sports: Tent, books: BookOpen, pets: PawPrint, vehicles: Bike, services: HandHelping, other: Package };
export const HelpIcons: Record<keyof typeof HelpCategories, LucideIcon> = { carrying: Truck, errands: ShoppingBasket, repairs: Wrench, pets: PawPrint, tutoring: GraduationCap, tech: Smartphone, company: Coffee, borrowing: Lamp, other: Ellipsis };
export const IssueIcons: Record<keyof typeof IssueCategories, LucideIcon> = { lighting: LampCeiling, road: Milestone, facility: Puzzle, building: Building2, greenery: Trees, waste: Trash2, other: Ellipsis };
