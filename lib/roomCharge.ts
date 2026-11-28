// Shared helper: hitung Service Amount & Tax Amount untuk 1 malam room charge,
// berdasarkan Service% / Tax% yang di-setup per Room Type (lihat Master Kamar).
//
// SEBELUM PERBAIKAN: room charge yang di-posting otomatis (night audit maupun
// backfill saat checkout) selalu menulis service_amount=0 dan tax_amount=0,
// jadi tagihan kamar tamu tidak pernah kena service & tax otomatis — beda
// dengan F&B POS yang sudah benar. Ini titik pusat perbaikannya: dipakai oleh
// app/reports/night-audit/actions.ts DAN app/reservations/actions.ts supaya
// hasilnya konsisten (satu sumber logic, tidak dobel).
export async function computeRoomChargeBreakdown(
  supabase: any,
  roomId: string | null | undefined,
  amount: number
): Promise<{ amount: number; service_amount: number; tax_amount: number }> {
  if (!roomId || !amount) {
    return { amount: amount ?? 0, service_amount: 0, tax_amount: 0 };
  }

  const { data: room } = await supabase
    .from('rooms')
    .select('room_types(service_percent, tax_percent)')
    .eq('id', roomId)
    .single();

  const servicePercent = Number(room?.room_types?.service_percent ?? 10);
  const taxPercent = Number(room?.room_types?.tax_percent ?? 11);

  // Sesuai pola di referensi (Master Guest Bill): Service dan Tax dihitung
  // masing-masing langsung dari Rate dasar, bukan bertumpuk (tax bukan dari
  // rate+service). Dibulatkan ke rupiah penuh.
  const service_amount = Math.round((amount * servicePercent) / 100);
  const tax_amount = Math.round((amount * taxPercent) / 100);

  return { amount, service_amount, tax_amount };
}
