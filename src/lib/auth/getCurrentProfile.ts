import { supabase } from "@/lib/supabase/client";

export type UserRole = "ADMIN" | "REHBER" | "USER";
export type AccessScope = "OWN_COMPANY" | "ALL_COMPANIES";

export type CurrentProfile = {
  id: string;
  full_name: string | null;
  email: string | null;
  role: UserRole;
  company_id: string | null;
  access_scope: AccessScope;
};

export async function getCurrentProfile(): Promise<CurrentProfile | null> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return null;
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, role, company_id, access_scope")
    .eq("id", user.id)
    .single();

  if (error || !data) {
    console.error("Profile fetch error:", error);
    return null;
  }

  return data as CurrentProfile;
}