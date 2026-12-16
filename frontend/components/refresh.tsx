'use client';

import {useEffect} from 'react';
import {useRouter} from 'next/navigation';

// Poll the server component data without adding a client state library.
export function Refresh({seconds = 45}:{seconds?:number}) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
