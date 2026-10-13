'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return <html lang="fr"><body><main style={{ maxWidth: 560, margin: '12vh auto', padding: 24, fontFamily: 'Arial,sans-serif' }}><p style={{ color: '#4f46e5', fontWeight: 700 }}>DEVISFLASH</p><h1>Une erreur est survenue</h1><p>Vos données enregistrées restent protégées. Réessayez ou contactez-nous si le problème persiste.</p><button onClick={() => reset()} style={{ minHeight: 44, padding: '0 18px', border: 0, borderRadius: 9, background: '#4f46e5', color: 'white', fontWeight: 700 }}>Réessayer</button></main></body></html>;
}
