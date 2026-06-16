import { supabase } from "@/lib/supabase/client";

type AuditParams = {
  user_id?: string | null;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  description?: string | null;
  old_data?: any;
  new_data?: any;
};

export async function logAudit({
  user_id,
  action,
  entity_type,
  entity_id,
  description,
  old_data,
  new_data,
}: AuditParams) {
  const { error } = await supabase.from("audit_logs").insert({
    user_id: user_id || null,
    action,
    entity_type,
    entity_id: entity_id || null,
    description: description || null,
    old_data: old_data || null,
    new_data: new_data || null,
  });

  if (error) {
    console.error("Audit log error:", error);
  }
}