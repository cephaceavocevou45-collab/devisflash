'use client';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';

type WidgetOptions = { amount: number; key: string; position: 'center'; sandbox: boolean; theme: string; partnerId: string; data: string };
type SuccessPayload = { transactionId?: string; transaction_id?: string };
declare global { interface Window { openKkiapayWidget?: (options: WidgetOptions) => void; addSuccessListener?: (callback: (data: SuccessPayload) => void) => void; addFailedListener?: (callback: (data: unknown) => void) => void } }

export function KkiapayPayButton({ amount, publicKey, partnerId, sandbox, onSuccess, onFailure, disabled, children, className = 'df-btn df-primary' }: {
  amount: number; publicKey: string; partnerId: string; sandbox: boolean; onSuccess: (transactionId: string) => void; onFailure?: () => void; disabled?: boolean; children: React.ReactNode; className?: string;
}) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const successRef = useRef(onSuccess);
  successRef.current = onSuccess;
  const failureRef = useRef(onFailure);
  failureRef.current = onFailure;
  useEffect(() => {
    if (!ready || !window.addSuccessListener) return;
    window.addSuccessListener((result) => {
      const transactionId = result.transactionId || result.transaction_id;
      setBusy(false);
      if (transactionId) successRef.current(transactionId);
    });
    window.addFailedListener?.(() => { setBusy(false); failureRef.current?.(); });
  }, [ready]);
  function open() {
    if (!window.openKkiapayWidget) return;
    setBusy(true);
    window.openKkiapayWidget({ amount, key: publicKey, position: 'center', sandbox, theme: '#4F46E5', partnerId, data: partnerId });
  }
  return <>
    <Script id="kkiapay-widget-sdk" src="https://cdn.kkiapay.me/k.js" strategy="afterInteractive" onReady={() => setReady(true)} />
    <button type="button" onClick={open} disabled={!ready || busy || disabled} className={className}>
      {busy ? <><LoaderCircle size={15} className="animate-spin"/>Paiement en cours…</> : ready ? children : 'Chargement du paiement…'}
    </button>
  </>;
}
