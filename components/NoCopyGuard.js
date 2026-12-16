'use client';
import { useEffect } from 'react';
import { installNoCopy } from '@/lib/noCopy';

export default function NoCopyGuard() {
  useEffect(() => installNoCopy(), []);
  return null;
}
