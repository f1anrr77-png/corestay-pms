'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { createClient } from '@/lib/supabase/client';

export default function RegisterPage() {
  const router = useRouter();
  const supabase = createClient();

  const [propertyName, setPropertyName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState(false);

  function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setLogoFile(file);
    setLogoPreview(file ? URL.createObjectURL(file) : null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } }
    });

    if (signUpError) {
      setError(signUpError.message);
      setLoading(false);
      return;
    }

    // If Supabase requires email confirmation, there is no active session yet.
    if (!signUpData.session) {
      setPendingConfirm(true);
      setLoading(false);
      return;
    }

    await finishPropertySetup();
  }

  async function finishPropertySetup() {
    let logoUrl: string | null = null;

    if (logoFile) {
      const { data: userData } = await supabase.auth.getUser();
      const path = `${userData.user?.id}/logo-${Date.now()}.${logoFile.name.split('.').pop()}`;
      const { error: uploadError } = await supabase.storage.from('property-logos').upload(path, logoFile);
      if (!uploadError) {
        const { data: publicUrlData } = supabase.storage.from('property-logos').getPublicUrl(path);
        logoUrl = publicUrlData.publicUrl;
      }
    }

    const { error: rpcError } = await supabase.rpc('register_property', {
      p_name: propertyName,
      p_logo_url: logoUrl
    });

    setLoading(false);

    if (rpcError) {
      setError(`Akun dibuat, tapi properti gagal disimpan: ${rpcError.message}. Coba lengkapi lagi di halaman Setup Properti setelah login.`);
      return;
    }

    router.push('/dashboard');
    router.refresh();
  }

  if (pendingConfirm) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-ink px-4">
        <div className="w-full max-w-sm bg-white rounded-lg p-6 shadow-xl text-center">
          <div className="text-3xl mb-3">📧</div>
          <h1 className="font-display text-lg text-ink mb-2">Cek Email Anda</h1>
          <p className="text-sm text-slate mb-4">
            Kami sudah mengirim link konfirmasi ke <strong>{email}</strong>. Setelah konfirmasi, login lalu lengkapi data properti Anda di halaman Setup Properti.
          </p>
          <a href="/login" className="text-sm font-semibold text-ink underline">Ke halaman Login</a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-ink px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <Image src="/logo.png" alt="Corestay" width={40} height={40} className="mx-auto mb-2" />
          <div className="text-brass tracking-[0.3em] text-xs font-semibold mb-1">CORESTAY PMS</div>
          <h1 className="font-display text-2xl text-white">Daftarkan Properti Baru</h1>
          <p className="text-white/50 text-xs mt-1">Buat akun admin & profil hotel Anda</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white rounded-lg p-6 shadow-xl space-y-4">
          {error && <div className="text-sm text-bad bg-red-50 border border-red-200 rounded px-3 py-2">{error}</div>}

          <div>
            <label className="block text-xs font-semibold text-slate mb-1">Logo Properti (opsional)</label>
            <div className="flex items-center gap-3">
              {logoPreview ? (
                <img src={logoPreview} alt="preview" className="w-12 h-12 rounded object-cover border border-line" />
              ) : (
                <div className="w-12 h-12 rounded border border-dashed border-line flex items-center justify-center text-slate text-xs">🏨</div>
              )}
              <input type="file" accept="image/*" onChange={handleLogoChange} className="text-xs" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate mb-1">Nama Properti / Hotel</label>
            <input
              required
              value={propertyName}
              onChange={(e) => setPropertyName(e.target.value)}
              placeholder="Contoh: Grand Sudirman Hotel"
              className="w-full border border-line rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-ink"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate mb-1">Nama Anda (Admin)</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full border border-line rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-ink"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-line rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-ink"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate mb-1">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-line rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-ink"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-ink text-white rounded py-2 font-semibold hover:bg-slate transition disabled:opacity-50"
          >
            {loading ? 'Mendaftarkan...' : 'Daftarkan Properti'}
          </button>
        </form>

        <p className="text-center text-white/50 text-xs mt-4">
          Sudah punya akun? <a href="/login" className="underline">Masuk di sini</a>
        </p>
      </div>
    </div>
  );
}
