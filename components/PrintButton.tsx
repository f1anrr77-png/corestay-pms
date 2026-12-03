'use client';

export default function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="no-print bg-ink text-white px-5 py-2 rounded font-semibold shadow"
    >
      🖨️ Print / Simpan sebagai PDF
    </button>
  );
}
