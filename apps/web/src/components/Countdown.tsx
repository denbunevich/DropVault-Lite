import { useEffect, useState } from 'react';
import { formatDuration } from '../lib/time';

interface CountdownProps {
  targetIso: string;
  prefix?: string;
}

export function Countdown({ targetIso, prefix = 'Opens in' }: CountdownProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const handle = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => {
      window.clearInterval(handle);
    };
  }, []);

  const remainingMs = new Date(targetIso).getTime() - now;

  return <span>{`${prefix} ${formatDuration(remainingMs)}`}</span>;
}
