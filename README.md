# ORCA Rehab Employee Portal

The internal hub for ORCA Rehab employees — a launch point for ORCA's apps
(NOVA, Gmail, Google Drive/Chat/Meet, QuickBooks, RingCentral, PCC,
Claimocity), company resources, and announcements. Destined for
`portal.orcarehab.com`.

Authenticated with Google Workspace (ORCA accounts only) via Auth.js.
Backend integrations for the individual apps (Drive, QuickBooks, etc.)
aren't built yet — they're external shortcuts today.

## Stack

- [Next.js](https://nextjs.org) 16 (App Router) + TypeScript
- [Tailwind CSS v4](https://tailwindcss.com)
- [Auth.js v5](https://authjs.dev) (`next-auth@beta`) — Google OAuth/OIDC
- [lucide-react](https://lucide.dev) + [simple-icons](https://simpleicons.org) for iconography

## Getting started

```bash
npm install
cp .env.example .env.local   # then fill in real values — see below
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). You'll be redirected to
`/sign-in` until Google OAuth is configured — see **Authentication** below.

```bash
npm run build   # production build
npm run start   # serve the production build
npm run lint    # eslint
npm test        # unit tests (vitest)
```

## Structure

```
src/
  app/
    layout.tsx              root layout: fonts, metadata
    globals.css              design tokens (ORCA brand colors, fonts)
    sign-in/, access-denied/  public pages (outside the auth wall)
    api/auth/[...nextauth]/   Auth.js route handler
    (portal)/                route group sharing the sidebar/header shell —
                              everything here requires authentication
      layout.tsx              server-side auth check + wraps pages in <PortalShell>
      page.tsx                 dashboard ("/")
      apps/                     full app directory
      resources/ ...            resources hub + placeholder sub-pages
      directory/, it-support/, nova/, settings/, profile/, announcements/
      my-schedule/              a provider's own week (?week=YYYY-MM-DD), read-only
      my-facilities/            a provider's assigned facilities + their own hospital
                                 logins at each (PointClickCare or another system:
                                 add, update, delete, show the password)
  components/
    layout/                  Sidebar, Header, PortalShell (mobile drawer)
    dashboard/               AppCard, ResourceCard, AnnouncementsPanel
    provider/                WeekSchedule, HospitalLogins, ProviderPanels (the
                              dashboard's "This week" and "My facilities")
    ui/                      OrcaMark, BrandAccent, PlaceholderPage
  config/
    apps.ts                  ORCA app cards — name, description, href, icon,
                              optional allowedRoles
    resources.ts             resource cards
    nav.ts                   sidebar nav items
    site.ts                  site-wide constants
  lib/
    auth.ts                  getCurrentUser() — server-side session accessor
    authorization.ts         Workspace domain verification (+ dev-only env roles)
    userRepository.ts        employee record + roles, from the ORCA API
    orcaApi.ts               shared ORCA API client (API key + user token)
    careersApi.ts / peopleApi.ts  HR and admin routes of the ORCA API
    provider/                 a provider's own schedule, facilities and hospital logins
                              (/v1/schedule/me, /v1/my), week helpers, labels
    permissions.ts           canAccessApp / isAdmin / canAccessNOVA, etc.
    announcements.ts         getAnnouncements() — stub, returns []. Swap for
                              a real fetch once there's a data source.
  types/
    portal.ts                 PortalApp, PortalResource, NavItem, …
    user.ts                   OrcaUser, PortalRole — the employee record shape
    next-auth.d.ts             Session/JWT type augmentation
  auth.ts                    Auth.js config (providers, callbacks, session)
  proxy.ts                   route protection (Next 16's renamed middleware)
public/brand/                cropped/exported ORCA logo marks + animated mark
assets/                      original source assets (untouched)
```

Adding a new app or resource card means adding one entry to
`src/config/apps.ts` or `src/config/resources.ts` — no new markup.

## Authentication

Google Workspace SSO via [Auth.js v5](https://authjs.dev), restricted to the
`ALLOWED_GOOGLE_DOMAIN` Workspace domain. Flow:

```
Employee → /sign-in → Continue with Google → Google authenticates
  → src/auth.ts signIn callback verifies the account's Workspace domain
    server-side (Google's verified `hd` claim — never a client-supplied
    value) → session issued only if authorized → dashboard
```

An authenticated Google account that isn't part of the Workspace domain
never gets a session — it's redirected to `/access-denied` instead.

**People and roles live in the ORCA API** (the ORCA Backend API, shared by
every ORCA app; see **Shared backend** below). After the domain check, the signIn callback
sends Google's ID token to the API, which verifies it again and returns the
person's roles and an API **user token**. That token stays in the encrypted
session cookie only — it's never copied into the session the browser can
read — and goes with this portal's `CAREERS_API_KEY` on every API call. The
API enforces roles itself on every request.

Sessions re-fetch roles every 10 minutes (`ROLE_REFRESH_INTERVAL_MS` in
`src/auth.ts`), so navigation reflects role changes quickly; someone
deactivated is signed out at the next refresh. Sign-in fails closed with a
specific message on `/access-denied` if the API refuses or can't be reached.

**Managing roles**: admins do this in **ORCA Admin**, as an employee's Access
on their profile (or under Employees → Accounts without a record). The
portal's old `/admin/people` page now redirects there. The first admins are
seeded by the API's `BOOTSTRAP_ADMIN_EMAILS`.

Without `CAREERS_API_URL`/`CAREERS_API_KEY` (local development), roles fall
back to `ADMIN_EMAILS` / `HR_EMAILS` / `PROVIDER_EMAILS` and HR/admin pages
show "not configured".

**Roles**: every active account is an employee; `ADMIN`, `HR`, `HIM`, `IT`,
`PROVIDER`, `SCRIBE` grant more (`src/types/user.ts`, mirroring the API's
`roles` table). A person can hold several. Gate access with the helpers in
`src/lib/permissions.ts` (`canAccessApp`, `isAdmin`,
`canAccessNOVA`/`canAccessQuickBooks`/`canAccessPCC`) rather than scattering
`user.email === "..."` checks around the app. `PortalApp.allowedRoles` lets
a dashboard app card be restricted to specific roles; unset means visible
to every active employee (today's default for all apps).
`PortalResource.allowedRoles` does the same for Resources cards — e.g.
**Provider Onboarding**, shown only to `PROVIDER`s once `ONBOARDING_APP_URL`
is set (the onboarding app checks the role again when they sign in).

**Route protection**: `src/proxy.ts` (Next.js 16 renamed `middleware.ts` →
`proxy.ts`) redirects unauthenticated requests to `/sign-in` before any
protected page renders. `(portal)/layout.tsx` does a second, independent
server-side check — defense in depth, not just the proxy layer.

See `.env.example` for required environment variables and the setup
instructions given alongside this codebase for exact Google Cloud/Workspace
configuration steps.

## Shared backend: ORCA Backend API

ORCA's apps share one backend, the **ORCA Backend API** (`ORCA_Backend_API` on the Desktop; repo `ORCArehab/ORCA_Careers_API`; Cloud Run service `orca-careers-api`). Its README is the full reference. This is the part every app needs to know.

- **What it is.** A Node/TypeScript API on **Google Cloud Run**, with data in **Cloud SQL (PostgreSQL)** and résumés in a private **Cloud Storage** bucket. It's the single source of truth for job applications, people and roles, staff and facility records, facility contacts and hospital logins, the provider schedule (and its QuickBooks Time sync), employee documents, the operations dashboard, anonymous HR messages and ORCA AI. Apps don't keep their own copies of this data and never connect to its database.
- **Server to server only.** No browser ever calls it. Each app calls it from its own server with **its own API key** (`Authorization: Bearer <key>`). Keys are never `NEXT_PUBLIC_`/`VITE_` variables, and no two apps may share one (the API refuses to start if they do).
- **Signing in.** Each app signs staff in with Google itself, then sends the Google ID token to `POST /v1/identity/sessions`. The API checks it (signature, an OAuth client listed in its `GOOGLE_CLIENT_IDS`, verified email on the `orcarehab.com` Workspace), creates the person on their first sign-in, and returns their roles plus a **user token**. The app keeps that token server-side and sends it as `x-orca-user-token`, with its key, on every later call. A token only works with the key of the app it was issued to. Tokens last 8 hours and are renewed with `POST /v1/identity/sessions/refresh`, up to 24 hours after the Google sign-in. A 401 means "signed out".
- **Roles.** `ADMIN`, `HR`, `HIM`, `IT`, `PROVIDER`, `SCRIBE`. Someone with no roles is still an employee. Roles and active status are read from the database **on every request**, so granting, revoking or deactivating takes effect in every app at once. Roles are managed in **ORCA Admin** (an employee's Access on their profile; the portal's old `/admin/people` redirects there). The first admins come from the API's `BOOTSTRAP_ADMIN_EMAILS`. The API enforces permissions itself (`src/permissions.ts`); an app's own role checks only decide what to show.
- **Who may call what:**

  | App | API key (in the API) | Can do |
  | --- | --- | --- |
  | Public website (`ORCA_Rehab_Website`) | `WEBSITE_API_KEY` | Read a job's application form; submit an application. No sign-in. |
  | Employee portal (`ORCA_Portal`) | `PORTAL_API_KEY` + user token | Sign-in; HR applicants and anonymous HR messages (HR/ADMIN); organization data (`/v1/org`, under each role's permissions; the portal reads staff and facilities); a provider's own schedule, facilities and hospital logins (`/v1/schedule/me`, `/v1/my`) |
  | Onboarding (`ORCA_Rehab_Onboarding`) | `ONBOARDING_API_KEY` + user token | Sign-in and roles only |
  | NOVA (`NOVA`) | `NOVA_API_KEY` + user token | Sign-in and roles; read staff, facilities, assignments and supervision (`/v1/org`, GET only) |
  | ORCA Admin (`ORCA_Admin_Board`) | `ADMIN_API_KEY` + user token | Sign-in; people and roles; edit staff and facilities; schedule, QuickBooks Time, schedule imports; employee documents; credentialing and hospital logins; operations dashboard; ORCA AI |

- **Running it locally.** No Google Cloud access needed: `cd ORCA_Backend_API && cp .env.example .env.local && npm install && npm run dev` serves `http://localhost:8080` with an embedded Postgres. Point this app at it and give it the same key value the API's `.env.local` has for this app.
- **Adding a feature.** New data or actions go into the API as a route with a permission check and an audit record, then this app calls it from its server. Deploy the API first (migrations run as a separate Cloud Run job, before the code that needs them), then the app.

### In this app

- **Key:** `CAREERS_API_URL` and `CAREERS_API_KEY` (= `PORTAL_API_KEY` in the API). This app's `GOOGLE_CLIENT_ID` must be listed in the API's `GOOGLE_CLIENT_IDS` (a bare ID). ORCA Admin signs in through this same OAuth client.
- **Client:** `src/lib/orcaApi.ts` sends the key and the signed-in person's user token (kept in the encrypted session cookie, never in the session the browser reads). Sign-in, refresh and roles: `src/lib/userRepository.ts`.
- **Calls:** `/v1/identity` (sign-in, refresh); `/v1/hr` (HR → Applicants, `src/lib/careersApi.ts`); `/v1/hr-messages` (HR → Messages) and `POST /v1/my/hr-messages` (Forms → anonymous message to HR, `src/lib/hrMessages.ts`); `/v1/org/staff` and `/v1/org/facilities` (Directory, Facilities); `/v1/schedule/me` and `/v1/my/facilities`, `/v1/my/facility-access` (provider pages, `src/lib/provider/`).
- **The portal never sends a staff id** for "my" data: the API finds the provider's staff record through their sign-in account, which admins link in ORCA Admin.
- **Without the API** (local development), roles come from `ADMIN_EMAILS` / `HR_EMAILS` / `PROVIDER_EMAILS` and the pages that need the API say "not configured".

## Operations dashboard (admins)

The operations dashboard (provider documentation, scribe production) is its own app, **ORCA Admin**
(`ORCA_Admin_Board`, https://orca-admin-dun.vercel.app; admin.orcarehab.com once its DNS record exists). The portal only links to it: an "Operations" tile in
`src/config/apps.ts`, shown to people with the `ADMIN` role. ORCA Admin signs people in itself and checks
the role again, as does the ORCA API.

## Branding

`assets/ORCA_ICON.png` is the original combined logo (icon + wordmark).
`assets/ORCAvid.mp4` is an animated version of the icon mark, used via the
`OrcaMark` component (sidebar logo swapped back to the static crop per
request; the animated mark still appears on the dashboard header).
`public/brand/` holds crops/exports generated from these for the UI. Brand
colors in `globals.css` (`--orca-navy-*`, `--orca-gold-*`, `--orca-sky-*`)
were sampled directly from the logo.

## Not implemented yet (by design)

- **A database of its own.** By design: employee, role, schedule and
  facility data live in the ORCA Backend API (see **Shared backend**), and
  `UserRepository` is the seam to it.
- **Audit/security logging.** `src/auth.ts` has clearly marked
  `TODO(audit-log)` spots (sign-in, sign-out, access-denied) that currently
  just `console.log`/`console.warn` — swap for a real log store later.
  Never log tokens, secrets, or PHI.
- **Real data / integrations.** Announcements, the employee directory, IT
  ticketing, and the NOVA/Drive/QuickBooks/RingCentral/PCC/Claimocity
  integrations are placeholders or external shortcuts — no backend API
  calls to any of them yet.

No fake employee, patient, or company data is used anywhere — placeholders
say so explicitly instead of inventing content.

## For providers

People with the **Provider** role see **My Schedule** and **My Facilities** in the sidebar, and
"This week" plus "My facilities" at the top of the dashboard. Everything comes from the ORCA API
through their linked staff record; the portal never sends a staff id. A sign-in that isn't linked
to a staff record yet sees a note saying so. Links are made in ORCA Admin.

- **Schedule** is read-only here, and shows the **published** schedule: a week appears once
  ORCA's operations team sends it from ORCA Admin's schedule board, and stays as sent until they
  send again. A week not sent yet says "hasn't been published yet", not "nothing scheduled".
- **Facilities** are the ones ORCA has assigned the provider to (in ORCA Admin).
- **Hospital logins:** for PointClickCare or any other hospital system (named, for example
  "Workspace / Fluency Flex"). Providers add, update or delete their own username, password,
  sign-in code method and notes, only at facilities they're assigned to. Deleting removes the
  saved password too. Passwords are encrypted by the ORCA API and
  never sent back except when the provider clicks Show. That reveal is recorded and hides
  after 30 seconds. Every change is stamped with who, when and "portal", and ORCA Admin shows
  those stamps on the facility page.

## HR documents (pilot)

**HR Documents** (`/hr-documents`) lets an employee upload a license (PDF) and view it later, once HR
approves. It appears in the sidebar for every active employee only when `NEXT_PUBLIC_HR_DOCS_ENABLED=true`
The documents live on a private service, `orca-hr-docs`, on ORCA's office server, reachable **only over
the ORCA WireGuard VPN**. That service is not the ORCA Backend API. Its address is
`NEXT_PUBLIC_HR_DOCS_URL`: `https://hrdocs.orcarehab.com:8443` in production, where it must be set (a
production build never falls back to the pilot host; unset shows a configuration error). In local
development only, unset falls back to the pilot service, `https://hr-pilot.orca.internal:8443`.

- **The browser talks to the service directly** (`src/lib/hrDocs/client.ts`, `fetch` with the service's
  own cookie). Uploads, the list, access requests and views never pass through this app's server, Vercel
  or the ORCA API. A view opens `…/v1/grants/{id}/view` in a new tab.
- **States the page shows:** not on the VPN (or the certificate isn't trusted), origin refused (setup),
  signed out of the service, awaiting HR approval, approved with a countdown to expiry, and expired or
  denied with **Request again**. The logic is in `src/lib/hrDocs/model.ts`, with tests.
- **Sign-in handoff:** the service sends the browser to `GET /hr-documents/handoff?state=…`. This server
  asks the ORCA API (`POST /v1/identity/handoffs`, audience `hrdocs`) for a single-use, 60-second code and
  303s to the service's `/v1/auth/callback`. The user token and API key stay on the server.
- **Pilot sign-in (local only):** with `HRDOCS_PILOT_SIGNIN=true`, a loopback `CAREERS_API_URL` (the
  pilot ORCA Backend API on this Mac) and a non-production `next dev`, the sign-in page also offers a
  "HR docs pilot" form for synthetic `@hrpilot.test` people (no Google). The API's DEV-ONLY
  `POST /dev/identity/sessions` returns a normal user token, so roles, refresh and the handoff run
  unchanged. Every condition is checked in `src/lib/pilotSignInGate.ts` (tests alongside), and
  `next.config.ts` fails a production build or start with the flag set.
- **Cookies:** in production the portal (`portal.orcarehab.com`) and the service
  (`hrdocs.orcarehab.com`) are same-site, so the service's `SameSite=Lax` session cookie rides on
  `fetch(..., { credentials: "include" })` in every browser; nothing here relies on third-party
  cookies. (Calls are still cross-origin, so the service must allow the portal's origin in CORS.)
  Local development from `localhost` against the pilot service is cross-site, so it only works while
  that service sends `SameSite=None`.

## Directory and Facilities

Both pages read the ORCA API on every visit, never cached: `/v1/org/staff` and
`/v1/org/facilities`. Those are the same records ORCA Admin edits, so a new hire, a change of
title, or a new facility shows up here on the next page load. Nothing in this repo needs updating.

- **Directory:** groups are Co-Founders (anyone whose job title in ORCA Admin includes "Co-Founder", for example "Co-Founder · CEO / MD"), Providers, Administrative & Operations, Scribes and Other Staff. Each
  person shows their work email and RingCentral line. People hidden from the directory, or no
  longer with ORCA, are left out.
- **Facilities:** every facility that isn't inactive or archived, sorted by region (or county),
  with address, phone and type. The map above the list is still ORCA's Google My Maps map.
- If the API can't be reached, the page says so instead of showing an outdated list. Shaping is in
  `src/lib/orgShape.ts`, with tests; fetching is in `src/lib/orgDirectory.ts`.
