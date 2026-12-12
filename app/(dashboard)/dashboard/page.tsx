"use client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Activity, CreditCard, DollarSign, Users, Calendar, TrendingUp } from "lucide-react";
import { useAuth } from "@/components/auth-context";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useMemo, useEffect, useState } from "react";
import { formatTablePrice } from "@/lib/formatters";

// Define dashboard sections and their access requirements
interface DashboardSection {
	id: string;
	title: string;
	description: string;
	requiredRoles?: string[];
	requiredPermissions?: string[];
	requiredAnyPermissions?: string[];
	adminBypass?: boolean;
}

const dashboardSections: DashboardSection[] = [
	{
		id: "revenue",
		title: "Revenue Analytics",
		description: "Total revenue last 24 hours",
		requiredRoles: ["manager", "admin"],
		requiredPermissions: ["reports.read"],
		adminBypass: true,
	},
	{
		id: "sales",
		title: "Sales Tracking",
		description: "Total orders in last 24 hours",
		requiredRoles: ["manager", "pos_manager", "admin"],
		requiredPermissions: ["orders.read"],
		adminBypass: true,
	},
	{
		id: "reservations",
		title: "Reservations",
		description: "Total bookings and reservations",
		requiredRoles: ["manager", "admin"],
		requiredPermissions: ["bookings.read"],
		adminBypass: true,
	},
	{
		id: "employees",
		title: "Employee Management",
		description: "Active employees in system",
		requiredRoles: ["manager", "admin"],
		requiredPermissions: ["employees.read"],
		adminBypass: true,
	},
];

// Quick Actions availability - available to employees with POS or Department access
interface QuickActionGroup {
	title: string;
	description: string;
	actions: Array<{
		label: string;
		href: string;
		icon: React.ElementType;
	}>;
	requiredPermissions: string[];
}

const quickActionGroups: QuickActionGroup[] = [
	{
		title: "Sales & Operations",
		description: "Reports and analytics tools (Admin only)",
		requiredPermissions: ["reports.read"],
		actions: [
			{
				label: "Sales Report",
				href: "/reports/sales",
				icon: TrendingUp,
			},
			{
				label: "Tax Report",
				href: "/reports/tax",
				icon: DollarSign,
			},
			{
				label: "Analytics",
				href: "/analytics",
				icon: Activity,
			},
		],
	},
	{
		title: "Sales Report",
		description: "View sales for your departments",
		requiredPermissions: ["orders.read"],
		actions: [
			{
				label: "Sales Report",
				href: "/reports/sales",
				icon: TrendingUp,
			},
		],
	},
];

// Stat cards that correspond to sections
const statsBySection = {
	revenue: {
		title: "Total Revenue",
		value: "$0",
		icon: DollarSign,
		description: "Last 24 hours",
		trend: "up" as const,
		color: "text-emerald-600",
		bgColor: "bg-emerald-50",
	},
	sales: {
		title: "Total Orders",
		value: "0",
		icon: CreditCard,
		description: "Last 24 hours",
		trend: "up" as const,
		color: "text-purple-600",
		bgColor: "bg-purple-50",
	},
	reservations: {
		title: "Total Reservations",
		value: "0",
		icon: Calendar,
		description: "Bookings and reservations",
		trend: "up" as const,
		color: "text-blue-600",
		bgColor: "bg-blue-50",
	},
	employees: {
		title: "Active Employees",
		value: "0",
		icon: Users,
		description: "Currently in system",
		trend: "up" as const,
		color: "text-orange-600",
		bgColor: "bg-orange-50",
	},
};

/**
 * Check if user can access a dashboard section based on roles/permissions
 */
function canAccessSection(section: DashboardSection, user: ReturnType<typeof useAuth>["user"]): boolean {
	if (!user) return false;

	// Admin bypass
	if (section.adminBypass && user.userType === 'admin') {
		return true;
	}

	// Check required roles
	if (section.requiredRoles && section.requiredRoles.length > 0) {
		const hasRole = user.roles?.some(r => section.requiredRoles!.includes(r));
		if (!hasRole) return false;
	}

	// Check required permissions
	if (section.requiredPermissions && section.requiredPermissions.length > 0) {
		const hasAllPermissions = section.requiredPermissions.every(perm =>
			user.permissions?.includes(perm)
		);
		if (!hasAllPermissions) return false;
	}

	// Check required any permissions
	if (section.requiredAnyPermissions && section.requiredAnyPermissions.length > 0) {
		const hasAnyPermission = user.permissions?.some(perm =>
			section.requiredAnyPermissions!.includes(perm)
		);
		if (!hasAnyPermission) return false;
	}

	return true;
}

/**
 * Check if user can access quick actions (has admin or POS/Orders or Department access)
 */
function canAccessQuickActions(user: ReturnType<typeof useAuth>["user"]): boolean {
	if (!user) return false;

	// Admin always has access
	if (user.userType === 'admin') {
		return true;
	}

	// Check for Orders or Departments permissions
	const hasQuickActionPermission = user.permissions?.some(perm =>
		[
			"orders.read",
			"departments.read",
		].includes(perm)
	);

	return !!hasQuickActionPermission;
}

/**
 * Get available quick action groups for the user
 */
function getAvailableQuickActions(user: ReturnType<typeof useAuth>["user"]): QuickActionGroup[] {
	if (!user) return [];

	// Admins get full Sales & Operations
	if (user.userType === 'admin') {
		return [quickActionGroups[0]];
	}

	// Employees with orders permission get Sales Report only
	if (user.permissions?.includes('orders.read')) {
		return [quickActionGroups[1]];
	}

	return [];
}


export default function DashboardPage() {
	const { user } = useAuth();
	const [organisationName, setOrganisationName] = useState("");
	const [metrics, setMetrics] = useState<any>(null);
	const [loading, setLoading] = useState(false);
	const [stats, setStats] = useState(statsBySection);
	const dashboardTitle = organisationName ? `${organisationName} Dashboard` : "Dashboard";

	useEffect(() => {
		let isMounted = true;

		const fetchOrganisationName = async () => {
			try {
				const response = await fetch("/api/settings/organisation", { credentials: "include" });
				if (!response.ok) {
					throw new Error(`Failed to fetch organisation info (${response.status})`);
				}

				const organisation = await response.json();
				if (isMounted && typeof organisation?.name === "string") {
					setOrganisationName(organisation.name.trim());
				}
			} catch (error) {
				console.error("Failed to load organisation name:", error);
			}
		};

		void fetchOrganisationName();
		return () => {
			isMounted = false;
		};
	}, []);

	// Fetch analytics data on mount
	useEffect(() => {
		const fetchAnalytics = async () => {
			try {
				setLoading(true);
				// Fetch today's data only (consistent with section filtering - 24 hours = today)
				// Use local timezone, not UTC
				const today = new Date();
				const year = today.getFullYear();
				const month = String(today.getMonth() + 1).padStart(2, '0');
				const day = String(today.getDate()).padStart(2, '0');
				const todayStr = `${year}-${month}-${day}`;
				
				const params = new URLSearchParams({
					startDate: todayStr,
					endDate: todayStr,
				});
				const response = await fetch(`/api/analytics/dashboard?${params}`);
				if (response.ok) {
					const data = await response.json();
					const metricsData = data.data;
					setMetrics(metricsData);

					// Update stats with real data
					setStats(prev => ({
						...prev,
						revenue: {
							...prev.revenue,
							value: formatTablePrice(parseInt(String(metricsData?.salesData?.totalRevenue || 0))),
						},
						sales: {
							...prev.sales,
							value: String(metricsData?.salesData?.totalOrders || 0),
						},
						reservations: {
							...prev.reservations,
							value: String(metricsData?.bookingData?.totalReservations || 0),
						},
						employees: {
							...prev.employees,
							value: String(metricsData?.employeeData?.activeEmployees || 0),
						},
					}));
				}
			} catch (error) {
				console.error('Failed to fetch analytics:', error);
			} finally {
				setLoading(false);
			}
		};

		fetchAnalytics();
	}, []);

	// Get accessible sections for this user
	const accessibleSections = useMemo(() => {
		if (!user) return [];
		return dashboardSections.filter(section => canAccessSection(section, user));
	}, [user]);

	// Get accessible quick action groups for this user
	const availableQuickActions = useMemo(() => {
		if (!user) return [];
		return getAvailableQuickActions(user);
	}, [user]);

	// Check if user can access quick actions
	const showQuickActions = useMemo(() => {
		return canAccessQuickActions(user);
	}, [user]);

	// Get accessible stats based on sections
	const accessibleStats = useMemo(() => {
		return accessibleSections
			.map(section => stats[section.id as keyof typeof stats])
			.filter(Boolean);
	}, [accessibleSections, stats]);

	// Check if user has no meaningful roles
	const hasNoOrDefaultRoles = !user?.roles || user.roles.length === 0 || 
		(user.roles.length === 1 && (user.roles[0] === 'employee' || user.roles[0] === 'default'));

	// For employees with no/default roles, show restricted view
	if (user && user.userType === 'employee' && hasNoOrDefaultRoles) {
		return (
			<div className="space-y-8">
				<div className="flex flex-col gap-2">
					<h1 className="text-4xl font-bold tracking-tight">{dashboardTitle}</h1>
					<p className="text-muted-foreground text-lg">
						Welcome back, {user.firstName || 'User'}! 
					</p>
				</div>

				<Card>
					<CardHeader>
						<CardTitle className="text-xl font-semibold">
							Limited Access
						</CardTitle>
					</CardHeader>
					<CardContent className="space-y-4">
						<p className="text-muted-foreground">
							Your account doesn&apos;t have any assigned roles yet. Please contact your administrator to assign roles and unlock dashboard features.
						</p>
						<p className="text-sm text-muted-foreground mt-4">
							In the meantime, you can manage your profile and settings.
						</p>
						<div className="mt-6">
							<Link href="/dashboard/settings">
								<Button>Go to Settings</Button>
							</Link>
						</div>
					</CardContent>
				</Card>
			</div>
		);
	}

	return (
		<div className="space-y-8">
			{/* Header Section */}
			<div className="flex flex-col gap-2">
				<h1 className="text-4xl font-bold tracking-tight">{dashboardTitle}</h1>
				<p className="text-muted-foreground text-lg">
					Welcome back! Here&apos;s an overview of your data.
				</p>
			</div>

			{/* NOTE: Documentation moved to a dedicated Docs page */}

		{/* Stats Grid - Only show accessible stats */}
		{accessibleStats.length > 0 && (
			<div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
				{accessibleStats.map((stat) => {
					const Icon = stat.icon;

					return (
						<Card
							key={stat.title}
							className="group hover:shadow-lg transition-all duration-200"
						>
							<CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
								<CardTitle className="text-sm font-medium text-muted-foreground">
									{stat.title}
								</CardTitle>
								<div className="p-2 rounded-lg bg-muted group-hover:bg-primary/10 transition-colors">
									<Icon className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
								</div>
							</CardHeader>
							<CardContent className="pt-0">
								<div className="text-3xl font-bold mb-2">{stat.value}</div>
								<p className="text-sm text-muted-foreground leading-relaxed">
									{stat.description}
								</p>
							</CardContent>
						</Card>
					);
				})}
			</div>
		)}

		{/* Additional Content Sections - Only show if user has access */}
		{(accessibleSections.length > 0 || showQuickActions) && (
			<div className="grid gap-6">
				{/* Quick Actions Card - Show for employees with POS terminal or department access */}
				{showQuickActions && availableQuickActions.length > 0 && (
					<Card>
						<CardHeader>
							<CardTitle className="text-xl font-semibold">
								Quick Actions
							</CardTitle>
							<p className="text-muted-foreground">Commonly used features</p>
						</CardHeader>
						<CardContent className="space-y-6">
							{availableQuickActions.map((group) => (
								<div key={group.title}>
									<h3 className="font-medium text-sm text-gray-700 mb-3">
										{group.title}
									</h3>
									<div className="grid grid-cols-2 md:grid-cols-3 gap-3">
										{group.actions.map((action) => {
											const Icon = action.icon;
											return (
												<Link key={action.href} href={action.href}>
													<button
														type="button"
														className="w-full flex flex-col items-center justify-center gap-2 p-4 rounded-lg border hover:bg-muted hover:border-primary transition-colors"
													>
														<Icon className="h-5 w-5" />
														<span className="text-xs font-medium text-center">{action.label}</span>
													</button>
												</Link>
											);
										})}
									</div>
								</div>
							))}
						</CardContent>
					</Card>
				)}
			</div>
		)}

		{/* No access message */}
		{accessibleSections.length === 0 && !showQuickActions && !hasNoOrDefaultRoles && (
			<Card>
				<CardHeader>
					<CardTitle className="text-xl font-semibold">
						No Dashboard Access
					</CardTitle>
				</CardHeader>
				<CardContent className="space-y-4">
					<p className="text-muted-foreground">
						Your account doesn&apos;t have permission to view dashboard metrics. Please contact your administrator for access.
					</p>
				</CardContent>
			</Card>
		)}
		</div>
	);
}
