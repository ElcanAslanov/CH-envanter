import { supabase } from "@/lib/supabase/client";
import type { CurrentProfile } from "./getCurrentProfile";

export function isAdmin(profile: CurrentProfile | null) {
  return profile?.role === "ADMIN";
}

export async function hasPermission(
  profile: CurrentProfile | null,
  permissionKey: string
) {
  if (!profile) return false;

  if (profile.role === "ADMIN") return true;

  const { data, error } = await supabase
    .from("user_permissions")
    .select("permission_key")
    .eq("user_id", profile.id)
    .eq("permission_key", permissionKey)
    .maybeSingle();

  if (error) {
    console.error("Permission check error:", error);
    return false;
  }

  return !!data;
}

export async function getUserPermissions(profile: CurrentProfile | null) {
  if (!profile) return [];

  if (profile.role === "ADMIN") {
    return ["*"];
  }

  const { data, error } = await supabase
    .from("user_permissions")
    .select("permission_key")
    .eq("user_id", profile.id);

  if (error) {
    console.error("User permissions error:", error);
    return [];
  }

  return (data || []).map((row) => row.permission_key as string);
}

export function can(permissionList: string[], permissionKey: string) {
  return permissionList.includes("*") || permissionList.includes(permissionKey);
}

export function canViewAllCompanies(profile: CurrentProfile | null) {
  if (!profile) return false;

  return profile.role === "ADMIN" || profile.access_scope === "ALL_COMPANIES";
}

export function isReadOnlyUser(profile: CurrentProfile | null) {
  if (!profile) return false;

  return profile.role === "USER";
}
export function canManageInventory(profile: CurrentProfile | null) {
  if (!profile) return false;

  return profile.role === "ADMIN";
}

export function canManageCompanies(profile: CurrentProfile | null) {
  if (!profile) return false;

  return profile.role === "ADMIN";
}

export function canManageUsers(profile: CurrentProfile | null) {
  if (!profile) return false;

  return profile.role === "ADMIN";
}