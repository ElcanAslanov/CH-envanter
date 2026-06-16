import { NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  try {
    const body = await req.json();

    const {
      full_name,
      email,
      password,
      role,
      access_scope,
      company_ids,
      permissions,
    } = body;

    if (!email || !password || !role || !access_scope) {
      return NextResponse.json(
        { error: "Email, password, role və access_scope vacibdir" },
        { status: 400 }
      );
    }

    const supabaseAdmin = createServerClient();

    const { data: authData, error: authError } =
      await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name,
        },
      });

    if (authError || !authData.user) {
      return NextResponse.json(
        { error: authError?.message || "Auth user yaradılmadı" },
        { status: 400 }
      );
    }

    const userId = authData.user.id;

    const firstCompanyId =
      access_scope === "ALL_COMPANIES"
        ? null
        : Array.isArray(company_ids) && company_ids.length > 0
          ? company_ids[0]
          : null;

    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .insert({
        id: userId,
        full_name,
        email,
        role,
        access_scope,
        company_id: firstCompanyId,
      });

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(userId);

      return NextResponse.json(
        { error: profileError.message },
        { status: 400 }
      );
    }

    if (
      access_scope !== "ALL_COMPANIES" &&
      Array.isArray(company_ids) &&
      company_ids.length > 0
    ) {
      const rows = company_ids.map((company_id: string) => ({
        user_id: userId,
        company_id,
      }));

      const { error: accessError } = await supabaseAdmin
        .from("user_company_access")
        .insert(rows);

      if (accessError) {
        await supabaseAdmin.auth.admin.deleteUser(userId);

        return NextResponse.json(
          { error: accessError.message },
          { status: 400 }
        );
      }
    }

    if (role !== "ADMIN" && Array.isArray(permissions) && permissions.length > 0) {
      const permissionRows = permissions.map((permission_key: string) => ({
        user_id: userId,
        permission_key,
      }));

      const { error: permissionError } = await supabaseAdmin
        .from("user_permissions")
        .insert(permissionRows);

      if (permissionError) {
        await supabaseAdmin.auth.admin.deleteUser(userId);

        return NextResponse.json(
          { error: permissionError.message },
          { status: 400 }
        );
      }
    }

    return NextResponse.json({
      ok: true,
      user_id: userId,
    });
  } catch (error) {
    console.error("Create user error:", error);

    return NextResponse.json(
      { error: "Server xətası baş verdi" },
      { status: 500 }
    );
  }
}