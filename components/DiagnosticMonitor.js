'use client';
import { useEffect } from 'react';
import { auth } from '../lib/firebase';
import { startDiagnostics } from '../lib/diagnostics';
import { installChunkRecovery } from '../lib/chunkRecovery';

export default function DiagnosticMonitor() {
  useEffect(() => startDiagnostics({
    version: process.env.NEXT_PUBLIC_APP_VERSION,
    getToken: () => auth.currentUser?.getIdToken() || null,
  }), []);
  // Après un déploiement, un ancien fichier JS introuvable recharge la page une fois.
  useEffect(() => installChunkRecovery(), []);
  return null;
}
