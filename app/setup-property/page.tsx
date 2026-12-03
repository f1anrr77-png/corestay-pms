'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function SetupPropertyPage() {
  const router = useRouter();
  const supabase = createClient();

  const [propertyName, setPropertyName] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setLogoFile(file);
    setLogoPreview(file ? URL.createObjectURL(file) : null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      setError('Sesi login tidak ditemukan. Silakan login ulang.');
      setLoading(false);
      return;
    }

    let logoUrl: string | null = null;
    if (logoFile) {
      const path = `${userData.user.id}/logo-${Date.now()}.${logoFile.name.split('.').pop()}`;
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
      setError(rpcError.message);
      return;
    }

    router.push('/dashboard');
    router.refresh();
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-ink px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <h1 className="font-display text-2xl text-white">Lengkapi Properti Anda</h1>
          <p className="text-white/50 text-xs mt-1">Langkah terakhir sebelum mulai memakai sistem</p>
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

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-ink text-white rounded py-2 font-semibold hover:bg-slate transition disabled:opacity-50"
          >
            {loading ? 'Menyimpan...' : 'Simpan & Mulai'}
          </button>
        </form>
      </div>
    </div>
  );
}
