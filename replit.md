# RotaPilot

Aplicativo responsivo para entregadores organizarem encomendas, planejar paradas, acompanhar entregas e registrar os valores do turno.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm --filter @workspace/rotapilot run dev` — run the RotaPilot web app
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `PORT=5000 BASE_PATH=/ pnpm --filter @workspace/rotapilot run build` — build the web artifact outside its workflow
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Runtime uses the workspace PostgreSQL configuration and Clerk-managed auth setup. Do not put secret values in this file.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/rotapilot/` — responsive web app, sign-in, operational screens, and user README
- `artifacts/api-server/src/routes/` — authenticated profile, package, route, finance, report, and demo endpoints
- `lib/api-spec/openapi.yaml` — source of truth for API types and validation generation
- `lib/db/src/schema/delivery.ts` — delivery and finance PostgreSQL schema
- `.local/skills/clerk-auth/` — Replit Clerk setup guidance

## Architecture decisions

- Delivery and finance rows are isolated by Clerk user ID; no cross-user list endpoints.
- Money is persisted as integer cents.
- Route optimization uses Haversine distance plus nearest-neighbor and 2-opt; it never claims road distance or live traffic.
- OpenStreetMap tiles provide the interactive coordinate map; navigation opens Google Maps externally.
- The application is a web MVP for the AV2 demonstration. Native camera/OCR and XLSX import are outside this version.

## Product

- Manual and CSV package entry, coordinate picking, and route planning.
- Route execution with delivered/failed stop records, optional actual kilometers, and profile-based automatic income.
- Finance entries, period summaries, CSV export, and clearly labeled fictional demo data.

## User preferences


## Gotchas

- Keep addresses and coordinates user-supplied; there is no geocoder or road-routing provider.
- Give generated dates as plain `YYYY-MM-DD` strings in the API contract; the web app formats those as local calendar dates.
- The web artifact's Vite config requires both `PORT` and `BASE_PATH`, including during a standalone build.
- Before production map use, select a suitable tile provider and review OpenStreetMap's usage policy.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
- See `artifacts/rotapilot/README.md` for setup, demo steps, CSV headers, and MVP limitations
