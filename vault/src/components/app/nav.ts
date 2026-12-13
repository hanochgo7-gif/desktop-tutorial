import { LayoutDashboard, ArrowLeftRight, PieChart, Landmark, TrendingUp, Scale, Target, Lightbulb, Settings, type LucideIcon } from "lucide-react";

export interface NavItem { href: string; label: string; icon: LucideIcon }

export const NAV: NavItem[] = [
  { href: "/", label: "סקירה כללית", icon: LayoutDashboard },
  { href: "/transactions", label: "הכנסות והוצאות", icon: ArrowLeftRight },
  { href: "/budget", label: "תקציב חודשי", icon: PieChart },
  { href: "/accounts", label: "חשבונות", icon: Landmark },
  { href: "/assets", label: "נכסים והשקעות", icon: TrendingUp },
  { href: "/liabilities", label: "התחייבויות והלוואות", icon: Scale },
  { href: "/goals", label: "יעדים פיננסיים", icon: Target },
  { href: "/insights", label: "תובנות", icon: Lightbulb },
  { href: "/settings", label: "הגדרות", icon: Settings },
];

export const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));
