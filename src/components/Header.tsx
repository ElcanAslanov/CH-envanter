"use client";

import { supabase } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import type { CurrentProfile } from "@/lib/auth/getCurrentProfile";

type HeaderProps = {
  profile: CurrentProfile | null;
};

export default function Header({ profile }: HeaderProps) {
  const router = useRouter();

  async function handleLogout() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <header className="h-16 border-b bg-white px-6 flex items-center justify-between">
      <div>
        <h1 className="font-semibold">
          İnventarizasiya Sistemi
        </h1>

        <p className="text-xs text-gray-500">
          {profile?.full_name || profile?.email}
        </p>
      </div>

      <button
        onClick={handleLogout}
        className="rounded-lg bg-red-600 px-4 py-2 text-white text-sm"
      >
        Çıxış
      </button>
    </header>
  );
}