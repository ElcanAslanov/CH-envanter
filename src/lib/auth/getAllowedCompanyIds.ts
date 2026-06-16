import { supabase } from "@/lib/supabase/client";
import { getCurrentProfile } from "./getCurrentProfile";
import { canViewAllCompanies } from "./permission";

export async function getAllowedCompanyIds() {
  const profile = await getCurrentProfile();

  if (!profile) {
    return {
      profile: null,
      canViewAll: false,
      companyIds: [] as string[],
    };
  }

  const canViewAll = canViewAllCompanies(profile);

  if (canViewAll) {
    return {
      profile,
      canViewAll: true,
      companyIds: [] as string[],
    };
  }

  const { data, error } = await supabase
    .from("user_company_access")
    .select("company_id")
    .eq("user_id", profile.id);

  if (error) {
    console.error("Allowed companies error:", error);
  }

  const companyIds = (data || []).map((row) => row.company_id as string);

  if (companyIds.length === 0 && profile.company_id) {
    companyIds.push(profile.company_id);
  }

  return {
    profile,
    canViewAll: false,
    companyIds,
  };
}