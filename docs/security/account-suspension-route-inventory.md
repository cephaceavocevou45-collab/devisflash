# Account suspension route inventory

The shared `requireSession()` gate calls `requireActiveUser()` and fails closed if
the user is suspended, missing, or the account status cannot be read. The legacy
name `getAuthSession()` is an alias to that gate. `requireAdmin()` obtains its
session through the same gate.

| Authenticated surface | Operations | Suspension gate |
| --- | --- | --- |
| `/dashboard` | Page | `getAuthSession()` |
| `/settings/paiements` | Page | `getAuthSession()` |
| `/admin` | Page | `requireAdmin()` → `getAuthSession()` |
| `/api/account` | GET | `getAuthSession()` |
| `/api/documents` | GET, POST, DELETE | `getAuthSession()` |
| `/api/documents/[id]` | GET | `getAuthSession()` |
| `/api/documents/[id]/entitlement` | GET | `getAuthSession()` |
| `/api/storage/logo` | POST | `getAuthSession()` before body parsing or R2 access |
| `/api/logos/[id]` | GET own logo; public fallback | `getAuthSession()` for owned reads; public fallback uses suspension-filtered `getPublicDocument()` |
| `/api/payments/unlock` | POST, PUT | `getAuthSession()` |
| `/api/legal/acceptance` | GET, POST | `getAuthSession()` |
| `/api/merchant-account` | GET, PUT | `getAuthSession()` |
| `/api/admin/overview` | GET | `requireAdmin()` → `getAuthSession()` |
| `/api/admin/payments` | GET | `requireAdmin()` → `getAuthSession()` |
| `/api/admin/payments/export` | POST | `requireAdmin()` → `getAuthSession()` |
| `/api/admin/payments/manual-unlock` | POST | `requireAdmin()` → `getAuthSession()` |
| `/api/admin/users` | GET | `requireAdmin()` → `getAuthSession()` |
| `/api/admin/users/[id]/suspension` | POST | `requireAdmin()` → `getAuthSession()` |
| `/api/admin/webhooks` | GET | `requireAdmin()` → `getAuthSession()` |

`/api/auth/[...all]` is intentionally handled by Better Auth: sign-in rejects a
suspended account, and sign-out remains usable as the explicit suspension
exemption. Public document reads and Open Graph image requests are not session
routes; their shared DAL query excludes documents whose owner is suspended.
Payment webhooks and public customer actions use server-side payment checks and
are not authenticated as the document owner.
