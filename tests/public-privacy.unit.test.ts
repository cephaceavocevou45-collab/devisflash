import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rateLimitResponse: vi.fn(),
  getPublicDocument: vi.fn(),
  getSuccessfulCustomerReceipts: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({ rateLimitResponse: mocks.rateLimitResponse }));
vi.mock('@/lib/security/origin', () => ({ sameOriginError: vi.fn(() => null) }));
vi.mock('@/components/PublicDocument', () => ({ PublicDocument: () => null }));
vi.mock('@/lib/data/access', () => ({
  getPublicDocument: mocks.getPublicDocument,
  getSuccessfulCustomerReceipts: mocks.getSuccessfulCustomerReceipts,
  approvePublicQuote: vi.fn(),
}));

import { GET } from '@/app/api/public/[id]/route';
import { generateMetadata } from '@/app/devis/[id]/page';
import PublicDocumentImage from '@/app/devis/[id]/opengraph-image';

const documentId = '4c9d7a0e-8239-41bc-b8a5-8c21aac20a34';

describe('public document privacy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rateLimitResponse.mockResolvedValue(null);
    mocks.getPublicDocument.mockResolvedValue({
      id: documentId,
      ownerId: 'owner-a',
      status: 'En attente',
      isPublic: true,
      payload: {
        id: documentId,
        type: 'Devis',
        date: '2026-10-13',
        business: { name: 'Entreprise A', phone: '+229 01 23 45 67', address: 'Adresse A', ifu: 'IFU-PRIVATE', logo: '' },
        client: { name: 'Client A', phone: '+229 98 76 54 32' },
        items: [{ id: 'line-1', description: 'Service', quantity: 1, unitPrice: 1000 }],
        discountPercent: 0,
        taxPercent: 0,
        deliveryFee: 0,
        advancePaid: 0,
        notes: 'Commentaire interne confidentiel',
        paymentTerms: 'Paiement sous 30 jours',
        status: 'En attente',
        isPublic: true,
        updatedAt: '2026-10-13T10:00:00.000Z',
      },
    });
    mocks.getSuccessfulCustomerReceipts.mockResolvedValue([]);
  });

  it('does not expose either phone number or internal notes through the public endpoint', async () => {
    const response = await GET(new Request(`https://devisflash.example/api/public/${documentId}`), { params: Promise.resolve({ id: documentId }) });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(body.document.business.phone).toBe('');
    expect(body.document.client.phone).toBe('');
    expect(body.document.notes).toBe('');
    expect(JSON.stringify(body)).not.toContain('+229 01 23 45 67');
    expect(JSON.stringify(body)).not.toContain('+229 98 76 54 32');
    expect(JSON.stringify(body)).not.toContain('Commentaire interne confidentiel');
    expect(body.document.paymentTerms).toBe('Paiement sous 30 jours');
  });

  it.each(['suspended owner', 'missing document'])('returns the same unavailable response for a %s', async () => {
    mocks.getPublicDocument.mockResolvedValue(null);
    const response = await GET(new Request(`https://devisflash.example/api/public/${documentId}`), { params: Promise.resolve({ id: documentId }) });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Document indisponible' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('hides suspended and missing documents from Open Graph metadata and image', async () => {
    mocks.getPublicDocument.mockResolvedValue(null);
    const metadata = await generateMetadata({ params: Promise.resolve({ id: documentId }) });
    expect(metadata.title).toBe('Document indisponible');
    expect(metadata.description).toBe('');
    expect(metadata.openGraph).toMatchObject({ title: 'Document indisponible', description: '' });

    const image = await PublicDocumentImage({ params: Promise.resolve({ id: documentId }) });
    expect(image).toBeInstanceOf(Response);
    expect(image.status).toBe(404);
    expect(await image.text()).toBe('Document indisponible');
    expect(image.headers.get('cache-control')).toBe('no-store');
  });
});
