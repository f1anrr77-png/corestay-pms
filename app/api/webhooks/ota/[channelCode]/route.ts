import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { createServiceRoleClient } from '@/lib/supabase/serviceRole';
import { approveOtaBookingCore } from '@/lib/otaBooking';

// URL pattern hotel Anda beri ke channel manager / OTA:
//   https://domain-anda.com/api/webhooks/ota/{channelCode}
// dengan header:  x-webhook-secret: <secret dari menu Channel Manager>
//
// Contoh body JSON yang diharapkan:
// {
//   "external_booking_id": "BDC-123456",
//   "guest_name": "John Doe",
//   "guest_phone": "0812xxxx",
//   "guest_email": "john@example.com",
//   "room_type_name": "Deluxe",
//   "check_in_date": "2026-09-01",
//   "check_out_date": "2026-09-03",
//   "rate": 500000,
//   "adults": 2,
//   "children": 0
// }
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function secretsMatch(a: unknown, b: unknown) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export async function POST(req: Request, { params }: { params: { channelCode: string } }) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Body harus JSON valid.' }, { status: 400 });
  }

  const providedSecret = req.headers.get('x-webhook-secret') || body.webhook_secret;

  let supabase;
  try {
    supabase = createServiceRoleClient();
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }

  const { data: channel } = await supabase
    .from('ota_channels')
    .select('*')
    .eq('code', params.channelCode)
    .eq('is_active', true)
    .maybeSingle();

  if (!channel) {
    return NextResponse.json({ error: 'Channel tidak ditemukan atau tidak aktif.' }, { status: 404 });
  }
  if (!secretsMatch(channel.webhook_secret, providedSecret)) {
    return NextResponse.json({ error: 'Webhook secret tidak valid.' }, { status: 401 });
  }

  const required = ['external_booking_id', 'guest_name', 'room_type_name', 'check_in_date', 'check_out_date'];
  for (const field of required) {
    if (!body[field]) {
      return NextResponse.json({ error: `Field '${field}' wajib diisi.` }, { status: 400 });
    }
  }

  // Escape wildcard LIKE (% dan _) agar nama dari OTA diperlakukan sebagai teks biasa,
  // dan batasi pencarian ke property milik channel ini (service role melewati RLS).
  const safeName = String(body.room_type_name).replace(/[\\%_]/g, (m) => '\\' + m);
  let roomTypeQuery = supabase.from('room_types').select('id').ilike('name', safeName).limit(1);
  if (channel.property_id) roomTypeQuery = roomTypeQuery.eq('property_id', channel.property_id);
  const { data: roomTypeRows } = await roomTypeQuery;
  const roomType = roomTypeRows?.[0] ?? null;

  const { data: booking, error: insertError } = await supabase
    .from('ota_bookings')
    .insert({
      channel_id: channel.id,
      property_id: channel.property_id ?? null,
      external_booking_id: body.external_booking_id,
      guest_name: body.guest_name,
      guest_phone: body.guest_phone ?? null,
      guest_email: body.guest_email ?? null,
      room_type_id: roomType?.id ?? null,
      check_in_date: body.check_in_date,
      check_out_date: body.check_out_date,
      rate: body.rate ?? 0,
      adults: body.adults ?? 1,
      children: body.children ?? 0,
      raw_payload: body,
      status: 'pending'
    })
    .select()
    .single();

  if (insertError) {
    console.error('[ota-webhook] insert gagal:', insertError.message);
    return NextResponse.json({ error: 'Gagal menyimpan booking OTA.' }, { status: 500 });
  }

  // Real-time lock: if this channel is configured to auto-approve, the room+date
  // range is blocked immediately, no staff action needed.
  if (channel.auto_approve && roomType) {
    try {
      const reservation = await approveOtaBookingCore(supabase, booking.id, null);
      return NextResponse.json({ ok: true, status: 'approved', reservation_id: reservation.id });
    } catch (e: any) {
      // Booking is still recorded as 'pending' for staff to resolve manually
      // (e.g. no room available for that type/date).
      return NextResponse.json({ ok: true, status: 'pending', warning: e.message });
    }
  }

  return NextResponse.json({ ok: true, status: 'pending', booking_id: booking.id });
}
