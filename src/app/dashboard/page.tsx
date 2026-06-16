"use client";

import Link from "next/link";
import * as XLSX from "xlsx";
import { useEffect, useMemo, useState } from "react";
import {
    getCurrentProfile,
    type CurrentProfile,
} from "@/lib/auth/getCurrentProfile";
import {
    can,
    canViewAllCompanies,
    getUserPermissions,
} from "@/lib/auth/permission";
import { supabase } from "@/lib/supabase/client";

type Asset = {
    id: string;
    inventory_code: string;
    name: string;
    brand: string | null;
    model: string | null;
    serial_number: string | null;
    location: string | null;
    assigned_person: string | null;
    assigned_user_id: string | null;
    subcategory_id: string | null;
    asset_subcategories?: {
        name: string | null;
        slug: string | null;
    } | null;

    status: string;
    condition: string;
    current_value: number | null;
    company_id: string | null;
    category_id: string | null;
    companies?: { name: string | null } | null;
    asset_categories?: { name: string | null; slug: string | null } | null;
    profiles?: { full_name: string | null; email: string | null } | null;
};

type Company = { id: string; name: string };
type Category = { id: string; name: string };

type SortKey =
    | "inventory_code"
    | "name"
    | "company"
    | "category"
    | "brandModel"
    | "serial_number"
    | "location"
    | "assigned"
    | "status"
    | "condition"
    | "current_value";

type SortDir = "asc" | "desc";

const statusOptions = [
    { value: "ALL", label: "Bütün statuslar" },
    { value: "STOCK", label: "Stokda" },
    { value: "ASSIGNED", label: "Təhkim olunub" },
    { value: "IN_REPAIR", label: "Təmirdə" },
    { value: "WRITTEN_OFF", label: "Silinib" },
    { value: "LOST", label: "İtib" },
];

const conditionOptions = [
    { value: "ALL", label: "Bütün vəziyyətlər" },
    { value: "NEW", label: "Yeni" },
    { value: "GOOD", label: "Yaxşı" },
    { value: "USED", label: "İstifadə olunmuş" },
    { value: "DAMAGED", label: "Zədələnmiş" },
];

function getStatusLabel(status: string) {
    return statusOptions.find((s) => s.value === status)?.label || status;
}

function getConditionLabel(condition: string) {
    return conditionOptions.find((c) => c.value === condition)?.label || condition;
}

function getStatusClass(status: string) {
    switch (status) {
        case "STOCK":
            return "bg-emerald-50 text-emerald-700 border-emerald-200";
        case "ASSIGNED":
            return "bg-blue-50 text-blue-700 border-blue-200";
        case "IN_REPAIR":
            return "bg-amber-50 text-amber-700 border-amber-200";
        case "WRITTEN_OFF":
            return "bg-slate-100 text-slate-700 border-slate-200";
        case "LOST":
            return "bg-red-50 text-red-700 border-red-200";
        default:
            return "bg-slate-100 text-slate-700 border-slate-200";
    }
}

function money(value: number | null) {
    if (value === null || value === undefined) return "-";
    return `${value.toLocaleString("az-AZ")} ₼`;
}

function textValue(value: unknown) {
    return String(value || "").toLowerCase();
}

export default function DashboardPage() {
    const [profile, setProfile] = useState<CurrentProfile | null>(null);
    const [permissionList, setPermissionList] = useState<string[]>([]);

    const [assets, setAssets] = useState<Asset[]>([]);
    const [companies, setCompanies] = useState<Company[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [loading, setLoading] = useState(true);

    const [search, setSearch] = useState("");
    const [companyFilter, setCompanyFilter] = useState("ALL");
    const [categoryFilter, setCategoryFilter] = useState("ALL");
    const [statusFilter, setStatusFilter] = useState("ALL");
    const [conditionFilter, setConditionFilter] = useState("ALL");

    const [sortBy, setSortBy] = useState<SortKey>("inventory_code");
    const [sortDir, setSortDir] = useState<SortDir>("asc");

    const canViewInventory = can(permissionList, "inventory.view");
    const viewAllCompanies = canViewAllCompanies(profile);

    async function getAllowedCompanyIds(profileData: CurrentProfile | null) {
        if (!profileData) return [];
        if (canViewAllCompanies(profileData)) return null;

        const { data, error } = await supabase
            .from("user_company_access")
            .select("company_id")
            .eq("user_id", profileData.id);

        if (error) {
            console.error("Allowed company error:", error);
            return profileData.company_id ? [profileData.company_id] : [];
        }

        const ids = (data || [])
            .map((row) => row.company_id as string)
            .filter(Boolean);

        return ids.length > 0
            ? ids
            : profileData.company_id
                ? [profileData.company_id]
                : [];
    }

    async function loadDashboard() {
        setLoading(true);

        const profileData = await getCurrentProfile();
        setProfile(profileData);

        const permissions = await getUserPermissions(profileData);
        setPermissionList(permissions);

        if (!can(permissions, "inventory.view")) {
            setAssets([]);
            setCompanies([]);
            setCategories([]);
            setLoading(false);
            return;
        }

        const allowedCompanyIds = await getAllowedCompanyIds(profileData);

        let assetsQuery = supabase
            .from("assets")
            .select(`
        id,
        inventory_code,
        name,
        brand,
        model,
        serial_number,
        location,
        assigned_person,
        assigned_user_id,
        status,
        condition,
        current_value,
        company_id,
        category_id,
        subcategory_id,
asset_subcategories:subcategory_id (
  name,
  slug
),
        companies (name),
        asset_categories (name, slug),
        profiles:assigned_user_id (full_name, email)
      `)
            .order("created_at", { ascending: false });

        let companiesQuery = supabase
            .from("companies")
            .select("id, name")
            .eq("status", "ACTIVE")
            .order("name", { ascending: true });

        if (Array.isArray(allowedCompanyIds)) {
            if (allowedCompanyIds.length === 0) {
                setAssets([]);
                setCompanies([]);
                setCategories([]);
                setLoading(false);
                return;
            }

            assetsQuery = assetsQuery.in("company_id", allowedCompanyIds);
            companiesQuery = companiesQuery.in("id", allowedCompanyIds);
        }

        const [assetsRes, companiesRes, categoriesRes] = await Promise.all([
            assetsQuery,
            companiesQuery,
            supabase
                .from("asset_categories")
                .select("id, name")
                .order("name", { ascending: true }),
        ]);

        if (assetsRes.error) {
            console.error("Dashboard assets error:", assetsRes.error);
            alert("Dashboard məlumatları yüklənmədi");
            setLoading(false);
            return;
        }

        if (companiesRes.error) console.error("Companies error:", companiesRes.error);
        if (categoriesRes.error) console.error("Categories error:", categoriesRes.error);

        setAssets((assetsRes.data || []) as unknown as Asset[]);
        setCompanies(companiesRes.data || []);
        setCategories(categoriesRes.data || []);
        setLoading(false);
    }

    useEffect(() => {
        loadDashboard();
    }, []);

    function getSortValue(asset: Asset, key: SortKey) {
        switch (key) {
            case "company":
                return asset.companies?.name || "";
            case "category":
                return asset.asset_categories?.name || "";
            case "subcategory":
                return asset.asset_subcategories?.name || "";
            case "brandModel":
                return `${asset.brand || ""} ${asset.model || ""}`;
            case "assigned":
                return (
                    asset.profiles?.full_name ||
                    asset.profiles?.email ||
                    asset.assigned_person ||
                    ""
                );
            case "current_value":
                return asset.current_value || 0;
            default:
                return asset[key] || "";
        }
    }

    function toggleSort(key: SortKey) {
        if (sortBy === key) {
            setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
        } else {
            setSortBy(key);
            setSortDir("asc");
        }
    }

    const filteredAssets = useMemo(() => {
        const q = search.trim().toLowerCase();

        const list = assets.filter((asset) => {
            const assignedText =
                asset.profiles?.full_name ||
                asset.profiles?.email ||
                asset.assigned_person ||
                "";

            const searchable = [
                asset.inventory_code,
                asset.name,
                asset.brand,
                asset.model,
                asset.serial_number,
                asset.location,
                asset.companies?.name,
                asset.asset_subcategories?.name,
                asset.asset_categories?.name,
                assignedText,
                getStatusLabel(asset.status),
                getConditionLabel(asset.condition),
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();

            return (
                (!q || searchable.includes(q)) &&
                (companyFilter === "ALL" || asset.company_id === companyFilter) &&
                (categoryFilter === "ALL" || asset.category_id === categoryFilter) &&
                (statusFilter === "ALL" || asset.status === statusFilter) &&
                (conditionFilter === "ALL" || asset.condition === conditionFilter)
            );
        });

        return [...list].sort((a, b) => {
            const av = getSortValue(a, sortBy);
            const bv = getSortValue(b, sortBy);

            if (typeof av === "number" && typeof bv === "number") {
                return sortDir === "asc" ? av - bv : bv - av;
            }

            const result = textValue(av).localeCompare(textValue(bv), "az");
            return sortDir === "asc" ? result : -result;
        });
    }, [
        assets,
        search,
        companyFilter,
        categoryFilter,
        statusFilter,
        conditionFilter,
        sortBy,
        sortDir,
    ]);

    const stats = useMemo(() => {
        const totalValue = filteredAssets.reduce(
            (sum, asset) => sum + (asset.current_value || 0),
            0
        );

        return {
            total: filteredAssets.length,
            stock: filteredAssets.filter((a) => a.status === "STOCK").length,
            assigned: filteredAssets.filter((a) => a.status === "ASSIGNED").length,
            repair: filteredAssets.filter((a) => a.status === "IN_REPAIR").length,
            passive: filteredAssets.filter((a) =>
                ["WRITTEN_OFF", "LOST"].includes(a.status)
            ).length,
            totalValue,
        };
    }, [filteredAssets]);

    function resetFilters() {
        setSearch("");
        setCompanyFilter("ALL");
        setCategoryFilter("ALL");
        setStatusFilter("ALL");
        setConditionFilter("ALL");
    }

    function handleExportExcel() {
        const rows = filteredAssets.map((asset) => ({
            "İnventar kodu": asset.inventory_code,
            Ad: asset.name,
            Şirkət: asset.companies?.name || "",
            Kateqoriya: asset.asset_categories?.name || "",
            "Alt kateqoriya": asset.asset_subcategories?.name || "",
            Marka: asset.brand || "",
            Model: asset.model || "",
            "Seriya nömrəsi": asset.serial_number || "",
            Yerləşmə: asset.location || "",
            "Təhkim olunan":
                asset.profiles?.full_name ||
                asset.profiles?.email ||
                asset.assigned_person ||
                "",
            Status: getStatusLabel(asset.status),
            Vəziyyət: getConditionLabel(asset.condition),
            Dəyər: asset.current_value || "",
        }));

        const worksheet = XLSX.utils.json_to_sheet(rows);
        const workbook = XLSX.utils.book_new();

        XLSX.utils.book_append_sheet(workbook, worksheet, "Dashboard");
        XLSX.writeFile(workbook, "dashboard-inventar.xlsx");
    }

    if (loading) {
        return (
            <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
                Yüklənir...
            </div>
        );
    }

    if (!canViewInventory) {
        return (
            <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
                Dashboard inventar məlumatlarını görmək üçün yetkiniz yoxdur.
            </div>
        );
    }

    return (
        <div className="space-y-6 text-slate-900">
            <div className="rounded-2xl border bg-white p-6 shadow-sm">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                        <p className="text-sm font-semibold text-blue-600">
                            İnventarizasiya Sistemi
                        </p>
                        <h1 className="mt-1 text-3xl font-bold tracking-tight">
                            Dashboard
                        </h1>
                        <p className="mt-2 text-sm text-slate-500">
                            Xoş gəlmisiniz,{" "}
                            <b>{profile?.full_name || profile?.email || "istifadəçi"}</b>.
                            {viewAllCompanies
                                ? " Bütün şirkətlər üzrə inventar məlumatları göstərilir."
                                : " Seçilmiş şirkətlər üzrə inventar məlumatları göstərilir."}
                        </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <span className="rounded-full bg-blue-50 px-4 py-2 text-xs font-bold text-blue-700 ring-1 ring-blue-200">
                            {profile?.role || "-"}
                        </span>
                        <span className="rounded-full bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 ring-1 ring-slate-200">
                            {profile?.access_scope || "-"}
                        </span>
                    </div>
                </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                <StatCard
                    title="Ümumi inventar"
                    value={stats.total}
                    description="Filter nəticəsi"
                    tone="blue"
                />
                <StatCard
                    title="Stokda"
                    value={stats.stock}
                    description="Hazır inventarlar"
                    tone="emerald"
                />
                <StatCard
                    title="Təhkim olunub"
                    value={stats.assigned}
                    description="İstifadəyə verilən"
                    tone="indigo"
                />
                <StatCard
                    title="Təmirdə"
                    value={stats.repair}
                    description="Servisdə olanlar"
                    tone="amber"
                />
                <StatCard
                    title="Ümumi dəyər"
                    value={money(stats.totalValue)}
                    description="Mövcud dəyər cəmi"
                    tone="purple"
                />
            </div>

            <div className="rounded-2xl border bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                        <h2 className="text-lg font-bold">Filterlər</h2>
                        <p className="text-sm text-slate-500">
                            Məlumatları axtarış, şirkət, kateqoriya, status və vəziyyətə görə süz.
                        </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <button
                            onClick={resetFilters}
                            className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                        >
                            Sıfırla
                        </button>

                        <button
                            onClick={handleExportExcel}
                            className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
                        >
                            Excel export
                        </button>
                    </div>
                </div>

                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                    <input
                        className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-blue-400"
                        placeholder="Axtar: kod, ad, marka, serial..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />

                    <select
                        className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-blue-400"
                        value={companyFilter}
                        onChange={(e) => setCompanyFilter(e.target.value)}
                    >
                        <option value="ALL">Bütün şirkətlər</option>
                        {companies.map((company) => (
                            <option key={company.id} value={company.id}>
                                {company.name}
                            </option>
                        ))}
                    </select>

                    <select
                        className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-blue-400"
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                    >
                        <option value="ALL">Bütün kateqoriyalar</option>
                        {categories.map((category) => (
                            <option key={category.id} value={category.id}>
                                {category.name}
                            </option>
                        ))}
                    </select>

                    <select
                        className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-blue-400"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                    >
                        {statusOptions.map((status) => (
                            <option key={status.value} value={status.value}>
                                {status.label}
                            </option>
                        ))}
                    </select>

                    <select
                        className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-blue-400"
                        value={conditionFilter}
                        onChange={(e) => setConditionFilter(e.target.value)}
                    >
                        {conditionOptions.map((condition) => (
                            <option key={condition.value} value={condition.value}>
                                {condition.label}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
                <div className="border-b bg-slate-50 p-5">
                    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                        <div>
                            <h2 className="text-lg font-bold">İnventar cədvəli</h2>
                            <p className="text-sm text-slate-500">
                                {filteredAssets.length} inventar göstərilir
                            </p>
                        </div>

                        <p className="text-xs font-semibold text-slate-500">
                            Başlığa kliklə sort et: {sortDir === "asc" ? "Artan" : "Azalan"}
                        </p>
                    </div>
                </div>

                {filteredAssets.length === 0 ? (
                    <div className="p-8 text-center text-slate-500">
                        Bu filter üzrə inventar yoxdur.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[1350px] text-sm">
                            <thead className="bg-white text-slate-700">
                                <tr className="border-b">
                                    <SortTh label="Kod" sortKey="inventory_code" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <SortTh label="Ad" sortKey="name" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <SortTh label="Şirkət" sortKey="company" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <SortTh label="Kateqoriya" sortKey="category" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <SortTh label="Alt kateqoriya" sortKey="subcategory" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <SortTh label="Marka/Model" sortKey="brandModel" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <SortTh label="Kateqoriya" sortKey="category" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <SortTh label="Seriya" sortKey="serial_number" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <SortTh label="Yerləşmə" sortKey="location" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <SortTh label="Təhkim" sortKey="assigned" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <SortTh label="Status" sortKey="status" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <SortTh label="Vəziyyət" sortKey="condition" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <SortTh label="Dəyər" sortKey="current_value" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
                                    <th className="p-4 text-right font-bold">Əməliyyat</th>
                                </tr>
                            </thead>

                            <tbody className="divide-y">
                                {filteredAssets.map((asset) => (
                                    <tr key={asset.id} className="hover:bg-slate-50">
                                        <td className="p-4 font-mono text-xs font-bold text-slate-700">
                                            {asset.inventory_code}
                                        </td>

                                        <td className="p-4 font-bold">{asset.name}</td>

                                        <td className="p-4">{asset.companies?.name || "-"}</td>

                                        <td className="p-4">{asset.asset_categories?.name || "-"}</td>
                                        <td className="p-4">{asset.asset_subcategories?.name || "-"}</td>
                                        <td className="p-4">
                                            {asset.brand || "-"} / {asset.model || "-"}
                                        </td>

                                        <td className="p-4">{asset.serial_number || "-"}</td>

                                        <td className="p-4">{asset.location || "-"}</td>

                                        <td className="p-4">
                                            {asset.profiles?.full_name ||
                                                asset.profiles?.email ||
                                                asset.assigned_person ||
                                                "-"}
                                        </td>

                                        <td className="p-4">
                                            <span
                                                className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${getStatusClass(
                                                    asset.status
                                                )}`}
                                            >
                                                {getStatusLabel(asset.status)}
                                            </span>
                                        </td>

                                        <td className="p-4">{getConditionLabel(asset.condition)}</td>

                                        <td className="p-4 font-bold">{money(asset.current_value)}</td>

                                        <td className="p-4 text-right">
                                            {asset.asset_categories?.slug && asset.company_id ? (
                                                <Link
                                                    href={`/dashboard/inventory/${asset.asset_categories.slug}/${asset.company_id}/${asset.id}`}
                                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                                                >
                                                    Bax
                                                </Link>
                                            ) : (
                                                "-"
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}

function StatCard({
    title,
    value,
    description,
    tone,
}: {
    title: string;
    value: string | number;
    description: string;
    tone: "blue" | "emerald" | "indigo" | "amber" | "purple";
}) {
    const toneMap = {
        blue: "bg-blue-50 text-blue-700 ring-blue-100",
        emerald: "bg-emerald-50 text-emerald-700 ring-emerald-100",
        indigo: "bg-indigo-50 text-indigo-700 ring-indigo-100",
        amber: "bg-amber-50 text-amber-700 ring-amber-100",
        purple: "bg-purple-50 text-purple-700 ring-purple-100",
    };

    return (
        <div className="rounded-2xl border bg-white p-5 shadow-sm">
            <div className={`inline-flex rounded-xl px-3 py-1 text-xs font-bold ring-1 ${toneMap[tone]}`}>
                {title}
            </div>
            <p className="mt-4 text-3xl font-black text-slate-900">{value}</p>
            <p className="mt-1 text-sm text-slate-500">{description}</p>
        </div>
    );
}

function SortTh({
    label,
    sortKey,
    sortBy,
    sortDir,
    onClick,
}: {
    label: string;
    sortKey: SortKey;
    sortBy: SortKey;
    sortDir: SortDir;
    onClick: (key: SortKey) => void;
}) {
    const active = sortBy === sortKey;

    return (
        <th
            onClick={() => onClick(sortKey)}
            className="cursor-pointer select-none p-4 text-left text-xs font-black uppercase tracking-wide text-slate-600 hover:bg-slate-50"
        >
            <span className="inline-flex items-center gap-2">
                {label}
                <span className={active ? "text-blue-600" : "text-slate-300"}>
                    {active ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
                </span>
            </span>
        </th>
    );
}