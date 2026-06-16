"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { logAudit } from "@/lib/audit/logAudit";
import {
  getCurrentProfile,
  type CurrentProfile,
} from "@/lib/auth/getCurrentProfile";
import { can, getUserPermissions } from "@/lib/auth/permission";

type Company = {
  id: string;
  name: string;
  voen: string | null;
  address: string | null;
  status: string;
  created_at: string;
};

const emptyForm = {
  name: "",
  voen: "",
  address: "",
  status: "ACTIVE",
};

function statusClass(status: string) {
  return status === "ACTIVE"
    ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
    : "bg-slate-100 text-slate-700 ring-slate-200";
}

function statusLabel(status: string) {
  return status === "ACTIVE" ? "Aktiv" : "Passiv";
}

export default function CompaniesPage() {
  const [profile, setProfile] = useState<CurrentProfile | null>(null);
  const [permissionList, setPermissionList] = useState<string[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [deletingCompanyId, setDeletingCompanyId] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [form, setForm] = useState(emptyForm);

  const canManageCompanies = can(permissionList, "companies.manage");

  const filteredCompanies = useMemo(() => {
    const q = search.trim().toLowerCase();

    return companies.filter((company) => {
      const matchesStatus =
        statusFilter === "ALL" || company.status === statusFilter;

      const searchable = [
        company.name,
        company.voen,
        company.address,
        company.status,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return matchesStatus && (!q || searchable.includes(q));
    });
  }, [companies, search, statusFilter]);

  async function loadCompanies() {
    setLoading(true);

    const profileData = await getCurrentProfile();
    setProfile(profileData);

    const permissions = await getUserPermissions(profileData);
    setPermissionList(permissions);

    if (!can(permissions, "companies.manage")) {
      setCompanies([]);
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("companies")
      .select("id, name, voen, address, status, created_at")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Companies error:", error);
      alert(JSON.stringify(error));
      setLoading(false);
      return;
    }

    setCompanies(data || []);
    setLoading(false);
  }

  function resetForm() {
    setForm(emptyForm);
    setEditingCompanyId(null);
    setDeletingCompanyId(null);
    setShowForm(false);
  }

  async function handleCreateCompany(e: React.FormEvent) {
    e.preventDefault();

    if (!canManageCompanies) {
      alert("Şirkət idarə etmək üçün yetkiniz yoxdur");
      return;
    }

    if (!form.name.trim()) {
      alert("Şirkət adı vacibdir");
      return;
    }

    setSaving(true);

    const newCompany = {
      name: form.name.trim(),
      voen: form.voen.trim() || null,
      address: form.address.trim() || null,
      status: form.status,
    };

    const { data, error } = await supabase
      .from("companies")
      .insert(newCompany)
      .select("id, name, voen, address, status, created_at")
      .single();

    setSaving(false);

    if (error) {
      console.error("Create company error:", error);
      alert(JSON.stringify(error));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "CREATE_COMPANY",
      entity_type: "COMPANY",
      entity_id: data?.id,
      description: `Şirkət yaradıldı: ${newCompany.name}`,
      new_data: data || newCompany,
    });

    resetForm();
    await loadCompanies();
    alert("Şirkət əlavə olundu");
  }

  function startEditCompany(company: Company) {
    if (!canManageCompanies) {
      alert("Şirkət düzəltmək üçün yetkiniz yoxdur");
      return;
    }

    setEditingCompanyId(company.id);
    setDeletingCompanyId(null);
    setShowForm(true);

    setForm({
      name: company.name || "",
      voen: company.voen || "",
      address: company.address || "",
      status: company.status || "ACTIVE",
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleUpdateCompany(e: React.FormEvent) {
    e.preventDefault();

    if (!canManageCompanies) {
      alert("Şirkət düzəltmək üçün yetkiniz yoxdur");
      return;
    }

    if (!editingCompanyId) return;

    if (!form.name.trim()) {
      alert("Şirkət adı vacibdir");
      return;
    }

    const oldCompany = companies.find((item) => item.id === editingCompanyId);

    const updatedCompany = {
      name: form.name.trim(),
      voen: form.voen.trim() || null,
      address: form.address.trim() || null,
      status: form.status,
    };

    setSaving(true);

    const { data, error } = await supabase
      .from("companies")
      .update(updatedCompany)
      .eq("id", editingCompanyId)
      .select("id, name, voen, address, status, created_at")
      .single();

    setSaving(false);

    if (error) {
      console.error("Update company error:", error);
      alert(JSON.stringify(error));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "UPDATE_COMPANY",
      entity_type: "COMPANY",
      entity_id: editingCompanyId,
      description: `Şirkət yeniləndi: ${updatedCompany.name}`,
      old_data: oldCompany || null,
      new_data: data || updatedCompany,
    });

    resetForm();
    await loadCompanies();
    alert("Şirkət yeniləndi");
  }

  async function handleDeleteCompany() {
    if (!canManageCompanies) {
      alert("Şirkət silmək üçün yetkiniz yoxdur");
      return;
    }

    if (!deletingCompanyId) return;

    const deletingCompany = companies.find((item) => item.id === deletingCompanyId);

    const confirmed = window.confirm("Bu şirkəti silmək istədiyinizə əminsiniz?");
    if (!confirmed) return;

    setSaving(true);

    const { error } = await supabase
      .from("companies")
      .delete()
      .eq("id", deletingCompanyId);

    setSaving(false);

    if (error) {
      console.error("Delete company error:", error);
      alert(
        "Şirkət silinmədi. Əgər bu şirkətə bağlı user və ya inventar varsa, əvvəl onları dəyişmək lazımdır."
      );
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "DELETE_COMPANY",
      entity_type: "COMPANY",
      entity_id: deletingCompanyId,
      description: `Şirkət silindi: ${deletingCompany?.name || deletingCompanyId}`,
      old_data: deletingCompany || null,
    });

    setDeletingCompanyId(null);
    await loadCompanies();
    alert("Şirkət silindi");
  }

  useEffect(() => {
    loadCompanies();
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
        Yüklənir...
      </div>
    );
  }

  if (!canManageCompanies) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
        Bu səhifəyə baxmaq üçün yetkiniz yoxdur.
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-900">
      <div className="rounded-2xl border bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm font-medium text-slate-500">Admin panel</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">
              Şirkətlər
            </h1>
            <p className="mt-2 text-slate-500">
              Sistemdə olan şirkətləri əlavə edin, düzəldin və idarə edin.
            </p>
            <p className="mt-2 text-xs text-slate-400">
              Giriş: {profile?.full_name || profile?.email || "Bilinmir"}
            </p>
          </div>

          <button
            onClick={() => {
              if (showForm) resetForm();
              else setShowForm(true);
            }}
            className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
          >
            {showForm ? "Formu bağla" : "+ Şirkət əlavə et"}
          </button>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={editingCompanyId ? handleUpdateCompany : handleCreateCompany}
          className="rounded-2xl border bg-white p-6 shadow-sm"
        >
          <div className="mb-5 border-b pb-4">
            <h2 className="text-xl font-bold">
              {editingCompanyId ? "Şirkəti düzəlt" : "Yeni şirkət"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Şirkət məlumatlarını daxil edin.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="Şirkət adı *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="VÖEN"
              value={form.voen}
              onChange={(e) => setForm({ ...form, voen: e.target.value })}
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400 md:col-span-2"
              placeholder="Ünvan"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />

            <select
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="ACTIVE">Aktiv</option>
              <option value="INACTIVE">Passiv</option>
            </select>
          </div>

          <div className="mt-5 flex gap-3">
            <button
              disabled={saving}
              className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving
                ? editingCompanyId
                  ? "Yenilənir..."
                  : "Əlavə olunur..."
                : editingCompanyId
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
              <h2 className="text-lg font-bold">Şirkət siyahısı</h2>
              <p className="text-sm text-slate-500">
                {filteredCompanies.length} şirkət göstərilir
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-slate-400 sm:w-72"
                placeholder="Axtar: ad, VÖEN, ünvan..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              <select
                className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-slate-400"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="ALL">Bütün statuslar</option>
                <option value="ACTIVE">Aktiv</option>
                <option value="INACTIVE">Passiv</option>
              </select>
            </div>
          </div>
        </div>

        {filteredCompanies.length === 0 ? (
          <div className="p-8 text-center text-slate-500">
            Şirkət tapılmadı.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-4 text-left font-semibold">Şirkət</th>
                  <th className="p-4 text-left font-semibold">VÖEN</th>
                  <th className="p-4 text-left font-semibold">Ünvan</th>
                  <th className="p-4 text-left font-semibold">Status</th>
                  <th className="p-4 text-right font-semibold">Əməliyyat</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {filteredCompanies.map((company) => (
                  <tr key={company.id} className="hover:bg-slate-50">
                    <td className="p-4">
                      <p className="font-semibold">{company.name}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        ID: {company.id.slice(0, 8)}...
                      </p>
                    </td>

                    <td className="p-4">{company.voen || "-"}</td>

                    <td className="p-4">{company.address || "-"}</td>

                    <td className="p-4">
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ring-1 ${statusClass(
                          company.status
                        )}`}
                      >
                        {statusLabel(company.status)}
                      </span>
                    </td>

                    <td className="p-4 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => startEditCompany(company)}
                          className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          Düzəlt
                        </button>

                        <button
                          onClick={() => setDeletingCompanyId(company.id)}
                          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          Sil
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {deletingCompanyId && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 shadow-sm">
          <p className="font-bold text-red-700">
            Şirkəti silmək istəyirsiniz?
          </p>
          <p className="mt-1 text-sm text-red-600">
            Bu şirkətə bağlı user və ya inventar varsa, silinməyə bilər.
          </p>

          <div className="mt-4 flex gap-3">
            <button
              onClick={handleDeleteCompany}
              disabled={saving}
              className="rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving ? "Silinir..." : "Bəli, sil"}
            </button>

            <button
              onClick={() => setDeletingCompanyId(null)}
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