"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { CurrentProfile } from "@/lib/auth/getCurrentProfile";
import { can, getUserPermissions } from "@/lib/auth/permission";

type SidebarProps = {
    profile: CurrentProfile | null;
};

export default function Sidebar({ profile }: SidebarProps) {
    const pathname = usePathname();

    const [permissionList, setPermissionList] = useState<string[]>([]);

    useEffect(() => {
        async function loadPermissions() {
            const permissions = await getUserPermissions(profile);
            setPermissionList(permissions);
        }

        loadPermissions();
    }, [profile]);

    const canViewInventory = can(permissionList, "inventory.view");
    const canManageCategories = can(permissionList, "categories.manage");
    const canManageCompanies = can(permissionList, "companies.manage");
    const canManageUsers = can(permissionList, "users.manage");
    const canViewAudit = can(permissionList, "audit.view");
    const canViewReports = can(permissionList, "reports.view");

    const linkClass = (href: string) => {
        const active = pathname === href || pathname.startsWith(href + "/");

        return [
            "block rounded-lg px-3 py-2 text-sm transition",
            active ? "bg-black text-white" : "text-gray-700 hover:bg-gray-100",
        ].join(" ");
    };

    return (
        <aside className="h-screen w-64 border-r bg-white p-4">
            <div className="mb-6">
                <h2 className="text-lg font-bold">Inventory</h2>
                <p className="text-xs text-gray-500">
                    {profile?.role || "Loading..."} / {profile?.access_scope || ""}
                </p>
            </div>

            <nav className="space-y-2">
                <Link href="/dashboard" className={linkClass("/dashboard")}>
                    Dashboard
                </Link>

                {canViewInventory && (
                    <Link
                        href="/dashboard/inventory"
                        className={linkClass("/dashboard/inventory")}
                    >
                        İnventar
                    </Link>
                )}

                {canManageCategories && (
                    <Link
                        href="/dashboard/categories"
                        className={linkClass("/dashboard/categories")}
                    >
                        Kateqoriyalar
                    </Link>
                )}

                {canManageCompanies && (
                    <Link
                        href="/dashboard/companies"
                        className={linkClass("/dashboard/companies")}
                    >
                        Şirkətlər
                    </Link>
                )}

                {canManageUsers && (
                    <Link href="/dashboard/users" className={linkClass("/dashboard/users")}>
                        İstifadəçilər
                    </Link>
                )}

                {canViewAudit && (
                    <Link
                        href="/dashboard/audit-logs"
                        className={linkClass("/dashboard/audit-logs")}
                    >
                        Audit Log
                    </Link>
                )}

                {canViewReports && (
                    <Link href="/dashboard/reports" className={linkClass("/dashboard/reports")}>
                        Hesabatlar
                    </Link>
                )}
            </nav>
        </aside>
    );
}