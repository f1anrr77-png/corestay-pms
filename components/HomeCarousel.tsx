'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

export type Slide = { title: string; value: string; sub: string; href: string; gradient: string };

// Banner geser otomatis + indikator titik (aktif = pil merah), seperti di contoh.
export default function HomeCarousel({ slides }: { slides: Slide[] }) {
  const [i, setI] = useState(0);
  const startX = useRef<number | null>(null);
  const n = slides.length;

  useEffect(() => {
    if (n < 2) return;
    const t = setInterval(() => setI((v) => (v + 1) % n), 4500);
    return () => clearInterval(t);
  }, [n, i]);

  if (n === 0) return null;

  return (
    <div>
      <div
        className="overflow-hidden rounded-[28px]"
        onTouchStart={(e) => { startX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          if (startX.current === null) return;
          const dx = e.changedTouches[0].clientX - startX.current;
          if (Math.abs(dx) > 40) setI((v) => (dx < 0 ? (v + 1) % n : (v - 1 + n) % n));
          startX.current = null;
        }}
      >
        <div className="flex transition-transform duration-500 ease-out" style={{ transform: `translateX(-${i * 100}%)` }}>
          {slides.map((s) => (
            <Link key={s.title} href={s.href} className={`shrink-0 w-full h-56 p-6 text-white flex flex-col justify-between ${s.gradient}`}>
              <div className="text-xs tracking-[0.2em] font-semibold opacity-80 uppercase">{s.title}</div>
              <div>
                <div className="font-display text-5xl leading-none">{s.value}</div>
                <div className="text-sm mt-2 opacity-90">{s.sub}</div>
              </div>
            </Link>
          ))}
        </div>
      </div>
      <div className="flex justify-center gap-2 mt-4">
        {slides.map((s, idx) => (
          <button
            key={s.title}
            aria-label={`Slide ${idx + 1}`}
            onClick={() => setI(idx)}
            className={`h-3 rounded-full transition-all ${idx === i ? 'w-7 bg-bad' : 'w-3 bg-gray-300'}`}
          />
        ))}
      </div>
    </div>
  );
}
