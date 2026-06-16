"use client";

import { useEffect, useState } from "react";
import Sidebar from "@/components/Sidebar";
import Header from "@/components/Header";
import {
  getCurrentProfile,
  type CurrentProfile,
} from "@/lib/auth/getCurrentProfile";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [profile, setProfile] = useState<CurrentProfile | null>(null);

  useEffect(() => {
    async function loadProfile() {
      const data = await getCurrentProfile();
      setProfile(data);
    }

    loadProfile();
  }, []);

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar profile={profile} />

      <div className="flex flex-1 flex-col">
        <Header profile={profile} />

        <main className="flex-1 p-6">
          {children}
        </main>
      </div>
    </div>
  );
}