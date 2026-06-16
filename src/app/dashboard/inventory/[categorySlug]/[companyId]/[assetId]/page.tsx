"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { logAudit } from "@/lib/audit/logAudit";
import {
  getCurrentProfile,
  type CurrentProfile,
} from "@/lib/auth/getCurrentProfile";
import { can, getUserPermissions } from "@/lib/auth/permission";

type Asset = {
  id: string;
  inventory_code: string;
  name: string;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  purchase_date: string | null;
  purchase_price: number | null;
  current_value: number | null;
  supplier: string | null;
  warranty_end_date: string | null;
  location: string | null;
  assigned_person: string | null;
  assigned_user_id: string | null;
  subcategory_id: string | null;
  asset_subcategories?: {
    name: string | null;
    slug: string | null;
  } | null;
  status: string;
  condition: string;
  description: string | null;
  created_at: string;
  profiles?: {
    full_name: string | null;
    email: string | null;
  } | null;
};

type AssetFile = {
  id: string;
  asset_id: string;
  file_name: string;
  file_url: string;
  file_type: string;
  created_at: string;
};

type AssignUser = {
  id: string;
  full_name: string | null;
  email: string | null;
};

type Assignment = {
  id: string;
  asset_id: string;
  assigned_to: string | null;
  assigned_person: string | null;
  action: string;
  note: string | null;
  assigned_at: string | null;
  returned_at: string | null;
  created_at: string;
  profiles?: {
    full_name: string | null;
    email: string | null;
  } | null;
};

type Repair = {
  id: string;
  asset_id: string;
  repair_type: string | null;
  problem_description: string;
  service_company: string | null;
  repair_cost: number | null;
  started_at: string | null;
  completed_at: string | null;
  status: string;
  created_at: string;
};

function getStatusLabel(status: string) {
  switch (status) {
    case "STOCK":
      return "Stokda";
    case "ASSIGNED":
      return "Təhkim olunub";
    case "IN_REPAIR":
      return "Təmirdə";
    case "WRITTEN_OFF":
      return "Silinib";
    case "LOST":
      return "İtib";
    default:
      return status;
  }
}

function getConditionLabel(condition: string) {
  switch (condition) {
    case "NEW":
      return "Yeni";
    case "GOOD":
      return "Yaxşı";
    case "USED":
      return "İstifadə olunmuş";
    case "DAMAGED":
      return "Zədələnmiş";
    default:
      return condition;
  }
}

function getStatusClass(status: string) {
  switch (status) {
    case "STOCK":
      return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    case "ASSIGNED":
      return "bg-blue-50 text-blue-700 ring-blue-200";
    case "IN_REPAIR":
      return "bg-amber-50 text-amber-700 ring-amber-200";
    case "WRITTEN_OFF":
      return "bg-slate-100 text-slate-700 ring-slate-200";
    case "LOST":
      return "bg-red-50 text-red-700 ring-red-200";
    default:
      return "bg-slate-100 text-slate-700 ring-slate-200";
  }
}

function money(value: number | null) {
  if (value === null || value === undefined) return "-";
  return `${value.toLocaleString("az-AZ")} ₼`;
}

function formatDate(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("az-AZ");
}

function isImage(fileName: string) {
  return /\.(jpg|jpeg|png|webp|gif)$/i.test(fileName);
}

function getStoragePathFromPublicUrl(url: string) {
  const marker = "/storage/v1/object/public/asset-files/";
  const index = url.indexOf(marker);
  if (index === -1) return null;
  return decodeURIComponent(url.slice(index + marker.length));
}

export default function AssetDetailPage() {
  const params = useParams();

  const categorySlug = params.categorySlug as string;
  const companyId = params.companyId as string;
  const assetId = params.assetId as string;

  const [profile, setProfile] = useState<CurrentProfile | null>(null);
  const [permissionList, setPermissionList] = useState<string[]>([]);

  const [asset, setAsset] = useState<Asset | null>(null);
  const [files, setFiles] = useState<AssetFile[]>([]);
  const [assignUsers, setAssignUsers] = useState<AssignUser[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [repairs, setRepairs] = useState<Repair[]>([]);
  const [loading, setLoading] = useState(true);

  const [uploading, setUploading] = useState(false);
  const [fileType, setFileType] = useState("OTHER");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [assigning, setAssigning] = useState(false);
  const [assignmentForm, setAssignmentForm] = useState({
    assigned_to: "",
    assigned_person: "",
    note: "",
  });

  const [repairing, setRepairing] = useState(false);
  const [repairForm, setRepairForm] = useState({
    repair_type: "",
    problem_description: "",
    service_company: "",
    repair_cost: "",
  });

  const canManageFiles = can(permissionList, "asset.files.manage");
  const canManageAssignment = can(permissionList, "asset.assignment.manage");
  const canManageRepair = can(permissionList, "asset.repair.manage");

  async function loadData() {
    setLoading(true);

    const profileData = await getCurrentProfile();
    setProfile(profileData);

    const permissions = await getUserPermissions(profileData);
    setPermissionList(permissions);

    const { data: assetData, error: assetError } = await supabase
      .from("assets")
      .select(`
        id,
        inventory_code,
        name,
        brand,
        model,
        serial_number,
        purchase_date,
        purchase_price,
        current_value,
        supplier,
        warranty_end_date,
        location,
        assigned_person,
        assigned_user_id,
subcategory_id,
asset_subcategories:subcategory_id (
  name,
  slug
),
        profiles:assigned_user_id (
          full_name,
          email
        ),
        status,
        condition,
        description,
        created_at
      `)
      .eq("id", assetId)
      .single();

    if (assetError || !assetData) {
      console.error("Asset detail error:", assetError);
      alert("İnventar tapılmadı");
      setLoading(false);
      return;
    }

    setAsset(assetData as unknown as Asset);

    const { data: usersData } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .eq("company_id", companyId)
      .order("full_name", { ascending: true });

    setAssignUsers(usersData || []);

    const { data: fileData, error: fileError } = await supabase
      .from("asset_files")
      .select("id, asset_id, file_name, file_url, file_type, created_at")
      .eq("asset_id", assetId)
      .order("created_at", { ascending: false });

    if (fileError) console.error("Asset files error:", fileError);
    setFiles(fileData || []);

    const { data: assignmentData, error: assignmentError } = await supabase
      .from("asset_assignments")
      .select(`
        id,
        asset_id,
        assigned_to,
        assigned_person,
        action,
        note,
        assigned_at,
        returned_at,
        created_at,
        profiles:assigned_to (
          full_name,
          email
        )
      `)
      .eq("asset_id", assetId)
      .order("created_at", { ascending: false });

    if (assignmentError) console.error("Assignment error:", assignmentError);
    setAssignments((assignmentData || []) as unknown as Assignment[]);

    const { data: repairData, error: repairError } = await supabase
      .from("asset_repairs")
      .select(`
        id,
        asset_id,
        repair_type,
        problem_description,
        service_company,
        repair_cost,
        started_at,
        completed_at,
        status,
        created_at
      `)
      .eq("asset_id", assetId)
      .order("created_at", { ascending: false });

    if (repairError) console.error("Repair error:", repairError);
    setRepairs((repairData || []) as unknown as Repair[]);

    setLoading(false);
  }

  async function handleUploadFile() {
    if (!canManageFiles) {
      alert("Fayl idarə etmək üçün yetkiniz yoxdur");
      return;
    }

    if (!selectedFile || !asset) {
      alert("Fayl seçin");
      return;
    }

    setUploading(true);

    const safeName = selectedFile.name.replace(/\s+/g, "_");
    const path = `${asset.id}/${Date.now()}-${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from("asset-files")
      .upload(path, selectedFile);

    if (uploadError) {
      console.error("Upload error:", uploadError);
      alert(JSON.stringify(uploadError));
      setUploading(false);
      return;
    }

    const { data: publicData } = supabase.storage
      .from("asset-files")
      .getPublicUrl(path);

    const { error: insertError } = await supabase.from("asset_files").insert({
      asset_id: asset.id,
      file_name: selectedFile.name,
      file_url: publicData.publicUrl,
      file_type: fileType,
      uploaded_by: profile?.id || null,
    });

    setUploading(false);
    setSelectedFile(null);

    if (insertError) {
      console.error("Insert file error:", insertError);
      alert(JSON.stringify(insertError));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "UPLOAD_FILE",
      entity_type: "ASSET",
      entity_id: asset.id,
      description: `${asset.name} inventarına fayl yükləndi: ${selectedFile.name}`,
      new_data: {
        file_name: selectedFile.name,
        file_type: fileType,
      },
    });

    await loadData();
    alert("Fayl yükləndi");
  }

  async function handleDeleteFile(file: AssetFile) {
    if (!canManageFiles) {
      alert("Fayl silmək üçün yetkiniz yoxdur");
      return;
    }

    const confirmed = window.confirm("Bu faylı silmək istəyirsiniz?");
    if (!confirmed) return;

    const storagePath = getStoragePathFromPublicUrl(file.file_url);

    if (storagePath) {
      await supabase.storage.from("asset-files").remove([storagePath]);
    }

    const { error } = await supabase
      .from("asset_files")
      .delete()
      .eq("id", file.id);

    if (error) {
      console.error("Delete file error:", error);
      alert(JSON.stringify(error));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "DELETE_FILE",
      entity_type: "ASSET",
      entity_id: asset?.id,
      description: `Fayl silindi: ${file.file_name}`,
      old_data: file,
    });

    await loadData();
    alert("Fayl silindi");
  }

  async function handleCreateAssignment(e: React.FormEvent) {
    e.preventDefault();

    if (!canManageAssignment) {
      alert("Təhkim idarə etmək üçün yetkiniz yoxdur");
      return;
    }

    if (!asset) return;

    if (!assignmentForm.assigned_to && !assignmentForm.assigned_person.trim()) {
      alert("Təhkim olunan user və ya şəxs/qeyd daxil edin");
      return;
    }

    setAssigning(true);

    const selectedUser = assignUsers.find(
      (user) => user.id === assignmentForm.assigned_to
    );

    const assignedPerson =
      assignmentForm.assigned_person.trim() ||
      selectedUser?.full_name ||
      selectedUser?.email ||
      null;

    const { error: insertError } = await supabase
      .from("asset_assignments")
      .insert({
        asset_id: asset.id,
        assigned_to: assignmentForm.assigned_to || null,
        assigned_person: assignedPerson,
        action: "ASSIGNED",
        note: assignmentForm.note.trim() || null,
        assigned_at: new Date().toISOString(),
        created_by: profile?.id || null,
      });

    if (insertError) {
      console.error("Create assignment error:", insertError);
      alert(JSON.stringify(insertError));
      setAssigning(false);
      return;
    }

    const { error: updateError } = await supabase
      .from("assets")
      .update({
        assigned_user_id: assignmentForm.assigned_to || null,
        assigned_person: assignedPerson,
        status: "ASSIGNED",
        updated_at: new Date().toISOString(),
      })
      .eq("id", asset.id);

    setAssigning(false);

    if (updateError) {
      console.error("Update asset assignment error:", updateError);
      alert(JSON.stringify(updateError));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "ASSIGN_ASSET",
      entity_type: "ASSET",
      entity_id: asset.id,
      description: `${asset.name} inventarı təhkim olundu`,
      new_data: {
        assigned_to: assignmentForm.assigned_to || null,
        assigned_person: assignedPerson,
        note: assignmentForm.note,
      },
    });

    setAssignmentForm({
      assigned_to: "",
      assigned_person: "",
      note: "",
    });

    await loadData();
    alert("Təhkim əlavə olundu");
  }

  async function handleReturnAssignment(assignment: Assignment) {
    if (!canManageAssignment) {
      alert("Təhkim idarə etmək üçün yetkiniz yoxdur");
      return;
    }

    if (!asset) return;

    const confirmed = window.confirm("Bu inventarı stoka qaytarmaq istəyirsiniz?");
    if (!confirmed) return;

    setAssigning(true);

    const { error: assignmentError } = await supabase
      .from("asset_assignments")
      .update({
        action: "RETURNED",
        returned_at: new Date().toISOString(),
      })
      .eq("id", assignment.id);

    if (assignmentError) {
      console.error("Return assignment error:", assignmentError);
      alert(JSON.stringify(assignmentError));
      setAssigning(false);
      return;
    }

    const { error: assetError } = await supabase
      .from("assets")
      .update({
        assigned_user_id: null,
        assigned_person: null,
        status: "STOCK",
        updated_at: new Date().toISOString(),
      })
      .eq("id", asset.id);

    setAssigning(false);

    if (assetError) {
      console.error("Return asset error:", assetError);
      alert(JSON.stringify(assetError));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "RETURN_ASSET",
      entity_type: "ASSET",
      entity_id: asset.id,
      description: `${asset.name} inventarı stoka qaytarıldı`,
      old_data: assignment,
    });

    await loadData();
    alert("İnventar stoka qaytarıldı");
  }

  async function handleCreateRepair(e: React.FormEvent) {
    e.preventDefault();

    if (!canManageRepair) {
      alert("Təmir idarə etmək üçün yetkiniz yoxdur");
      return;
    }

    if (!asset) return;

    if (!repairForm.problem_description.trim()) {
      alert("Problem təsviri vacibdir");
      return;
    }

    setRepairing(true);

    const { error: insertError } = await supabase.from("asset_repairs").insert({
      asset_id: asset.id,
      repair_type: repairForm.repair_type.trim() || null,
      problem_description: repairForm.problem_description.trim(),
      service_company: repairForm.service_company.trim() || null,
      repair_cost: repairForm.repair_cost ? Number(repairForm.repair_cost) : null,
      started_at: new Date().toISOString(),
      status: "OPEN",
      created_by: profile?.id || null,
    });

    if (insertError) {
      console.error("Create repair error:", insertError);
      alert(JSON.stringify(insertError));
      setRepairing(false);
      return;
    }

    const { error: assetError } = await supabase
      .from("assets")
      .update({
        status: "IN_REPAIR",
        updated_at: new Date().toISOString(),
      })
      .eq("id", asset.id);

    setRepairing(false);

    if (assetError) {
      console.error("Update asset repair status error:", assetError);
      alert(JSON.stringify(assetError));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "CREATE_REPAIR",
      entity_type: "ASSET",
      entity_id: asset.id,
      description: `${asset.name} təmirə göndərildi`,
      new_data: {
        repair_type: repairForm.repair_type,
        problem_description: repairForm.problem_description,
        service_company: repairForm.service_company,
        repair_cost: repairForm.repair_cost,
      },
    });

    setRepairForm({
      repair_type: "",
      problem_description: "",
      service_company: "",
      repair_cost: "",
    });

    await loadData();
    alert("Təmir qeydi əlavə olundu");
  }

  async function handleCompleteRepair(repair: Repair) {
    if (!canManageRepair) {
      alert("Təmir idarə etmək üçün yetkiniz yoxdur");
      return;
    }

    if (!asset) return;

    const confirmed = window.confirm("Bu təmiri tamamlanmış kimi qeyd edirsiniz?");
    if (!confirmed) return;

    setRepairing(true);

    const { error: repairError } = await supabase
      .from("asset_repairs")
      .update({
        status: "COMPLETED",
        completed_at: new Date().toISOString(),
      })
      .eq("id", repair.id);

    if (repairError) {
      console.error("Complete repair error:", repairError);
      alert(JSON.stringify(repairError));
      setRepairing(false);
      return;
    }

    const hasOpenOtherRepair = repairs.some(
      (item) => item.id !== repair.id && item.status === "OPEN"
    );

    if (!hasOpenOtherRepair) {
      const nextStatus =
        asset.assigned_user_id || asset.assigned_person ? "ASSIGNED" : "STOCK";

      const { error: assetError } = await supabase
        .from("assets")
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", asset.id);

      if (assetError) {
        console.error("Update asset after repair error:", assetError);
        alert(JSON.stringify(assetError));
        setRepairing(false);
        return;
      }
    }

    setRepairing(false);

    await logAudit({
      user_id: profile?.id,
      action: "COMPLETE_REPAIR",
      entity_type: "ASSET",
      entity_id: asset.id,
      description: `${asset.name} təmirdən qaytarıldı`,
      old_data: repair,
    });

    await loadData();
    alert("Təmir tamamlandı");
  }

  async function handleDeleteRepair(repair: Repair) {
    if (!canManageRepair) {
      alert("Təmir silmək üçün yetkiniz yoxdur");
      return;
    }

    const confirmed = window.confirm("Bu təmir qeydini silmək istəyirsiniz?");
    if (!confirmed) return;

    setRepairing(true);

    const { error } = await supabase
      .from("asset_repairs")
      .delete()
      .eq("id", repair.id);

    setRepairing(false);

    if (error) {
      console.error("Delete repair error:", error);
      alert(JSON.stringify(error));
      return;
    }

    await logAudit({
      user_id: profile?.id,
      action: "DELETE_REPAIR",
      entity_type: "ASSET",
      entity_id: asset?.id,
      description: `${asset?.name || "Inventar"} üçün təmir qeydi silindi`,
      old_data: repair,
    });

    await loadData();
    alert("Təmir qeydi silindi");
  }

  useEffect(() => {
    loadData();
  }, [assetId]);

  if (loading) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
        Yüklənir...
      </div>
    );
  }

  if (!asset) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-slate-500 shadow-sm">
        İnventar tapılmadı.
      </div>
    );
  }

  const activeAssignment = assignments.find(
    (item) => item.action === "ASSIGNED" && !item.returned_at
  );

  return (
    <div className="space-y-6 text-slate-900">
      <div className="rounded-2xl border bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <Link
              href={`/dashboard/inventory/${categorySlug}/${companyId}`}
              className="text-sm font-semibold text-slate-500 hover:text-slate-900"
            >
              ← Geri qayıt
            </Link>

            <h1 className="mt-3 text-3xl font-bold tracking-tight">
              {asset.name}
            </h1>

            <p className="mt-2 font-mono text-sm text-slate-500">
              {asset.inventory_code}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <span
              className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ring-1 ${getStatusClass(
                asset.status
              )}`}
            >
              {getStatusLabel(asset.status)}
            </span>

            <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
              {getConditionLabel(asset.condition)}
            </span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Info label="Marka / Model" value={`${asset.brand || "-"} / ${asset.model || "-"}`} />
        <Info label="Seriya nömrəsi" value={asset.serial_number || "-"} />
        <Info label="Mövcud dəyər" value={money(asset.current_value)} />
        <Info label="Yerləşmə" value={asset.location || "-"} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2 rounded-2xl border bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold">Ətraflı məlumat</h2>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <Info
              label="Alt kateqoriya"
              value={asset.asset_subcategories?.name || "-"}
            />
            <Info label="Alış tarixi" value={formatDate(asset.purchase_date)} />
            <Info label="Alış qiyməti" value={money(asset.purchase_price)} />
            <Info label="Təchizatçı" value={asset.supplier || "-"} />
            <Info label="Zəmanət bitmə tarixi" value={formatDate(asset.warranty_end_date)} />
            <Info
              label="Hazırda kimdədir"
              value={
                asset.profiles?.full_name ||
                asset.profiles?.email ||
                asset.assigned_person ||
                "-"
              }
            />
            <Info label="Əlavə təhkim qeydi" value={asset.assigned_person || "-"} />
          </div>

          <div className="mt-5 rounded-xl bg-slate-50 p-4">
            <p className="text-sm font-semibold text-slate-500">Qeyd</p>
            <p className="mt-2 text-sm text-slate-700">
              {asset.description || "Qeyd yoxdur."}
            </p>
          </div>
        </div>

        <div className="rounded-2xl border bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold">Fayl yüklə</h2>

          {canManageFiles ? (
            <div className="mt-5 space-y-4">
              <select
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
                value={fileType}
                onChange={(e) => setFileType(e.target.value)}
              >
                <option value="PHOTO">Foto</option>
                <option value="INVOICE">Qaimə</option>
                <option value="WARRANTY">Zəmanət sənədi</option>
                <option value="ACT">Akt</option>
                <option value="OTHER">Digər</option>
              </select>

              <input
                type="file"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                disabled={uploading}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm"
              />

              <button
                type="button"
                onClick={handleUploadFile}
                disabled={uploading || !selectedFile}
                className="w-full rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
              >
                {uploading ? "Yüklənir..." : "Faylı yüklə"}
              </button>
            </div>
          ) : (
            <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
              Bu hesabın fayl yükləmək/silmək yetkisi yoxdur.
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {canManageAssignment && (
          <form
            onSubmit={handleCreateAssignment}
            className="rounded-2xl border bg-white p-6 shadow-sm"
          >
            <h2 className="text-xl font-bold">Təhkim əlavə et</h2>

            <div className="mt-5 space-y-4">
              <select
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
                value={assignmentForm.assigned_to}
                onChange={(e) =>
                  setAssignmentForm({
                    ...assignmentForm,
                    assigned_to: e.target.value,
                  })
                }
              >
                <option value="">User seç</option>
                {assignUsers.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.full_name || user.email || "Adsız istifadəçi"}
                  </option>
                ))}
              </select>

              <input
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
                placeholder="User yoxdursa şəxs/şöbə yaz"
                value={assignmentForm.assigned_person}
                onChange={(e) =>
                  setAssignmentForm({
                    ...assignmentForm,
                    assigned_person: e.target.value,
                  })
                }
              />

              <textarea
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
                placeholder="Qeyd"
                rows={3}
                value={assignmentForm.note}
                onChange={(e) =>
                  setAssignmentForm({
                    ...assignmentForm,
                    note: e.target.value,
                  })
                }
              />

              <button
                disabled={assigning}
                className="w-full rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
              >
                {assigning ? "Yadda saxlanılır..." : "Təhkim et"}
              </button>
            </div>
          </form>
        )}

        <div className="xl:col-span-2 rounded-2xl border bg-white shadow-sm">
          <div className="border-b p-5">
            <h2 className="text-xl font-bold">Təhkim tarixçəsi</h2>
            <p className="mt-1 text-sm text-slate-500">
              {assignments.length} qeyd var
            </p>
          </div>

          {assignments.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              Təhkim tarixçəsi yoxdur.
            </div>
          ) : (
            <div className="divide-y">
              {assignments.map((item) => (
                <div key={item.id} className="p-5">
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div>
                      <p className="font-bold">
                        {item.profiles?.full_name ||
                          item.profiles?.email ||
                          item.assigned_person ||
                          "-"}
                      </p>

                      <p className="mt-1 text-sm text-slate-500">
                        Verilmə: {formatDate(item.assigned_at)}
                      </p>

                      <p className="mt-1 text-sm text-slate-500">
                        Qaytarılma: {formatDate(item.returned_at)}
                      </p>

                      {item.note && (
                        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                          {item.note}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-start gap-2 md:items-end">
                      <span
                        className={
                          item.returned_at || item.action === "RETURNED"
                            ? "rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700"
                            : "rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700"
                        }
                      >
                        {item.returned_at || item.action === "RETURNED"
                          ? "Qaytarılıb"
                          : "Aktiv təhkim"}
                      </span>

                      {canManageAssignment &&
                        !item.returned_at &&
                        item.action === "ASSIGNED" &&
                        activeAssignment?.id === item.id && (
                          <button
                            onClick={() => handleReturnAssignment(item)}
                            disabled={assigning}
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
                          >
                            Stoka qaytar
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {canManageRepair && (
          <form
            onSubmit={handleCreateRepair}
            className="rounded-2xl border bg-white p-6 shadow-sm"
          >
            <h2 className="text-xl font-bold">Təmir qeydi əlavə et</h2>

            <div className="mt-5 space-y-4">
              <input
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
                placeholder="Təmir tipi"
                value={repairForm.repair_type}
                onChange={(e) =>
                  setRepairForm({
                    ...repairForm,
                    repair_type: e.target.value,
                  })
                }
              />

              <textarea
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
                placeholder="Problem təsviri *"
                rows={3}
                value={repairForm.problem_description}
                onChange={(e) =>
                  setRepairForm({
                    ...repairForm,
                    problem_description: e.target.value,
                  })
                }
              />

              <input
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
                placeholder="Servis şirkəti"
                value={repairForm.service_company}
                onChange={(e) =>
                  setRepairForm({
                    ...repairForm,
                    service_company: e.target.value,
                  })
                }
              />

              <input
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-slate-400"
                type="number"
                placeholder="Təmir xərci"
                value={repairForm.repair_cost}
                onChange={(e) =>
                  setRepairForm({
                    ...repairForm,
                    repair_cost: e.target.value,
                  })
                }
              />

              <button
                disabled={repairing}
                className="w-full rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
              >
                {repairing ? "Yadda saxlanılır..." : "Təmirə göndər"}
              </button>
            </div>
          </form>
        )}

        <div className="xl:col-span-2 rounded-2xl border bg-white shadow-sm">
          <div className="border-b p-5">
            <h2 className="text-xl font-bold">Təmir tarixçəsi</h2>
            <p className="mt-1 text-sm text-slate-500">
              {repairs.length} qeyd var
            </p>
          </div>

          {repairs.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              Təmir tarixçəsi yoxdur.
            </div>
          ) : (
            <div className="divide-y">
              {repairs.map((repair) => (
                <div key={repair.id} className="p-5">
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div>
                      <p className="font-bold">
                        {repair.repair_type || "Təmir qeydi"}
                      </p>

                      <p className="mt-2 text-sm text-slate-700">
                        {repair.problem_description}
                      </p>

                      <p className="mt-2 text-sm text-slate-500">
                        Servis: {repair.service_company || "-"}
                      </p>

                      <p className="mt-1 text-sm text-slate-500">
                        Xərc: {money(repair.repair_cost)}
                      </p>

                      <p className="mt-1 text-sm text-slate-500">
                        Başlama: {formatDate(repair.started_at)}
                      </p>

                      <p className="mt-1 text-sm text-slate-500">
                        Tamamlanma: {formatDate(repair.completed_at)}
                      </p>
                    </div>

                    <div className="flex flex-col items-start gap-2 md:items-end">
                      <span
                        className={
                          repair.status === "COMPLETED"
                            ? "rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700"
                            : "rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700"
                        }
                      >
                        {repair.status === "COMPLETED" ? "Tamamlanıb" : "Açıq"}
                      </span>

                      {canManageRepair && repair.status !== "COMPLETED" && (
                        <button
                          onClick={() => handleCompleteRepair(repair)}
                          disabled={repairing}
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
                        >
                          Təmir tamamlandı
                        </button>
                      )}

                      {canManageRepair && (
                        <button
                          onClick={() => handleDeleteRepair(repair)}
                          disabled={repairing}
                          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                        >
                          Sil
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border bg-white shadow-sm">
        <div className="border-b p-5">
          <h2 className="text-xl font-bold">Fayllar</h2>
          <p className="mt-1 text-sm text-slate-500">
            {files.length} fayl əlavə olunub
          </p>
        </div>

        {files.length === 0 ? (
          <div className="p-8 text-center text-slate-500">
            Bu inventara fayl əlavə olunmayıb.
          </div>
        ) : (
          <div className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
            {files.map((file) => (
              <div
                key={file.id}
                className="rounded-2xl border bg-white p-4 shadow-sm"
              >
                {isImage(file.file_name) ? (
                  <img
                    src={file.file_url}
                    alt={file.file_name}
                    className="h-44 w-full rounded-xl object-cover"
                  />
                ) : (
                  <div className="flex h-44 items-center justify-center rounded-xl bg-slate-100 text-sm font-semibold text-slate-500">
                    Sənəd
                  </div>
                )}

                <div className="mt-4">
                  <p className="font-semibold">{file.file_name}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {file.file_type} · {formatDate(file.created_at)}
                  </p>
                </div>

                <div className="mt-4 flex gap-2">
                  <a
                    href={file.file_url}
                    target="_blank"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Aç
                  </a>

                  {canManageFiles && (
                    <button
                      onClick={() => handleDeleteFile(file)}
                      className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      Sil
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-slate-50 p-4">
      <p className="text-sm font-semibold text-slate-500">{label}</p>
      <p className="mt-2 font-medium text-slate-900">{value}</p>
    </div>
  );
}