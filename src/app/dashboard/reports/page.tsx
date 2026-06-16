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

export default function ReportsPage() {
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

  const canViewReports = can(permissionList, "reports.view");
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

  async function loadReports() {
    setLoading(true);

    const profileData = await getCurrentProfile();
    setProfile(profileData);

    const permissions = await getUserPermissions(profileData);
    setPermissionList(permissions);

    if (!can(permissions, "reports.view")) {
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
      console.error("Reports assets error:", assetsRes.error);
      alert("Hesabat məlumatları yüklənmədi");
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
    loadReports();
  }, []);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();

    return assets.filter((asset) => {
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
  }, [assets, search, companyFilter, categoryFilter, statusFilter, conditionFilter]);

  const stats = useMemo(() => {
    const totalValue = filteredAssets.reduce(
      (sum, asset) => sum + (asset.current_value || 0),
      0
    );

    const byCompany = companies.map((company) => {
      const list = filteredAssets.filter((asset) => asset.company_id === company.id);
      return {
        company,
        total: list.length,
        value: list.reduce((sum, asset) => sum + (asset.current_value || 0), 0),
      };
    });

    const byCategory = categories.map((category) => {
      const list = filteredAssets.filter((asset) => asset.category_id === category.id);
      return {
        category,
        total: list.length,
        value: list.reduce((sum, asset) => sum + (asset.current_value || 0), 0),
      };
    });

    return {
      total: filteredAssets.length,
      stock: filteredAssets.filter((a) => a.status === "STOCK").length,
      assigned: filteredAssets.filter((a) => a.status === "ASSIGNED").length,
      repair: filteredAssets.filter((a) => a.status === "IN_REPAIR").length,
      passive: filteredAssets.filter((a) =>
        ["WRITTEN_OFF", "LOST"].includes(a.status)
      ).length,
      totalValue,
      byCompany,
      byCategory,
    };
  }, [filteredAssets, companies, categories]);

  function resetFilters() {
    setSearch("");
    setCompanyFilter("ALL");
    setCategoryFilter("ALL");
    setStatusFilter("ALL");
    setConditionFilter("ALL");
  }

  function exportAssets() {
    const rows = filteredAssets.map((asset) => ({
      "İnventar kodu": asset.inventory_code,
      Ad: asset.name,
      Şirkət: asset.companies?.name || "",
      Kateqoriya: asset.asset_categories?.name || "",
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

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(wb, ws, "Inventar hesabatı");
    XLSX.writeFile(wb, "inventar-hesabati.xlsx");
  }

  function exportSummary() {
    const companyRows = stats.byCompany.map((item) => ({
      Bölmə: "Şirkət",
      Ad: item.company.name,
      Say: item.total,
      Dəyər: item.value,
    }));

    const categoryRows = stats.byCategory.map((item) => ({
      Bölmə: "Kateqoriya",
      Ad: item.category.name,
      Say: item.total,
      Dəyər: item.value,
    }));

    const statusRows = [
      { Bölmə: "Status", Ad: "Stokda", Say: stats.stock, Dəyər: "" },
      { Bölmə: "Status", Ad: "Təhkim olunub", Say: stats.assigned, Dəyər: "" },
      { Bölmə: "Status", Ad: "Təmirdə", Say: stats.repair, Dəyər: "" },
      { Bölmə: "Status", Ad: "Silinib/İtib", Say: stats.passive, Dəyər: "" },
    ];

    const ws = XLSX.utils.json_to_sheet([
      ...companyRows,
      ...categoryRows,
      ...statusRows,
    ]);

    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(wb, ws, "Xülasə");
    XLSX.writeFile(wb, "inventar-xulase.xlsx");
  }

  if (loading) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
        Yüklənir...
      </div>
    );
  }

  if (!canViewReports) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
        Hesabatlara baxmaq üçün yetkiniz yoxdur.
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-900">
      <div className="rounded-2xl border bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm font-semibold text-blue-600">Hesabatlar</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">
              İnventar hesabatları
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              {viewAllCompanies
                ? "Bütün şirkətlər üzrə hesabatlar."
                : "Seçilmiş şirkətlər üzrə hesabatlar."}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={exportSummary}
              className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Xülasə export
            </button>

            <button
              onClick={exportAssets}
              className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Tam inventar export
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <StatCard title="Ümumi inventar" value={stats.total} tone="blue" />
        <StatCard title="Stokda" value={stats.stock} tone="emerald" />
        <StatCard title="Təhkim olunub" value={stats.assigned} tone="indigo" />
        <StatCard title="Təmirdə" value={stats.repair} tone="amber" />
        <StatCard title="Ümumi dəyər" value={money(stats.totalValue)} tone="purple" />
      </div>

      <div className="rounded-2xl border bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-bold">Filterlər</h2>
            <p className="text-sm text-slate-500">
              Hesabatı şirkət, kateqoriya, status və vəziyyətə görə süz.
            </p>
          </div>

          <button
            onClick={resetFilters}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Sıfırla
          </button>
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

      <div className="grid gap-4 xl:grid-cols-2">
        <SummaryTable
          title="Şirkət üzrə hesabat"
          rows={stats.byCompany.map((item) => ({
            name: item.company.name,
            total: item.total,
            value: item.value,
          }))}
        />

        <SummaryTable
          title="Kateqoriya üzrə hesabat"
          rows={stats.byCategory.map((item) => ({
            name: item.category.name,
            total: item.total,
            value: item.value,
          }))}
        />
      </div>

      <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div className="border-b bg-slate-50 p-5">
          <h2 className="text-lg font-bold">Tam inventar hesabatı</h2>
          <p className="text-sm text-slate-500">
            {filteredAssets.length} inventar göstərilir
          </p>
        </div>

        {filteredAssets.length === 0 ? (
          <div className="p-8 text-center text-slate-500">
            Bu filter üzrə inventar yoxdur.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1250px] text-sm">
              <thead className="bg-white text-slate-700">
                <tr className="border-b">
                  <th className="p-4 text-left font-bold">Kod</th>
                  <th className="p-4 text-left font-bold">Ad</th>
                  <th className="p-4 text-left font-bold">Şirkət</th>
                  <th className="p-4 text-left font-bold">Kateqoriya</th>
                  <th className="p-4 text-left font-bold">Marka/Model</th>
                  <th className="p-4 text-left font-bold">Seriya</th>
                  <th className="p-4 text-left font-bold">Təhkim</th>
                  <th className="p-4 text-left font-bold">Status</th>
                  <th className="p-4 text-left font-bold">Vəziyyət</th>
                  <th className="p-4 text-left font-bold">Dəyər</th>
                  <th className="p-4 text-right font-bold">Əməliyyat</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {filteredAssets.map((asset) => (
                  <tr key={asset.id} className="hover:bg-slate-50">
                    <td className="p-4 font-mono text-xs font-bold">
                      {asset.inventory_code}
                    </td>

                    <td className="p-4 font-bold">{asset.name}</td>

                    <td className="p-4">{asset.companies?.name || "-"}</td>

                    <td className="p-4">
                      {asset.asset_categories?.name || "-"}
                    </td>

                    <td className="p-4">
                      {asset.brand || "-"} / {asset.model || "-"}
                    </td>

                    <td className="p-4">{asset.serial_number || "-"}</td>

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
  tone,
}: {
  title: string;
  value: string | number;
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
    </div>
  );
}

function SummaryTable({
  title,
  rows,
}: {
  title: string;
  rows: { name: string; total: number; value: number }[];
}) {
  return (
    <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      <div className="border-b bg-slate-50 p-5">
        <h2 className="text-lg font-bold">{title}</h2>
      </div>

      {rows.length === 0 ? (
        <div className="p-6 text-slate-500">Məlumat yoxdur.</div>
      ) : (
        <table className="w-full text-sm">
          <thead className="bg-white text-slate-600">
            <tr className="border-b">
              <th className="p-4 text-left font-bold">Ad</th>
              <th className="p-4 text-left font-bold">Say</th>
              <th className="p-4 text-left font-bold">Dəyər</th>
            </tr>
          </thead>

          <tbody className="divide-y">
            {rows.map((row) => (
              <tr key={row.name} className="hover:bg-slate-50">
                <td className="p-4 font-semibold">{row.name}</td>
                <td className="p-4">{row.total}</td>
                <td className="p-4 font-bold">{money(row.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}