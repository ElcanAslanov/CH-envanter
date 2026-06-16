"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import {
  getCurrentProfile,
  type CurrentProfile,
} from "@/lib/auth/getCurrentProfile";
import { can, getUserPermissions } from "@/lib/auth/permission";

type AuditLog = {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  description: string | null;
  created_at: string;
  profiles?: {
    full_name: string | null;
    email: string | null;
  } | null;
};

function formatDate(value: string) {
  return new Date(value).toLocaleString("az-AZ");
}

export default function AuditLogsPage() {
  const [profile, setProfile] = useState<CurrentProfile | null>(null);
  const [permissionList, setPermissionList] = useState<string[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadLogs() {
    setLoading(true);

    const profileData = await getCurrentProfile();
    setProfile(profileData);

    const permissions = await getUserPermissions(profileData);
    setPermissionList(permissions);

    if (!can(permissions, "audit.view")) {
      setLogs([]);
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("audit_logs")
      .select(`
        id,
        action,
        entity_type,
        entity_id,
        description,
        created_at,
        profiles:user_id (
          full_name,
          email
        )
      `)
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      console.error("Audit logs error:", error);
      alert(JSON.stringify(error));
      setLoading(false);
      return;
    }

    setLogs((data || []) as unknown as AuditLog[]);
    setLoading(false);
  }

  useEffect(() => {
    loadLogs();
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
        Yüklənir...
      </div>
    );
  }

  if (!can(permissionList, "audit.view")) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
        Bu səhifəyə baxmaq üçün yetkiniz yoxdur.
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-900">
      <div className="rounded-2xl border bg-white p-6 shadow-sm">
        <h1 className="text-3xl font-bold">Audit Log</h1>
        <p className="mt-2 text-slate-500">
          Sistemdə edilən əsas əməliyyatların tarixçəsi.
        </p>
        <p className="mt-2 text-xs text-slate-400">
          Giriş: {profile?.full_name || profile?.email || "Bilinmir"}
        </p>
      </div>

      <div className="rounded-2xl border bg-white shadow-sm">
        <div className="border-b p-5">
          <h2 className="text-lg font-bold">Son əməliyyatlar</h2>
          <p className="text-sm text-slate-500">
            {logs.length} qeyd göstərilir
          </p>
        </div>

        {logs.length === 0 ? (
          <div className="p-8 text-center text-slate-500">
            Hələ audit log yoxdur.
          </div>
        ) : (
          <div className="divide-y">
            {logs.map((log) => (
              <div key={log.id} className="p-5">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div>
                    <p className="font-bold">{log.description || log.action}</p>

                    <p className="mt-1 text-sm text-slate-500">
                      İstifadəçi:{" "}
                      {log.profiles?.full_name ||
                        log.profiles?.email ||
                        "Bilinmir"}
                    </p>

                    <p className="mt-1 text-sm text-slate-500">
                      Entity: {log.entity_type}
                    </p>
                  </div>

                  <div className="flex flex-col items-start gap-2 md:items-end">
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                      {log.action}
                    </span>

                    <p className="text-xs text-slate-500">
                      {formatDate(log.created_at)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}