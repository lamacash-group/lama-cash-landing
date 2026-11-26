# 1. Project Overview
- Name: Lama Cash (Crypto Exchange Platform & CRM).
- Description: A modern, high-performance crypto exchange landing page with SEO optimization and an integrated internal Admin Panel (CRM) for managers and founders.

# 2. Tech Stack & Core Versions
- Framework: Next.js ^16.3.5 (App Router, Turbopack).
- UI Library: React ^19.3.0.
- Language: TypeScript.
- Database: Neon PostgreSQL (Serverless) via Prisma ^6.19.3.
- Auth: NextAuth (Auth.js v5) with Credentials Provider, bcryptjs hashing, session versioning, and optional Google OAuth.
- Styling: Tailwind CSS.
- UI Components: shadcn/ui, Radix UI.
- Animations & Scroll: Framer Motion, Lenis (via react-bits/ScrollStack).
- Modals/Drawers: Vaul (for mobile bottom sheets).
- i18n: `next-intl` (URL-based routing).
- CMS: Sanity.io (Headless CMS for the blog).
- Icons: `lucide-react`.

# 3. Routing & Architecture
- Directory: Root (no `src/` directory used).
- Public App: Located under `app/[locale]/` (`/`, `/rates`, `/exchange/[slug]`, `/city/[slug]`, `/blog`, `/contacts`, etc.).
- Admin Panel (CRM): Located under `app/(dashboard)/admin/` (uses Route Groups to bypass public layout and i18n).
- i18n Strategy: Default locale is 'uk' (no URL prefix, e.g., `/`). Other locales ('ru', 'en') use prefixes (e.g., `/ru/about`). Managed via `next-intl/middleware` with `localePrefix: 'as-needed'`.
- Internal Admin Mutations: Strictly implemented via Server Actions (`actions/admin/**`). No duplicate `app/api/admin/**` endpoints.
- Public Request API: `app/api/exchange-requests/route.ts` (`POST /api/exchange-requests`).

# 4. Styling Guidelines
- Global Theme: Dark theme by default for public landing and admin panel.
- Brand Colors: 
  - Primary Background: `bg-[linear-gradient(10.25deg,#3C157F_-9.46%,#7134C2_40.87%,#171717_93.06%)]`.
  - Accent/Neon: Neon green/cyan (`#5ce1e6` or `#5EF6BA`).
  - Cards/Drawers: Glassmorphism `bg-white/50 backdrop-blur-md` or dark solid `#171717`.
  - Admin Palette: Dark palette `#171717`, `#7134C2`, `#41B4F2`, `#5EF6BA`, font `Rubik`.
- Mobile First: Use `max-w-[480px] mx-auto` for strict mobile views, or standard `md:` breakpoints for responsive desktop designs.

# 5. Data Fetching & CMS
- Blog Data: Fetched from Sanity.io using GROQ queries.
- Rendering: Emphasize Server Components by default. Use `"use client"` ONLY when hooks (useState, useEffect, useScroll) or interactivity (onClick, Vaul, Framer Motion) are required.
- Admin Pages: Must declare `export const dynamic = "force-dynamic"` to guarantee fresh data without stale prerender cache.

# 6. Admin Panel (CRM) Architecture
- Detailed Reference Document: `docs/ADMIN_CRM_FILES.md` (complete file-by-file map for AI agents).
- Architecture Spec: `docs/ADMIN_CRM_ARCHITECTURE.md`.
- Key Admin Sections:
  - `/admin/login` (`app/(dashboard)/admin/login/page.tsx`): Safe login page, verified session redirect, no redirect loop.
  - `/admin` (`app/(dashboard)/admin/(protected)/page.tsx`): Incoming exchange requests list, filters, risk indicators, attention reasons.
  - `/admin/requests/[id]` (`app/(dashboard)/admin/(protected)/requests/[id]/page.tsx`): Request detail card, contacts, wallet/asset/network notes, AML checks & history, claim, reject with reason, complete, founder override.
  - `/admin/calculator` (`app/(dashboard)/admin/(protected)/calculator/page.tsx`): Commission rules management (currencies, countries, cities, GIVE/GET sides, pair-specific rules, interactive calculation simulator). Available to both `MANAGER` and `FOUNDER`.
  - `/admin/settings` (`app/(dashboard)/admin/(protected)/settings/page.tsx`): Global risk threshold configuration (`risk_threshold_percent`). Restricted to `FOUNDER`.
  - `/admin/team` (`app/(dashboard)/admin/(protected)/team/page.tsx`): Staff accounts management, manager creation, instant session revocation via `sessionVersion` increment, self-deactivation protection. Restricted to `FOUNDER`.
- Core Authorization Rules:
  - For Server Components / Pages: use `requirePageStaff()` and `requirePageFounder()` from `lib/auth/require-staff.ts` (redirects cleanly to `/admin/login?reason=session_expired` without throwing raw errors).
  - For Server Actions: use `requireStaff()` and `requireFounder()` (throws `UNAUTHORIZED`/`FORBIDDEN`, UI catches and redirects via `window.location.assign("/admin/login?reason=session_expired")`).
- Single Source of Truth for Calculations:
  - `lib/rates/fee-calculator.ts`: Shared calculation and fee resolution engine (`resolveCommissionRule`, `calculateExchangeWithFee`) used both in the public `Calculator.tsx` and on the server during request creation (`rateSnapshot`).
  - Fee Priority Hierarchy: `CITY_PAIR` -> `CITY_CURRENCY` -> `COUNTRY_PAIR` -> `COUNTRY_CURRENCY` -> `CURRENCY` -> `DEFAULT` (0%).

# 7. AI Assistant Rules (CRITICAL)
- Do NOT use Pages Router syntax. Always use App Router (`next/navigation`, not `next/router`).
- Do NOT hallucinate CSS. Stick strictly to Tailwind utility classes.
- When creating UI, prioritize `shadcn/ui` components before building custom ones.
- Preserve existing SEO metadata (`generateMetadata`, `alternates`, `hreflang`) when editing pages.
- Keep Client Components as lean as possible. Move data fetching to Server Components and pass data as props.
- Never write database mutations inside route handlers for the admin panel; always use Server Actions under `actions/admin/`.
- In Server Actions, never swallow or throw raw errors without checking `isRedirectError(error)` (to preserve Next.js redirects).
- Refer to `docs/ADMIN_CRM_FILES.md` whenever adding or modifying admin features.
