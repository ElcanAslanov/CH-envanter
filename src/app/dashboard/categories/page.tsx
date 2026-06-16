"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { logAudit } from "@/lib/audit/logAudit";
import {
  getCurrentProfile,
  type CurrentProfile,
} from "@/lib/auth/getCurrentProfile";
import { can, getUserPermissions } from "@/lib/auth/permission";

type Category = {
  id: string;
  name: string;
  slug: string;
  created_at: string;
};

type Subcategory = {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  created_at: string;
};

const emptyCategoryForm = {
  name: "",
  slug: "",
};

const emptySubcategoryForm = {
  category_id: "",
  name: "",
  slug: "",
};

function makeSlug(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/ə/g, "e")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ğ/g, "g")
    .replace(/ş/g, "s")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export default function CategoriesPage() {
  const [profile, setProfile] = useState<CurrentProfile | null>(null);
  const [permissionList, setPermissionList] = useState<string[]>([]);

  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [loading, setLoading] = useState(true);

  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [showSubcategoryForm, setShowSubcategoryForm] = useState(false);

  const [saving, setSaving] = useState(false);

  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);

  const [editingSubcategoryId, setEditingSubcategoryId] = useState<string | null>(null);
  const [deletingSubcategoryId, setDeletingSubcategoryId] = useState<string | null>(null);

  const [search, setSearch] = useState("");

  const [categoryForm, setCategoryForm] = useState(emptyCategoryForm);
  const [subcategoryForm, setSubcategoryForm] = useState(emptySubcategoryForm);

  const canManageCategories = can(permissionList, "categories.manage");
  const canManageSubcategories =
    can(permissionList, "subcategories.manage") || canManageCategories;

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();

    return categories.filter((category) => {
      const childText = subcategories
        .filter((sub) => sub.category_id === category.id)
        .map((sub) => `${sub.name} ${sub.slug}`)
        .join(" ");

      const searchable = [category.name, category.slug, childText]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return !q || searchable.includes(q);
    });
  }, [categories, subcategories, search]);

  async function loadData() {
    setLoading(true);

    const profileData = await getCurrentProfile();
    setProfile(profileData);

    const permissions = await getUserPermissions(profileData);
    setPermissionList(permissions);

    const categoryAccess = can(permissions, "categories.manage");
    const subcategoryAccess =
      can(permissions, "subcategories.manage") || categoryAccess;

    if (!categoryAccess && !subcategoryAccess) {
      setCategories([]);
      setSubcategories([]);
      setLoading(false);
      return;
    }

    const { data: categoryData, error: categoryError } = await supabase
      .from("asset_categories")
      .select("id, name, slug, created_at")
      .order("created_at", { ascending: true });

    if (categoryError) {
      console.error("Categories error:", categoryError);
      alert(JSON.stringify(categoryError));
      setLoading(false);
      return;
    }

    const { data: subcategoryData, error: subcategoryError } = await supabase
      .from("asset_subcategories")
      .select("id, category_id, name, slug, created_at")
      .order("created_at", { ascending: true });

    if (subcategoryError) {
      console.error("Subcategories error:", subcategoryError);
      alert(JSON.stringify(subcategoryError));
      setLoading(false);
      return;
    }

    setCategories(categoryData || []);
    setSubcategories(subcategoryData || []);
    setLoading(false);
  }

  function resetCategoryForm() {
    setCategoryForm(emptyCategoryForm);
    setEditingCategoryId(null);
    setDeletingCategoryId(null);
    setShowCategoryForm(false);
  }

  function resetSubcategoryForm() {
    setSubcategoryForm(emptySubcategoryForm);
    setEditingSubcategoryId(null);
    setDeletingSubcategoryId(null);
    setShowSubcategoryForm(false);
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();

    if (!canManageCategories) {
      alert("Kateqoriya idarə etmək üçün yetkiniz yoxdur");
      return;
    }

    if (!categoryForm.name.trim()) {
      alert("Kateqoriya adı vacibdir");
      return;
    }

    const slug = categoryForm.slug.trim() || makeSlug(categoryForm.name);

    if (!slug) {
      alert("Slug yaradılmadı");
      return;
    }

    const newCategory = {
      name: categoryForm.name.trim(),
      slug,
    };

    setSaving(true);

    const { data, error } = await supabase
      .from("asset_categories")
      .insert(newCategory)
      .select("id, name, slug, created_at")
      .single();

    setSaving(false);

    if (error) {
      console.error("Create category error:", error);
      alert(JSON.stringify(error));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "CREATE_CATEGORY",
      entity_type: "CATEGORY",
      entity_id: data?.id,
      description: `Kateqoriya yaradıldı: ${newCategory.name}`,
      new_data: data || newCategory,
    });

    resetCategoryForm();
    await loadData();
    alert("Kateqoriya əlavə olundu");
  }

  function startEditCategory(category: Category) {
    if (!canManageCategories) {
      alert("Kateqoriya düzəltmək üçün yetkiniz yoxdur");
      return;
    }

    setEditingCategoryId(category.id);
    setDeletingCategoryId(null);
    setShowCategoryForm(true);

    setCategoryForm({
      name: category.name || "",
      slug: category.slug || "",
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleUpdateCategory(e: React.FormEvent) {
    e.preventDefault();

    if (!canManageCategories) {
      alert("Kateqoriya düzəltmək üçün yetkiniz yoxdur");
      return;
    }

    if (!editingCategoryId) return;

    if (!categoryForm.name.trim()) {
      alert("Kateqoriya adı vacibdir");
      return;
    }

    const slug = categoryForm.slug.trim() || makeSlug(categoryForm.name);
    const oldCategory = categories.find((item) => item.id === editingCategoryId);

    const updatedCategory = {
      name: categoryForm.name.trim(),
      slug,
    };

    setSaving(true);

    const { data, error } = await supabase
      .from("asset_categories")
      .update(updatedCategory)
      .eq("id", editingCategoryId)
      .select("id, name, slug, created_at")
      .single();

    setSaving(false);

    if (error) {
      console.error("Update category error:", error);
      alert(JSON.stringify(error));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "UPDATE_CATEGORY",
      entity_type: "CATEGORY",
      entity_id: editingCategoryId,
      description: `Kateqoriya yeniləndi: ${updatedCategory.name}`,
      old_data: oldCategory || null,
      new_data: data || updatedCategory,
    });

    resetCategoryForm();
    await loadData();
    alert("Kateqoriya yeniləndi");
  }

  async function handleDeleteCategory() {
    if (!canManageCategories) {
      alert("Kateqoriya silmək üçün yetkiniz yoxdur");
      return;
    }

    if (!deletingCategoryId) return;

    const childCount = subcategories.filter(
      (sub) => sub.category_id === deletingCategoryId
    ).length;

    if (childCount > 0) {
      alert("Bu kateqoriyanın alt kateqoriyaları var. Əvvəl onları silin.");
      return;
    }

    const deletingCategory = categories.find(
      (item) => item.id === deletingCategoryId
    );

    const confirmed = window.confirm(
      "Bu kateqoriyanı silmək istədiyinizə əminsiniz?"
    );

    if (!confirmed) return;

    setSaving(true);

    const { error } = await supabase
      .from("asset_categories")
      .delete()
      .eq("id", deletingCategoryId);

    setSaving(false);

    if (error) {
      console.error("Delete category error:", error);
      alert(
        "Kateqoriya silinmədi. Əgər bu kateqoriyaya bağlı inventar varsa, əvvəl onları başqa kateqoriyaya keçirmək lazımdır."
      );
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "DELETE_CATEGORY",
      entity_type: "CATEGORY",
      entity_id: deletingCategoryId,
      description: `Kateqoriya silindi: ${deletingCategory?.name || deletingCategoryId}`,
      old_data: deletingCategory || null,
    });

    setDeletingCategoryId(null);
    await loadData();
    alert("Kateqoriya silindi");
  }

  async function handleCreateSubcategory(e: React.FormEvent) {
    e.preventDefault();

    if (!canManageSubcategories) {
      alert("Alt kateqoriya idarə etmək üçün yetkiniz yoxdur");
      return;
    }

    if (!subcategoryForm.category_id) {
      alert("Əsas kateqoriya seçilməlidir");
      return;
    }

    if (!subcategoryForm.name.trim()) {
      alert("Alt kateqoriya adı vacibdir");
      return;
    }

    const slug = subcategoryForm.slug.trim() || makeSlug(subcategoryForm.name);

    if (!slug) {
      alert("Slug yaradılmadı");
      return;
    }

    const newSubcategory = {
      category_id: subcategoryForm.category_id,
      name: subcategoryForm.name.trim(),
      slug,
    };

    setSaving(true);

    const { data, error } = await supabase
      .from("asset_subcategories")
      .insert(newSubcategory)
      .select("id, category_id, name, slug, created_at")
      .single();

    setSaving(false);

    if (error) {
      console.error("Create subcategory error:", error);
      alert(JSON.stringify(error));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "CREATE_SUBCATEGORY",
      entity_type: "SUBCATEGORY",
      entity_id: data?.id,
      description: `Alt kateqoriya yaradıldı: ${newSubcategory.name}`,
      new_data: data || newSubcategory,
    });

    resetSubcategoryForm();
    await loadData();
    alert("Alt kateqoriya əlavə olundu");
  }

  function startEditSubcategory(subcategory: Subcategory) {
    if (!canManageSubcategories) {
      alert("Alt kateqoriya düzəltmək üçün yetkiniz yoxdur");
      return;
    }

    setEditingSubcategoryId(subcategory.id);
    setDeletingSubcategoryId(null);
    setShowSubcategoryForm(true);

    setSubcategoryForm({
      category_id: subcategory.category_id,
      name: subcategory.name || "",
      slug: subcategory.slug || "",
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleUpdateSubcategory(e: React.FormEvent) {
    e.preventDefault();

    if (!canManageSubcategories) {
      alert("Alt kateqoriya düzəltmək üçün yetkiniz yoxdur");
      return;
    }

    if (!editingSubcategoryId) return;

    if (!subcategoryForm.category_id) {
      alert("Əsas kateqoriya seçilməlidir");
      return;
    }

    if (!subcategoryForm.name.trim()) {
      alert("Alt kateqoriya adı vacibdir");
      return;
    }

    const slug = subcategoryForm.slug.trim() || makeSlug(subcategoryForm.name);

    const oldSubcategory = subcategories.find(
      (item) => item.id === editingSubcategoryId
    );

    const updatedSubcategory = {
      category_id: subcategoryForm.category_id,
      name: subcategoryForm.name.trim(),
      slug,
    };

    setSaving(true);

    const { data, error } = await supabase
      .from("asset_subcategories")
      .update(updatedSubcategory)
      .eq("id", editingSubcategoryId)
      .select("id, category_id, name, slug, created_at")
      .single();

    setSaving(false);

    if (error) {
      console.error("Update subcategory error:", error);
      alert(JSON.stringify(error));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "UPDATE_SUBCATEGORY",
      entity_type: "SUBCATEGORY",
      entity_id: editingSubcategoryId,
      description: `Alt kateqoriya yeniləndi: ${updatedSubcategory.name}`,
      old_data: oldSubcategory || null,
      new_data: data || updatedSubcategory,
    });

    resetSubcategoryForm();
    await loadData();
    alert("Alt kateqoriya yeniləndi");
  }

  async function handleDeleteSubcategory() {
    if (!canManageSubcategories) {
      alert("Alt kateqoriya silmək üçün yetkiniz yoxdur");
      return;
    }

    if (!deletingSubcategoryId) return;

    const deletingSubcategory = subcategories.find(
      (item) => item.id === deletingSubcategoryId
    );

    const confirmed = window.confirm(
      "Bu alt kateqoriyanı silmək istədiyinizə əminsiniz?"
    );

    if (!confirmed) return;

    setSaving(true);

    const { error } = await supabase
      .from("asset_subcategories")
      .delete()
      .eq("id", deletingSubcategoryId);

    setSaving(false);

    if (error) {
      console.error("Delete subcategory error:", error);
      alert(
        "Alt kateqoriya silinmədi. Əgər inventara bağlıdırsa, əvvəl inventarları başqa alt kateqoriyaya keçirin."
      );
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "DELETE_SUBCATEGORY",
      entity_type: "SUBCATEGORY",
      entity_id: deletingSubcategoryId,
      description: `Alt kateqoriya silindi: ${deletingSubcategory?.name || deletingSubcategoryId}`,
      old_data: deletingSubcategory || null,
    });

    setDeletingSubcategoryId(null);
    await loadData();
    alert("Alt kateqoriya silindi");
  }

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
        Yüklənir...
      </div>
    );
  }

  if (!canManageCategories && !canManageSubcategories) {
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
              Kateqoriyalar
            </h1>
            <p className="mt-2 text-slate-500">
              Əsas kateqoriyalar və alt kateqoriyaları idarə edin.
            </p>
            <p className="mt-2 text-xs text-slate-400">
              Giriş: {profile?.full_name || profile?.email || "Bilinmir"}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {canManageCategories && (
              <button
                onClick={() => {
                  if (showCategoryForm) resetCategoryForm();
                  else {
                    resetSubcategoryForm();
                    setShowCategoryForm(true);
                  }
                }}
                className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
              >
                {showCategoryForm ? "Kateqoriya formunu bağla" : "+ Kateqoriya"}
              </button>
            )}

            {canManageSubcategories && (
              <button
                onClick={() => {
                  if (showSubcategoryForm) resetSubcategoryForm();
                  else {
                    resetCategoryForm();
                    setShowSubcategoryForm(true);
                  }
                }}
                className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
              >
                {showSubcategoryForm ? "Alt kateqoriya formunu bağla" : "+ Alt kateqoriya"}
              </button>
            )}
          </div>
        </div>
      </div>

      {showCategoryForm && canManageCategories && (
        <form
          onSubmit={editingCategoryId ? handleUpdateCategory : handleCreateCategory}
          className="rounded-2xl border bg-white p-6 shadow-sm"
        >
          <div className="mb-5 border-b pb-4">
            <h2 className="text-xl font-bold">
              {editingCategoryId ? "Kateqoriyanı düzəlt" : "Yeni kateqoriya"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Məsələn: Mebel, Texnologiya, Avadanlıq.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="Kateqoriya adı *"
              value={categoryForm.name}
              onChange={(e) =>
                setCategoryForm({
                  ...categoryForm,
                  name: e.target.value,
                  slug: editingCategoryId
                    ? categoryForm.slug
                    : makeSlug(e.target.value),
                })
              }
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="slug"
              value={categoryForm.slug}
              onChange={(e) =>
                setCategoryForm({
                  ...categoryForm,
                  slug: makeSlug(e.target.value),
                })
              }
            />
          </div>

          <div className="mt-5 flex gap-3">
            <button
              disabled={saving}
              className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving
                ? editingCategoryId
                  ? "Yenilənir..."
                  : "Əlavə olunur..."
                : editingCategoryId
                  ? "Yenilə"
                  : "Əlavə et"}
            </button>

            <button
              type="button"
              onClick={resetCategoryForm}
              className="rounded-xl border bg-white px-5 py-3 text-sm font-semibold"
            >
              Ləğv et
            </button>
          </div>
        </form>
      )}

      {showSubcategoryForm && canManageSubcategories && (
        <form
          onSubmit={
            editingSubcategoryId
              ? handleUpdateSubcategory
              : handleCreateSubcategory
          }
          className="rounded-2xl border bg-white p-6 shadow-sm"
        >
          <div className="mb-5 border-b pb-4">
            <h2 className="text-xl font-bold">
              {editingSubcategoryId
                ? "Alt kateqoriyanı düzəlt"
                : "Yeni alt kateqoriya"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Məsələn: Mebel → Divan, Kreslo, Stol.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <select
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              value={subcategoryForm.category_id}
              onChange={(e) =>
                setSubcategoryForm({
                  ...subcategoryForm,
                  category_id: e.target.value,
                })
              }
            >
              <option value="">Əsas kateqoriya seç *</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="Alt kateqoriya adı *"
              value={subcategoryForm.name}
              onChange={(e) =>
                setSubcategoryForm({
                  ...subcategoryForm,
                  name: e.target.value,
                  slug: editingSubcategoryId
                    ? subcategoryForm.slug
                    : makeSlug(e.target.value),
                })
              }
            />

            <input
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
              placeholder="slug"
              value={subcategoryForm.slug}
              onChange={(e) =>
                setSubcategoryForm({
                  ...subcategoryForm,
                  slug: makeSlug(e.target.value),
                })
              }
            />
          </div>

          <div className="mt-5 flex gap-3">
            <button
              disabled={saving}
              className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving
                ? editingSubcategoryId
                  ? "Yenilənir..."
                  : "Əlavə olunur..."
                : editingSubcategoryId
                  ? "Yenilə"
                  : "Əlavə et"}
            </button>

            <button
              type="button"
              onClick={resetSubcategoryForm}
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
              <h2 className="text-lg font-bold">Kateqoriya siyahısı</h2>
              <p className="text-sm text-slate-500">
                {filteredCategories.length} kateqoriya göstərilir
              </p>
            </div>

            <input
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-slate-400 lg:w-80"
              placeholder="Axtar: kateqoriya və ya alt kateqoriya..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filteredCategories.length === 0 ? (
          <div className="p-8 text-center text-slate-500">
            Kateqoriya tapılmadı.
          </div>
        ) : (
          <div className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
            {filteredCategories.map((category) => {
              const children = subcategories.filter(
                (sub) => sub.category_id === category.id
              );

              return (
                <div
                  key={category.id}
                  className="rounded-2xl border bg-white p-5 shadow-sm transition hover:border-slate-300 hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold">{category.name}</h3>
                      <p className="mt-1 inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                        {category.slug}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                      Alt kateqoriyalar
                    </p>

                    {children.length === 0 ? (
                      <p className="mt-2 text-sm text-slate-500">
                        Alt kateqoriya yoxdur.
                      </p>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {children.map((sub) => (
                          <span
                            key={sub.id}
                            className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 ring-1 ring-blue-100"
                          >
                            {sub.name}

                            {canManageSubcategories && (
                              <>
                                <button
                                  onClick={() => startEditSubcategory(sub)}
                                  className="text-blue-700 hover:text-blue-900"
                                  type="button"
                                >
                                  Düzəlt
                                </button>

                                <button
                                  onClick={() => setDeletingSubcategoryId(sub.id)}
                                  className="text-red-600 hover:text-red-800"
                                  type="button"
                                >
                                  Sil
                                </button>
                              </>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex justify-end gap-2">
                    {canManageSubcategories && (
                      <button
                        onClick={() => {
                          resetCategoryForm();
                          setShowSubcategoryForm(true);
                          setSubcategoryForm({
                            category_id: category.id,
                            name: "",
                            slug: "",
                          });
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        + Alt
                      </button>
                    )}

                    {canManageCategories && (
                      <>
                        <button
                          onClick={() => startEditCategory(category)}
                          className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          Düzəlt
                        </button>

                        <button
                          onClick={() => setDeletingCategoryId(category.id)}
                          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          Sil
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {deletingCategoryId && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 shadow-sm">
          <p className="font-bold text-red-700">Kateqoriyanı silmək istəyirsiniz?</p>
          <p className="mt-1 text-sm text-red-600">
            Bu kateqoriyaya bağlı alt kateqoriya və ya inventarlar varsa silinməyə bilər.
          </p>

          <div className="mt-4 flex gap-3">
            <button
              onClick={handleDeleteCategory}
              disabled={saving}
              className="rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving ? "Silinir..." : "Bəli, sil"}
            </button>

            <button
              onClick={() => setDeletingCategoryId(null)}
              className="rounded-xl border bg-white px-5 py-3 text-sm font-semibold"
            >
              Ləğv et
            </button>
          </div>
        </div>
      )}

      {deletingSubcategoryId && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 shadow-sm">
          <p className="font-bold text-red-700">
            Alt kateqoriyanı silmək istəyirsiniz?
          </p>
          <p className="mt-1 text-sm text-red-600">
            Bu alt kateqoriya inventara bağlıdırsa silinməyə bilər.
          </p>

          <div className="mt-4 flex gap-3">
            <button
              onClick={handleDeleteSubcategory}
              disabled={saving}
              className="rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving ? "Silinir..." : "Bəli, sil"}
            </button>

            <button
              onClick={() => setDeletingSubcategoryId(null)}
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