"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import {
  getCurrentProfile,
  type CurrentProfile,
} from "@/lib/auth/getCurrentProfile";
import {
  can,
  canViewAllCompanies,
  getUserPermissions,
} from "@/lib/auth/permission";

type Category = {
  id: string;
  name: string;
  slug: string;
};

type Company = {
  id: string;
  name: string;
};

export default function InventoryPage() {
  const [profile, setProfile] = useState<CurrentProfile | null>(null);
  const [permissionList, setPermissionList] = useState<string[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);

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

    const profileData = await getCurrentProfile();
    setProfile(profileData);

    const permissions = await getUserPermissions(profileData);
    setPermissionList(permissions);

    const canViewInventory = can(permissions, "inventory.view");

    if (!canViewInventory) {
      setCategories([]);
      setCompanies([]);
      setLoading(false);
      return;
    }

    const { data: categoriesData, error: categoriesError } = await supabase
      .from("asset_categories")
      .select("id, name, slug")
      .order("created_at", { ascending: true });

    if (categoriesError) {
      console.error("Categories error:", categoriesError);
      alert("Kateqoriyalar yüklənmədi");
      setLoading(false);
      return;
    }

    const allowedCompanyIds = await getAllowedCompanyIds(profileData);

    let companiesQuery = supabase
      .from("companies")
      .select("id, name")
      .eq("status", "ACTIVE")
      .order("name", { ascending: true });

    if (Array.isArray(allowedCompanyIds)) {
      if (allowedCompanyIds.length === 0) {
        setCategories(categoriesData || []);
        setCompanies([]);
        setLoading(false);
        return;
      }

      companiesQuery = companiesQuery.in("id", allowedCompanyIds);
    }

    const { data: companiesData, error: companiesError } = await companiesQuery;

    if (companiesError) {
      console.error("Companies error:", companiesError);
      alert("Şirkətlər yüklənmədi");
      setLoading(false);
      return;
    }

    setCategories(categoriesData || []);
    setCompanies(companiesData || []);
    setLoading(false);
  }

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="rounded-lg border bg-white p-6 text-gray-500">
        Yüklənir...
      </div>
    );
  }

  if (!can(permissionList, "inventory.view")) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-600 shadow-sm">
        Bu səhifəyə baxmaq üçün yetkiniz yoxdur.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">İnventar</h1>
        <p className="mt-1 text-gray-500">
          Kateqoriya və şirkət üzrə inventar siyahısı
        </p>
      </div>

      <div className="rounded-lg border bg-white p-4">
        <p className="text-sm text-gray-500">
          Baxış rejimi:{" "}
          <b>
            {canViewAllCompanies(profile)
              ? "Bütün şirkətlər"
              : "Seçilmiş şirkətlər"}
          </b>
        </p>
      </div>

      <div className="space-y-4">
        {categories.map((category) => (
          <div key={category.id} className="rounded-lg border bg-white p-5">
            <h2 className="text-xl font-semibold">{category.name}</h2>

            {companies.length === 0 ? (
              <p className="mt-3 text-sm text-gray-500">
                Bu istifadəçi üçün görünən şirkət yoxdur.
              </p>
            ) : (
              <div className="mt-4 grid gap-3 md:grid-cols-3">
                {companies.map((company) => (
                  <Link
                    key={company.id}
                    href={`/dashboard/inventory/${category.slug}/${company.id}`}
                    className="rounded-lg border p-4 hover:bg-gray-50"
                  >
                    <p className="font-medium">{company.name}</p>
                    <p className="mt-1 text-xs text-gray-500">
                      Avadanlıqlara bax
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}