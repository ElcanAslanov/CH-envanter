"use client";

import Link from "next/link";
import * as XLSX from "xlsx";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { logAudit } from "@/lib/audit/logAudit";
import {
  getCurrentProfile,
  type CurrentProfile,
} from "@/lib/auth/getCurrentProfile";
import {
  can,
  canViewAllCompanies,
  getUserPermissions,
} from "@/lib/auth/permission";

type Asset = {
  id: string;
  inventory_code: string;
  name: string;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  purchase_date: string | null;
  purchase_price: number | null;
  current_value: number | null;
  supplier: string | null;
  warranty_end_date: string | null;
  location: string | null;
  assigned_person: string | null;
  assigned_user_id: string | null;
  subcategory_id: string | null;
  asset_subcategories?: {
    name: string | null;
    slug: string | null;
  } | null;
  profiles?: {
    full_name: string | null;
    email: string | null;
  } | null;
  status: string;
  condition: string;
  description: string | null;
};

type Category = {
  id: string;
  name: string;
};

type Subcategory = {
  id: string;
  category_id: string;
  name: string;
  slug: string;
};

type AssignUser = {
  id: string;
  full_name: string | null;
  email: string | null;
  company_id: string | null;
};

const emptyForm = {
  inventory_code: "",
  name: "",
  subcategory_id: "",
  brand: "",
  model: "",
  serial_number: "",
  purchase_date: "",
  purchase_price: "",
  current_value: "",
  supplier: "",
  warranty_end_date: "",
  location: "",
  assigned_person: "",
  assigned_user_id: "",
  status: "STOCK",
  condition: "GOOD",
  description: "",
};

function getStatusLabel(status: string) {
  switch (status) {
    case "STOCK":
      return "Stokda";
    case "ASSIGNED":
      return "Təhkim olunub";
    case "IN_REPAIR":
      return "Təmirdə";
    case "WRITTEN_OFF":
      return "Silinib";
    case "LOST":
      return "İtib";
    default:
      return status;
  }
}

function getStatusClass(status: string) {
  switch (status) {
    case "STOCK":
      return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    case "ASSIGNED":
      return "bg-blue-50 text-blue-700 ring-blue-200";
    case "IN_REPAIR":
      return "bg-amber-50 text-amber-700 ring-amber-200";
    case "WRITTEN_OFF":
      return "bg-slate-100 text-slate-700 ring-slate-200";
    case "LOST":
      return "bg-red-50 text-red-700 ring-red-200";
    default:
      return "bg-slate-100 text-slate-700 ring-slate-200";
  }
}

function getConditionLabel(condition: string) {
  switch (condition) {
    case "NEW":
      return "Yeni";
    case "GOOD":
      return "Yaxşı";
    case "USED":
      return "İstifadə olunmuş";
    case "DAMAGED":
      return "Zədələnmiş";
    default:
      return condition;
  }
}

function money(value: number | null) {
  if (value === null || value === undefined) return "-";
  return `${value.toLocaleString("az-AZ")} ₼`;
}

export default function InventoryCompanyPage() {
  const params = useParams();

  const categorySlug = params.categorySlug as string;
  const companyId = params.companyId as string;

  const [profile, setProfile] = useState<CurrentProfile | null>(null);
  const [permissionList, setPermissionList] = useState<string[]>([]);
  const [accessDenied, setAccessDenied] = useState(false);

  const [category, setCategory] = useState<Category | null>(null);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [companyName, setCompanyName] = useState("");
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assignUsers, setAssignUsers] = useState<AssignUser[]>([]);
  const [loading, setLoading] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [form, setForm] = useState(emptyForm);

  const canViewAsset = can(permissionList, "inventory.view");
  const canCreateAsset = can(permissionList, "inventory.create");
  const canEditAsset = can(permissionList, "inventory.edit");
  const canDeleteAsset = can(permissionList, "inventory.delete");

  const stats = useMemo(() => {
    return {
      total: assets.length,
      stock: assets.filter((a) => a.status === "STOCK").length,
      assigned: assets.filter((a) => a.status === "ASSIGNED").length,
      repair: assets.filter((a) => a.status === "IN_REPAIR").length,
      writtenOff: assets.filter((a) => a.status === "WRITTEN_OFF").length,
    };
  }, [assets]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();

    return assets.filter((asset) => {
      const matchesStatus =
        statusFilter === "ALL" || asset.status === statusFilter;

      const searchable = [
        asset.inventory_code,
        asset.name,
        asset.asset_subcategories?.name,
        asset.brand,
        asset.model,
        asset.serial_number,
        asset.location,
        asset.profiles?.full_name,
        asset.profiles?.email,
        asset.assigned_person,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch = !q || searchable.includes(q);

      return matchesStatus && matchesSearch;
    });
  }, [assets, search, statusFilter]);

  async function getAllowedCompanyIds(profileData: CurrentProfile | null) {
    if (!profileData) return [];

    if (canViewAllCompanies(profileData)) {
      return null;
    }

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

    if (ids.length > 0) return ids;

    return profileData.company_id ? [profileData.company_id] : [];
  }

  async function loadData() {
    setLoading(true);
    setAccessDenied(false);

    const profileData = await getCurrentProfile();
    setProfile(profileData);

    const permissions = await getUserPermissions(profileData);
    setPermissionList(permissions);

    if (!can(permissions, "inventory.view")) {
      setAccessDenied(true);
      setLoading(false);
      return;
    }

    const allowedCompanyIds = await getAllowedCompanyIds(profileData);

    if (Array.isArray(allowedCompanyIds) && !allowedCompanyIds.includes(companyId)) {
      setAccessDenied(true);
      setLoading(false);
      return;
    }

    const { data: categoryData, error: categoryError } = await supabase
      .from("asset_categories")
      .select("id, name")
      .eq("slug", categorySlug)
      .single();

    if (categoryError || !categoryData) {
      console.error("Category error:", categoryError);
      alert("Kateqoriya tapılmadı");
      setLoading(false);
      return;
    }

    setCategory(categoryData);

    const { data: subcategoryData, error: subcategoryError } = await supabase
      .from("asset_subcategories")
      .select("id, category_id, name, slug")
      .eq("category_id", categoryData.id)
      .order("name", { ascending: true });

    if (subcategoryError) {
      console.error("Subcategories error:", subcategoryError);
    }

    setSubcategories(subcategoryData || []);

    const { data: companyData, error: companyError } = await supabase
      .from("companies")
      .select("id, name")
      .eq("id", companyId)
      .single();

    if (companyError || !companyData) {
      console.error("Company error:", companyError);
      alert("Şirkət tapılmadı");
      setLoading(false);
      return;
    }

    setCompanyName(companyData.name);

    const { data: usersData, error: usersError } = await supabase
      .from("profiles")
      .select("id, full_name, email, company_id")
      .eq("company_id", companyId)
      .order("full_name", { ascending: true });

    if (usersError) {
      console.error("Assign users error:", usersError);
    }

    setAssignUsers(usersData || []);

    const { data: assetsData, error: assetsError } = await supabase
      .from("assets")
      .select(`
        id,
        inventory_code,
        name,
        brand,
        model,
        serial_number,
        purchase_date,
        purchase_price,
        current_value,
        supplier,
        warranty_end_date,
        location,
        assigned_person,
        assigned_user_id,
        subcategory_id,
        asset_subcategories:subcategory_id (
          name,
          slug
        ),
        profiles:assigned_user_id (
          full_name,
          email
        ),
        status,
        condition,
        description
      `)
      .eq("company_id", companyId)
      .eq("category_id", categoryData.id)
      .order("created_at", { ascending: false });

    if (assetsError) {
      console.error("Assets error:", assetsError);
      alert("İnventarlar yüklənmədi");
    }

    setAssets((assetsData || []) as unknown as Asset[]);
    setLoading(false);
  }

  function resetForm() {
    setForm(emptyForm);
    setEditingAssetId(null);
    setDeletingAssetId(null);
    setShowForm(false);
  }

  async function handleCreateAsset(e: React.FormEvent) {
    e.preventDefault();

    if (!canCreateAsset) {
      alert("İnventar əlavə etmək üçün yetkiniz yoxdur");
      return;
    }

    if (!category) {
      alert("Kateqoriya tapılmadı");
      return;
    }

    if (!form.inventory_code.trim() || !form.name.trim()) {
      alert("İnventar kodu və ad vacibdir");
      return;
    }

    setSaving(true);

    const { data: createdAsset, error } = await supabase
      .from("assets")
      .insert({
        company_id: companyId,
        category_id: category.id,
        subcategory_id: form.subcategory_id || null,
        inventory_code: form.inventory_code.trim(),
        name: form.name.trim(),
        brand: form.brand.trim() || null,
        model: form.model.trim() || null,
        serial_number: form.serial_number.trim() || null,
        description: form.description.trim() || null,
        purchase_date: form.purchase_date || null,
        purchase_price: form.purchase_price ? Number(form.purchase_price) : null,
        current_value: form.current_value ? Number(form.current_value) : null,
        supplier: form.supplier.trim() || null,
        warranty_end_date: form.warranty_end_date || null,
        location: form.location.trim() || null,
        assigned_person: form.assigned_person.trim() || null,
        assigned_user_id: form.assigned_user_id || null,
        status: form.status,
        condition: form.condition,
      })
      .select("id, name, inventory_code")
      .single();

    setSaving(false);

    if (error) {
      console.error("Create asset error:", error);
      alert(JSON.stringify(error));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "CREATE_ASSET",
      entity_type: "ASSET",
      entity_id: createdAsset?.id,
      description: `Yeni inventar əlavə olundu: ${form.name}`,
      new_data: {
        ...form,
        company_id: companyId,
        category_id: category.id,
      },
    });

    resetForm();
    await loadData();
    alert("İnventar əlavə olundu");
  }

  function startEditAsset(asset: Asset) {
    if (!canEditAsset) {
      alert("İnventar düzəltmək üçün yetkiniz yoxdur");
      return;
    }

    setEditingAssetId(asset.id);
    setDeletingAssetId(null);
    setShowForm(true);

    setForm({
      inventory_code: asset.inventory_code || "",
      name: asset.name || "",
      subcategory_id: asset.subcategory_id || "",
      brand: asset.brand || "",
      model: asset.model || "",
      serial_number: asset.serial_number || "",
      purchase_date: asset.purchase_date || "",
      purchase_price: asset.purchase_price ? String(asset.purchase_price) : "",
      current_value: asset.current_value ? String(asset.current_value) : "",
      supplier: asset.supplier || "",
      warranty_end_date: asset.warranty_end_date || "",
      location: asset.location || "",
      assigned_person: asset.assigned_person || "",
      assigned_user_id: asset.assigned_user_id || "",
      status: asset.status || "STOCK",
      condition: asset.condition || "GOOD",
      description: asset.description || "",
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleUpdateAsset(e: React.FormEvent) {
    e.preventDefault();

    if (!canEditAsset) {
      alert("İnventar düzəltmək üçün yetkiniz yoxdur");
      return;
    }

    if (!editingAssetId) return;

    if (!form.inventory_code.trim() || !form.name.trim()) {
      alert("İnventar kodu və ad vacibdir");
      return;
    }

    const oldAsset = assets.find((asset) => asset.id === editingAssetId);

    setSaving(true);

    const { error } = await supabase
      .from("assets")
      .update({
        inventory_code: form.inventory_code.trim(),
        name: form.name.trim(),
        subcategory_id: form.subcategory_id || null,
        brand: form.brand.trim() || null,
        model: form.model.trim() || null,
        serial_number: form.serial_number.trim() || null,
        description: form.description.trim() || null,
        purchase_date: form.purchase_date || null,
        purchase_price: form.purchase_price ? Number(form.purchase_price) : null,
        current_value: form.current_value ? Number(form.current_value) : null,
        supplier: form.supplier.trim() || null,
        warranty_end_date: form.warranty_end_date || null,
        location: form.location.trim() || null,
        assigned_person: form.assigned_person.trim() || null,
        assigned_user_id: form.assigned_user_id || null,
        status: form.status,
        condition: form.condition,
        updated_at: new Date().toISOString(),
      })
      .eq("id", editingAssetId);

    setSaving(false);

    if (error) {
      console.error("Update asset error:", error);
      alert(JSON.stringify(error));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "UPDATE_ASSET",
      entity_type: "ASSET",
      entity_id: editingAssetId,
      description: `İnventar yeniləndi: ${form.name}`,
      old_data: oldAsset || null,
      new_data: form,
    });

    resetForm();
    await loadData();
    alert("İnventar yeniləndi");
  }

  async function handleDeleteAsset() {
    if (!canDeleteAsset) {
      alert("İnventar silmək üçün yetkiniz yoxdur");
      return;
    }

    if (!deletingAssetId) return;

    const confirmed = window.confirm("Bu inventarı silmək istədiyinizə əminsiniz?");
    if (!confirmed) return;

    const deletingAsset = assets.find((asset) => asset.id === deletingAssetId);

    setSaving(true);

    const { error } = await supabase
      .from("assets")
      .delete()
      .eq("id", deletingAssetId);

    setSaving(false);

    if (error) {
      console.error("Delete asset error:", error);
      alert(JSON.stringify(error));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "DELETE_ASSET",
      entity_type: "ASSET",
      entity_id: deletingAssetId,
      description: `İnventar silindi: ${deletingAsset?.name || deletingAssetId}`,
      old_data: deletingAsset || null,
    });

    setDeletingAssetId(null);
    await loadData();
    alert("İnventar silindi");
  }

  function handleExportExcel() {
    const rows = filteredAssets.map((asset) => ({
      "İnventar kodu": asset.inventory_code,
      Ad: asset.name,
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
      "Alış qiyməti": asset.purchase_price || "",
      "Mövcud dəyər": asset.current_value || "",
      Təchizatçı: asset.supplier || "",
      Qeyd: asset.description || "",
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(workbook, worksheet, "Inventarlar");

    XLSX.writeFile(
      workbook,
      `${category?.name || "inventar"}-${companyName || "sirket"}.xlsx`
    );
  }

  useEffect(() => {
    loadData();
  }, [categorySlug, companyId]);

  if (loading) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
        Yüklənir...
      </div>
    );
  }

  if (accessDenied || !canViewAsset) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-600 shadow-sm">
        Bu səhifəyə baxmaq üçün yetkiniz yoxdur.
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-900">
      <div className="rounded-2xl border bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm font-medium text-slate-500">İnventar bölməsi</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">
              {category?.name}
            </h1>
            <p className="mt-2 text-slate-500">{companyName}</p>

            {!canCreateAsset && !canEditAsset && !canDeleteAsset && (
              <p className="mt-3 inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                Yalnız baxış rejimi
              </p>
            )}
          </div>

          {canCreateAsset && (
            <button
              onClick={() => {
                if (showForm) resetForm();
                else setShowForm(true);
              }}
              className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              {showForm ? "Formu bağla" : "+ İnventar əlavə et"}
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Ümumi</p>
          <p className="mt-2 text-3xl font-bold">{stats.total}</p>
        </div>

        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Stokda</p>
          <p className="mt-2 text-3xl font-bold text-emerald-600">{stats.stock}</p>
        </div>

        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Təhkim olunub</p>
          <p className="mt-2 text-3xl font-bold text-blue-600">{stats.assigned}</p>
        </div>

        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">Təmirdə</p>
          <p className="mt-2 text-3xl font-bold text-amber-600">{stats.repair}</p>
        </div>
      </div>

      {showForm && (editingAssetId ? canEditAsset : canCreateAsset) && (
        <form
          onSubmit={editingAssetId ? handleUpdateAsset : handleCreateAsset}
          className="rounded-2xl border bg-white p-6 shadow-sm"
        >
          <div className="mb-5 flex items-center justify-between border-b pb-4">
            <div>
              <h2 className="text-xl font-bold">
                {editingAssetId ? "İnventarı düzəlt" : "Yeni inventar"}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Əsas məlumatları doldur və yadda saxla.
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="İnventar kodu *"
              value={form.inventory_code}
              onChange={(e) =>
                setForm({ ...form, inventory_code: e.target.value })
              }
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="Ad *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />

            <select
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              value={form.subcategory_id}
              onChange={(e) =>
                setForm({ ...form, subcategory_id: e.target.value })
              }
            >
              <option value="">Alt kateqoriya seç</option>
              {subcategories.map((subcategory) => (
                <option key={subcategory.id} value={subcategory.id}>
                  {subcategory.name}
                </option>
              ))}
            </select>

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="Marka"
              value={form.brand}
              onChange={(e) => setForm({ ...form, brand: e.target.value })}
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="Model"
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="Seriya nömrəsi"
              value={form.serial_number}
              onChange={(e) =>
                setForm({ ...form, serial_number: e.target.value })
              }
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              type="date"
              value={form.purchase_date}
              onChange={(e) =>
                setForm({ ...form, purchase_date: e.target.value })
              }
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              type="number"
              placeholder="Alış qiyməti"
              value={form.purchase_price}
              onChange={(e) =>
                setForm({ ...form, purchase_price: e.target.value })
              }
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              type="number"
              placeholder="Mövcud dəyər"
              value={form.current_value}
              onChange={(e) =>
                setForm({ ...form, current_value: e.target.value })
              }
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="Təchizatçı"
              value={form.supplier}
              onChange={(e) => setForm({ ...form, supplier: e.target.value })}
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              type="date"
              value={form.warranty_end_date}
              onChange={(e) =>
                setForm({ ...form, warranty_end_date: e.target.value })
              }
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="Yerləşmə"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
            />

            <select
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              value={form.assigned_user_id}
              onChange={(e) =>
                setForm({ ...form, assigned_user_id: e.target.value })
              }
            >
              <option value="">Təhkim olunan user seç</option>
              {assignUsers.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.full_name || user.email || "Adsız istifadəçi"}
                </option>
              ))}
            </select>

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="Əlavə təhkim qeydi"
              value={form.assigned_person}
              onChange={(e) =>
                setForm({ ...form, assigned_person: e.target.value })
              }
            />

            <select
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="STOCK">Stokda</option>
              <option value="ASSIGNED">Təhkim olunub</option>
              <option value="IN_REPAIR">Təmirdə</option>
              <option value="WRITTEN_OFF">Silinib</option>
              <option value="LOST">İtib</option>
            </select>

            <select
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              value={form.condition}
              onChange={(e) => setForm({ ...form, condition: e.target.value })}
            >
              <option value="NEW">Yeni</option>
              <option value="GOOD">Yaxşı</option>
              <option value="USED">İstifadə olunmuş</option>
              <option value="DAMAGED">Zədələnmiş</option>
            </select>
          </div>

          <textarea
            className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
            placeholder="Qeyd / təsvir"
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />

          <div className="mt-5 flex gap-3">
            <button
              disabled={saving}
              className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving
                ? "Yadda saxlanılır..."
                : editingAssetId
                  ? "Yenilə"
                  : "Əlavə et"}
            </button>

            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border bg-white px-5 py-3 text-sm font-semibold"
            >
              Ləğv et
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border bg-white shadow-sm">
        <div className="border-b p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-bold">İnventar siyahısı</h2>
              <p className="text-sm text-slate-500">
                {filteredAssets.length} nəticə göstərilir
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-slate-400 sm:w-72"
                placeholder="Axtar: kod, ad, marka, alt kateqoriya..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              <select
                className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-slate-400"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="ALL">Bütün statuslar</option>
                <option value="STOCK">Stokda</option>
                <option value="ASSIGNED">Təhkim olunub</option>
                <option value="IN_REPAIR">Təmirdə</option>
                <option value="WRITTEN_OFF">Silinib</option>
                <option value="LOST">İtib</option>
              </select>

              <button
                onClick={handleExportExcel}
                className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Excel export
              </button>
            </div>
          </div>
        </div>

        {filteredAssets.length === 0 ? (
          <div className="p-8 text-center text-slate-500">
            Bu filter üzrə inventar yoxdur.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1220px] text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-4 text-left font-semibold">Kod</th>
                  <th className="p-4 text-left font-semibold">Ad</th>
                  <th className="p-4 text-left font-semibold">Alt kateqoriya</th>
                  <th className="p-4 text-left font-semibold">Marka/Model</th>
                  <th className="p-4 text-left font-semibold">Seriya</th>
                  <th className="p-4 text-left font-semibold">Yerləşmə</th>
                  <th className="p-4 text-left font-semibold">Təhkim</th>
                  <th className="p-4 text-left font-semibold">Dəyər</th>
                  <th className="p-4 text-left font-semibold">Status</th>
                  <th className="p-4 text-left font-semibold">Vəziyyət</th>
                  <th className="p-4 text-right font-semibold">Əməliyyat</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {filteredAssets.map((asset) => (
                  <tr key={asset.id} className="hover:bg-slate-50">
                    <td className="p-4 font-mono text-xs font-semibold text-slate-700">
                      {asset.inventory_code}
                    </td>

                    <td className="p-4">
                      <p className="font-semibold">{asset.name}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {asset.supplier || "Təchizatçı qeyd olunmayıb"}
                      </p>
                    </td>

                    <td className="p-4">
                      {asset.asset_subcategories?.name || "-"}
                    </td>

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

                    <td className="p-4">{money(asset.current_value)}</td>

                    <td className="p-4">
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ring-1 ${getStatusClass(
                          asset.status
                        )}`}
                      >
                        {getStatusLabel(asset.status)}
                      </span>
                    </td>

                    <td className="p-4">{getConditionLabel(asset.condition)}</td>

                    <td className="p-4 text-right">
                      <div className="flex justify-end gap-2">
                        <Link
                          href={`/dashboard/inventory/${categorySlug}/${companyId}/${asset.id}`}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Bax
                        </Link>

                        {canEditAsset && (
                          <button
                            onClick={() => startEditAsset(asset)}
                            className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            Düzəlt
                          </button>
                        )}

                        {canDeleteAsset && (
                          <button
                            onClick={() => setDeletingAssetId(asset.id)}
                            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                          >
                            Sil
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {deletingAssetId && canDeleteAsset && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 shadow-sm">
          <p className="font-bold text-red-700">
            İnventarı silmək istəyirsiniz?
          </p>
          <p className="mt-1 text-sm text-red-600">
            Bu əməliyyat geri qaytarılmayacaq.
          </p>

          <div className="mt-4 flex gap-3">
            <button
              onClick={handleDeleteAsset}
              disabled={saving}
              className="rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving ? "Silinir..." : "Bəli, sil"}
            </button>

            <button
              onClick={() => setDeletingAssetId(null)}
              className="rounded-xl border bg-white px-5 py-3 text-sm font-semibold"
            >
              Ləğv et
            </button>
          </div>
        </div>
      )}
    </div>
  );
}