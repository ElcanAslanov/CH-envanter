import { NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";

export async function PUT(req: Request) {
  try {
    const body = await req.json();

    const {
      user_id,
      full_name,
      role,
      access_scope,
      company_ids,
      permissions,
    } = body;

    if (!user_id || !role || !access_scope) {
      return NextResponse.json(
        { error: "user_id, role və access_scope vacibdir" },
        { status: 400 }
      );
    }

    const supabaseAdmin = createServerClient();

    const firstCompanyId =
      access_scope === "ALL_COMPANIES"
        ? null
        : Array.isArray(company_ids) && company_ids.length > 0
          ? company_ids[0]
          : null;

    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({
        full_name,
        role,
        access_scope,
        company_id: firstCompanyId,
      })
      .eq("id", user_id);

    if (profileError) {
      return NextResponse.json(
        { error: profileError.message },
        { status: 400 }
      );
    }

    const { error: deleteAccessError } = await supabaseAdmin
      .from("user_company_access")
      .delete()
      .eq("user_id", user_id);

    if (deleteAccessError) {
      return NextResponse.json(
        { error: deleteAccessError.message },
        { status: 400 }
      );
    }

    if (
      access_scope !== "ALL_COMPANIES" &&
      Array.isArray(company_ids) &&
      company_ids.length > 0
    ) {
      const rows = company_ids.map((company_id: string) => ({
        user_id,
        company_id,
      }));

      const { error: insertAccessError } = await supabaseAdmin
        .from("user_company_access")
        .insert(rows);

      if (insertAccessError) {
        return NextResponse.json(
          { error: insertAccessError.message },
          { status: 400 }
        );
      }
    }

    const { error: deletePermissionError } = await supabaseAdmin
      .from("user_permissions")
      .delete()
      .eq("user_id", user_id);

    if (deletePermissionError) {
      return NextResponse.json(
        { error: deletePermissionError.message },
        { status: 400 }
      );
    }

    if (role !== "ADMIN" && Array.isArray(permissions) && permissions.length > 0) {
      const permissionRows = permissions.map((permission_key: string) => ({
        user_id,
        permission_key,
      }));

      const { error: insertPermissionError } = await supabaseAdmin
        .from("user_permissions")
        .insert(permissionRows);

      if (insertPermissionError) {
        return NextResponse.json(
          { error: insertPermissionError.message },
          { status: 400 }
        );
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Update user error:", error);

    return NextResponse.json(
      { error: "Server xətası baş verdi" },
      { status: 500 }
    );
  }
}