# AutoCare Connect

**Trusted Car Service. Transparent Pricing. Easy Booking.**

AutoCare Connect is a digital automobile service discovery, price comparison, and end-to-end booking marketplace initially launching in **Sambalpur, Odisha** (with expansion support for Bhubaneswar, Cuttack, and Rourkela).

## Architecture Overview

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React
- **Authentication & Database**: Firebase Authentication (Google Sign-In + Email/Password + Email Verification) & Cloud Firestore
- **Backend API**: Express (`server.ts`) with Firebase Admin ID token verification (`verifyIdToken`), server-side financial/invoice math validation (`/api/finance/validate-invoice`), and CSV ledger export (`/api/reports/financial-csv`)
- **Security**: Zero-trust `firestore.rules` with strict payload schemas (`firebase-blueprint.json`), split PII collections (`customer_profiles`, `garages/{id}/private`), immutable audit trails (`booking_status_history`, `estimate_approvals`, `audit_logs`), and atomic slot locking (`booking_locks`)

## User Roles

1. **Customer (`customer`)**: Default public registration role. Manage vehicles, compare itemized workshop estimates, book slots, approve/decline revised inspection estimates, confirm collection, download invoices, view permanent vehicle service history, submit verified reviews, and open support tickets.
2. **Garage Partner (`garage_partner`)**: Register workshop with private GST/compliance records, publish service rate cards, accept/reject bookings, check in vehicles, assign mechanics, submit revised estimates, issue server-validated final invoices, reply to reviews, and view commission/settlement ledgers.
3. **Mechanic / Service Staff (`mechanic_staff`)**: Claim email-verified workshop invite and manage assigned vehicle inspections and progress updates.
4. **Super Admin (`super_admin`)**: Approve/suspend workshops, manage users/roles, manage the 12 service categories, configure commission rates and venture assumptions (`₹3,000` avg transaction, `10%` commission, `₹76` variable cost, `₹30,000` monthly fixed cost), settle partner payouts, moderate reviews, handle support tickets with internal admin-only notes, export financial reports, and audit all actions.

## Firestore Collections (23 Collections)

`users`, `admins`, `customer_profiles`, `vehicles`, `garages`, `garages/{garageId}/private`, `garage_staff`, `garage_staff_invites`, `services`, `service_prices`, `bookings`, `booking_locks`, `booking_status_history`, `estimates`, `estimate_approvals`, `invoices`, `vehicle_service_history`, `reviews`, `notifications`, `support_tickets`, `support_messages`, `settlements`, `platform_settings`, `audit_logs`.

## Local Development

```bash
npm install
npm run dev
```

Runs Express + Vite dev server on `http://localhost:3000`.

## Security Verification & Linting

```bash
npm run lint
npx eslint firestore.rules
npx tsx firestore.rules.test.ts
npm run build
```

## Vercel Production Deployment

1. Push the repository (`autocare-connect`) to GitHub (`main` branch).
2. Connect the repository in Vercel with:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Configure Environment Variables in Vercel (see `.env.example`):
   - Client variables: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_FIRESTORE_DATABASE_ID`
   - Server-only variable: `FIREBASE_PROJECT_ID` (never prefix private keys with `VITE_`).
4. Note on Email/Password Auth: Google Sign-In is enabled by default via AI Studio Firebase provisioning; ensure **Email/Password** sign-in provider is enabled in Firebase Console -> Authentication -> Sign-in method if using email/password accounts in production.
