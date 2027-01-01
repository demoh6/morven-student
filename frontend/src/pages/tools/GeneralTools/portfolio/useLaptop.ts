import { useEffect, useState } from 'react';
import { usePlatform } from '@/hooks/usePlatform';

const QUERY = '(min-width: 1024px)';

/** True on a laptop/desktop with room for two columns; never on phones or tablets, however wide. */
export function useLaptop(): boolean {
  const { isDesktop } = usePlatform();
  const [wide, setWide] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(QUERY);
    const update = () => setWide(mql.matches);
    update();
    mql.addEventListener?.('change', update);
    return () => mql.removeEventListener?.('change', update);
  }, []);
  return isDesktop && wide;
}
