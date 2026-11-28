import { getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import RoomStatusBoard from '@/components/RoomStatusBoard';

export default async function RoomStatusPage() {
  const profile = await getProfile();

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 bg-gradient-to-b from-mist to-white min-h-screen">
        <h1 className="font-display text-2xl text-ink mb-1">🗺️ Room Status</h1>
        <p className="text-slate text-sm mb-5">Klik kamar untuk aksi cepat sesuai statusnya</p>
        <RoomStatusBoard />
      </main>
    </div>
  );
}
