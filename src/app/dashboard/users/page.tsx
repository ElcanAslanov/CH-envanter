"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { logAudit } from "@/lib/audit/logAudit";
import {
  getCurrentProfile,
  type CurrentProfile,
} from "@/lib/auth/getCurrentProfile";
import { can, getUserPermissions } from "@/lib/auth/permission";

type Role = "ADMIN" | "MANAGER" | "REHBER" | "USER";

type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  role: Role;
  access_scope: "OWN_COMPANY" | "ALL_COMPANIES";
  company_id: string | null;
  created_at: string;
  companies?: {
    name: string;
  } | null;
};

type Company = {
  id: string;
  name: string;
};

type Permission = {
  key: string;
  name: string;
  description: string | null;
};

const emptyForm = {
  full_name: "",
  email: "",
  password: "",
  role: "USER" as Role,
  access_scope: "OWN_COMPANY",
  company_ids: [] as string[],
  permissions: [] as string[],
};

function roleClass(role: string) {
  if (role === "ADMIN") return "bg-red-50 text-red-700 ring-red-200";
  if (role === "MANAGER") return "bg-violet-50 text-violet-700 ring-violet-200";
  if (role === "REHBER") return "bg-blue-50 text-blue-700 ring-blue-200";
  return "bg-slate-100 text-slate-700 ring-slate-200";
}

function accessLabel(access: string) {
  return access === "ALL_COMPANIES" ? "Bütün şirkətlər" : "Seçilmiş şirkətlər";
}

export default function UsersPage() {
  const [currentProfile, setCurrentProfile] = useState<CurrentProfile | null>(null);
  const [permissionList, setPermissionList] = useState<string[]>([]);

  const [users, setUsers] = useState<Profile[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [userCompanyMap, setUserCompanyMap] = useState<Record<string, Company[]>>({});
  const [userPermissionMap, setUserPermissionMap] = useState<Record<string, string[]>>({});

  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");

  const [form, setForm] = useState(emptyForm);

  const canManageUsers = can(permissionList, "users.manage");

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();

    return users.filter((user) => {
      const matchesRole = roleFilter === "ALL" || user.role === roleFilter;

      const companiesText = (userCompanyMap[user.id] || [])
        .map((c) => c.name)
        .join(" ");

      const searchable = [
        user.full_name,
        user.email,
        user.role,
        user.access_scope,
        user.companies?.name,
        companiesText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return matchesRole && (!q || searchable.includes(q));
    });
  }, [users, search, roleFilter, userCompanyMap]);

  function toggleCompany(companyId: string) {
    setForm((prev) => {
      const exists = prev.company_ids.includes(companyId);

      return {
        ...prev,
        company_ids: exists
          ? prev.company_ids.filter((id) => id !== companyId)
          : [...prev.company_ids, companyId],
      };
    });
  }

  function togglePermission(permissionKey: string) {
    setForm((prev) => {
      const exists = prev.permissions.includes(permissionKey);

      return {
        ...prev,
        permissions: exists
          ? prev.permissions.filter((key) => key !== permissionKey)
          : [...prev.permissions, permissionKey],
      };
    });
  }

  function resetForm() {
    setForm(emptyForm);
    setEditingUserId(null);
    setShowForm(false);
  }

  async function loadUsers() {
    setLoading(true);

    const profileData = await getCurrentProfile();
    setCurrentProfile(profileData);

    const currentPermissions = await getUserPermissions(profileData);
    setPermissionList(currentPermissions);

    if (!can(currentPermissions, "users.manage")) {
      setUsers([]);
      setCompanies([]);
      setPermissions([]);
      setUserCompanyMap({});
      setUserPermissionMap({});
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("profiles")
      .select(`
        id,
        full_name,
        email,
        role,
        access_scope,
        company_id,
        created_at,
        companies (
          name
        )
      `)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Users error:", error);
      alert(JSON.stringify(error));
      setLoading(false);
      return;
    }

    const profiles = (data || []) as unknown as Profile[];
    setUsers(profiles);

    const { data: accessData, error: accessError } = await supabase
      .from("user_company_access")
      .select(`
        user_id,
        companies (
          id,
          name
        )
      `);

    if (accessError) {
      console.error("User company access error:", accessError);
    } else {
      const map: Record<string, Company[]> = {};

      (accessData || []).forEach((row: any) => {
        if (!row.user_id || !row.companies) return;

        if (!map[row.user_id]) map[row.user_id] = [];

        map[row.user_id].push({
          id: row.companies.id,
          name: row.companies.name,
        });
      });

      setUserCompanyMap(map);
    }

    const { data: permissionData, error: permissionError } = await supabase
      .from("user_permissions")
      .select("user_id, permission_key");

    if (permissionError) {
      console.error("User permission error:", permissionError);
    } else {
      const map: Record<string, string[]> = {};

      (permissionData || []).forEach((row: any) => {
        if (!row.user_id || !row.permission_key) return;

        if (!map[row.user_id]) map[row.user_id] = [];

        map[row.user_id].push(row.permission_key);
      });

      setUserPermissionMap(map);
    }

    setLoading(false);
  }

  async function loadCompanies() {
    const { data, error } = await supabase
      .from("companies")
      .select("id, name")
      .order("name", { ascending: true });

    if (error) {
      console.error("Companies error:", error);
      return;
    }

    setCompanies(data || []);
  }

  async function loadPermissions() {
    const { data, error } = await supabase
      .from("permissions")
      .select("key, name, description")
      .order("name", { ascending: true });

    if (error) {
      console.error("Permissions error:", error);
      return;
    }

    setPermissions(data || []);
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();

    if (!canManageUsers) {
      alert("İstifadəçi yaratmaq üçün yetkiniz yoxdur");
      return;
    }

    if (!form.email || !form.password || !form.role || !form.access_scope) {
      alert("Email, şifrə, rol və access vacibdir");
      return;
    }

    if (form.access_scope !== "ALL_COMPANIES" && form.company_ids.length === 0) {
      alert("Seçilmiş şirkətlər rejimində ən azı 1 şirkət seçilməlidir");
      return;
    }

    setSaving(true);

    const payload = {
      full_name: form.full_name,
      email: form.email,
      password: form.password,
      role: form.role,
      access_scope: form.access_scope,
      company_ids: form.company_ids,
      permissions: form.role === "ADMIN" ? [] : form.permissions,
    };

    const res = await fetch("/api/users/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const result = await res.json();
    setSaving(false);

    if (!res.ok) {
      alert(result.error || "İstifadəçi yaradılmadı");
      return;
    }

    await logAudit({
      user_id: currentProfile?.id,
      action: "CREATE_USER",
      entity_type: "USER",
      entity_id: result.user_id || null,
      description: `İstifadəçi yaradıldı: ${form.email}`,
      new_data: {
        user_id: result.user_id || null,
        full_name: form.full_name,
        email: form.email,
        role: form.role,
        access_scope: form.access_scope,
        company_ids: form.company_ids,
        permissions: form.role === "ADMIN" ? [] : form.permissions,
      },
    });

    resetForm();
    await loadUsers();
    alert("İstifadəçi yaradıldı");
  }

  async function handleUpdateUser(e: React.FormEvent) {
    e.preventDefault();

    if (!canManageUsers) {
      alert("İstifadəçi düzəltmək üçün yetkiniz yoxdur");
      return;
    }

    if (!editingUserId) return;

    if (!form.role || !form.access_scope) {
      alert("Rol və access vacibdir");
      return;
    }

    if (form.access_scope !== "ALL_COMPANIES" && form.company_ids.length === 0) {
      alert("Seçilmiş şirkətlər rejimində ən azı 1 şirkət seçilməlidir");
      return;
    }

    const oldUser = users.find((user) => user.id === editingUserId);
    const oldCompanies = userCompanyMap[editingUserId] || [];
    const oldPermissions = userPermissionMap[editingUserId] || [];

    setSaving(true);

    const payload = {
      user_id: editingUserId,
      full_name: form.full_name,
      role: form.role,
      access_scope: form.access_scope,
      company_ids: form.company_ids,
      permissions: form.role === "ADMIN" ? [] : form.permissions,
    };

    const res = await fetch("/api/users/update", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const result = await res.json();
    setSaving(false);

    if (!res.ok) {
      alert(result.error || "İstifadəçi yenilənmədi");
      return;
    }

    await logAudit({
      user_id: currentProfile?.id,
      action: "UPDATE_USER",
      entity_type: "USER",
      entity_id: editingUserId,
      description: `İstifadəçi yeniləndi: ${form.email || oldUser?.email || editingUserId}`,
      old_data: {
        user: oldUser || null,
        company_ids: oldCompanies.map((company) => company.id),
        permissions: oldPermissions,
      },
      new_data: {
        user_id: editingUserId,
        full_name: form.full_name,
        email: form.email,
        role: form.role,
        access_scope: form.access_scope,
        company_ids: form.company_ids,
        permissions: form.role === "ADMIN" ? [] : form.permissions,
      },
    });

    resetForm();
    await loadUsers();
    alert("İstifadəçi yeniləndi");
  }

  function startEditUser(user: Profile) {
    if (!canManageUsers) {
      alert("İstifadəçi düzəltmək üçün yetkiniz yoxdur");
      return;
    }

    const selectedCompanies = userCompanyMap[user.id] || [];
    const selectedPermissions = userPermissionMap[user.id] || [];

    setEditingUserId(user.id);
    setShowForm(true);

    setForm({
      full_name: user.full_name || "",
      email: user.email || "",
      password: "",
      role: user.role,
      access_scope: user.access_scope,
      company_ids:
        user.access_scope === "ALL_COMPANIES"
          ? []
          : selectedCompanies.length > 0
            ? selectedCompanies.map((c) => c.id)
            : user.company_id
              ? [user.company_id]
              : [],
      permissions: user.role === "ADMIN" ? [] : selectedPermissions,
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  useEffect(() => {
    loadUsers();
    loadCompanies();
    loadPermissions();
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
        Yüklənir...
      </div>
    );
  }

  if (!canManageUsers) {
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
              İstifadəçilər
            </h1>
            <p className="mt-2 text-slate-500">
              Rollar, access tipi, şirkət görünüşü və yetkiləri idarə edin.
            </p>
            <p className="mt-2 text-xs text-slate-400">
              Giriş: {currentProfile?.full_name || currentProfile?.email || "Bilinmir"}
            </p>
          </div>

          <button
            onClick={() => {
              if (showForm) resetForm();
              else setShowForm(true);
            }}
            className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
          >
            {showForm ? "Formu bağla" : "+ İstifadəçi əlavə et"}
          </button>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={editingUserId ? handleUpdateUser : handleCreateUser}
          className="rounded-2xl border bg-white p-6 shadow-sm"
        >
          <div className="mb-5 border-b pb-4">
            <h2 className="text-xl font-bold">
              {editingUserId ? "İstifadəçini düzəlt" : "Yeni istifadəçi"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              İstifadəçinin rolunu, access tipini, şirkətlərini və yetkilərini seçin.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <input className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400" placeholder="Ad Soyad" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />

            <input className="rounded-xl border border-slate-200 bg-slate-100 p-3 outline-none disabled:cursor-not-allowed disabled:text-slate-500" placeholder="Email" type="email" value={form.email} disabled={!!editingUserId} onChange={(e) => setForm({ ...form, email: e.target.value })} />

            {!editingUserId && (
              <input className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400" placeholder="Şifrə" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            )}

            <select
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              value={form.role}
              onChange={(e) =>
                setForm({
                  ...form,
                  role: e.target.value as Role,
                  permissions: e.target.value === "ADMIN" ? [] : form.permissions,
                })
              }
            >
              <option value="ADMIN">ADMIN</option>
              <option value="MANAGER">MANAGER</option>
              <option value="REHBER">REHBER</option>
              <option value="USER">USER</option>
            </select>

            <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="font-semibold">Access tipi</p>

              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-4">
                  <input type="radio" name="access_scope" checked={form.access_scope === "OWN_COMPANY"} onChange={() => setForm({ ...form, access_scope: "OWN_COMPANY" })} />
                  <div>
                    <p className="font-semibold">Seçilmiş şirkətlər</p>
                    <p className="mt-1 text-sm text-slate-500">User yalnız seçdiyiniz şirkətləri görəcək.</p>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-4">
                  <input type="radio" name="access_scope" checked={form.access_scope === "ALL_COMPANIES"} onChange={() => setForm({ ...form, access_scope: "ALL_COMPANIES", company_ids: [] })} />
                  <div>
                    <p className="font-semibold">Bütün şirkətlər</p>
                    <p className="mt-1 text-sm text-slate-500">User bütün şirkətləri görə biləcək.</p>
                  </div>
                </label>
              </div>
            </div>

            {form.access_scope !== "ALL_COMPANIES" && (
              <div className="md:col-span-2 rounded-2xl border bg-white p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="font-semibold">Şirkət access</p>
                  <p className="text-sm text-slate-500">{form.company_ids.length} şirkət seçilib</p>
                </div>

                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {companies.map((company) => {
                    const checked = form.company_ids.includes(company.id);

                    return (
                      <label key={company.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition ${checked ? "border-slate-900 bg-slate-50" : "bg-white hover:bg-slate-50"}`}>
                        <input type="checkbox" checked={checked} onChange={() => toggleCompany(company.id)} />
                        <span className="font-medium">{company.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {form.role !== "ADMIN" && (
              <div className="md:col-span-2 rounded-2xl border bg-white p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <p className="font-semibold">Yetkilər</p>
                    <p className="mt-1 text-sm text-slate-500">ADMIN olmayan istifadəçilər üçün icazələri seçin.</p>
                  </div>

                  <p className="text-sm text-slate-500">{form.permissions.length} yetki seçilib</p>
                </div>

                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {permissions.map((permission) => {
                    const checked = form.permissions.includes(permission.key);

                    return (
                      <label key={permission.key} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition ${checked ? "border-slate-900 bg-slate-50" : "bg-white hover:bg-slate-50"}`}>
                        <input type="checkbox" checked={checked} onChange={() => togglePermission(permission.key)} className="mt-1" />
                        <span>
                          <span className="block font-semibold">{permission.name}</span>
                          <span className="mt-1 block text-xs text-slate-500">{permission.description || permission.key}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="mt-5 flex gap-3">
            <button disabled={saving} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
              {saving ? editingUserId ? "Yenilənir..." : "Yaradılır..." : editingUserId ? "Yenilə" : "Yarat"}
            </button>

            <button type="button" onClick={resetForm} className="rounded-xl border bg-white px-5 py-3 text-sm font-semibold">
              Ləğv et
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border bg-white shadow-sm">
        <div className="border-b p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-bold">İstifadəçi siyahısı</h2>
              <p className="text-sm text-slate-500">{filteredUsers.length} istifadəçi göstərilir</p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <input className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-slate-400 sm:w-72" placeholder="Axtar: ad, email, rol..." value={search} onChange={(e) => setSearch(e.target.value)} />

              <select className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-slate-400" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                <option value="ALL">Bütün rollar</option>
                <option value="ADMIN">ADMIN</option>
                <option value="MANAGER">MANAGER</option>
                <option value="REHBER">REHBER</option>
                <option value="USER">USER</option>
              </select>
            </div>
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <div className="p-8 text-center text-slate-500">İstifadəçi tapılmadı.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[950px] text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-4 text-left font-semibold">İstifadəçi</th>
                  <th className="p-4 text-left font-semibold">Rol</th>
                  <th className="p-4 text-left font-semibold">Access</th>
                  <th className="p-4 text-left font-semibold">Şirkətlər</th>
                  <th className="p-4 text-left font-semibold">Yetki</th>
                  <th className="p-4 text-right font-semibold">Əməliyyat</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {filteredUsers.map((user) => {
                  const selectedCompanies = userCompanyMap[user.id] || [];
                  const selectedPermissions = userPermissionMap[user.id] || [];

                  return (
                    <tr key={user.id} className="hover:bg-slate-50">
                      <td className="p-4">
                        <p className="font-semibold">{user.full_name || "Adsız istifadəçi"}</p>
                        <p className="mt-1 text-sm text-slate-500">{user.email || "-"}</p>
                      </td>

                      <td className="p-4">
                        <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ring-1 ${roleClass(user.role)}`}>
                          {user.role}
                        </span>
                      </td>

                      <td className="p-4">
                        <span className="inline-flex rounded-full bg-purple-50 px-3 py-1 text-xs font-semibold text-purple-700 ring-1 ring-purple-200">
                          {accessLabel(user.access_scope)}
                        </span>
                      </td>

                      <td className="p-4">
                        {user.access_scope === "ALL_COMPANIES" ? (
                          <span className="text-sm font-medium text-emerald-700">Bütün şirkətlər</span>
                        ) : selectedCompanies.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {selectedCompanies.map((company) => (
                              <span key={company.id} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                                {company.name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-sm text-slate-500">{user.companies?.name || "-"}</span>
                        )}
                      </td>

                      <td className="p-4">
                        {user.role === "ADMIN" ? (
                          <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">Tam yetki</span>
                        ) : selectedPermissions.length > 0 ? (
                          <span className="text-sm text-slate-600">{selectedPermissions.length} yetki</span>
                        ) : (
                          <span className="text-sm text-slate-400">Yetki yoxdur</span>
                        )}
                      </td>

                      <td className="p-4 text-right">
                        <button onClick={() => startEditUser(user)} className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">
                          Düzəlt
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}