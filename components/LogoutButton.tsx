'use client';

import { useRouter } from 'next/navigation';
import { logoutAction } from '@/lib/auth/actions';

export default function LogoutButton() {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        await logoutAction();
        router.push('/login');
        router.refresh();
      }}
      className="w-full border border-bad text-bad font-semibold rounded-xl py-3"
    >
      Keluar
    </button>
  );
}
