# Workload Planner – notes for agents

- One TypeScript source builds two products: the browser page (`npm run build:browser` →
  `dist/browser/Workload Planner.html`) and the Power Apps PCF control (`npm run build:pcf`;
  solution: `cd pcf/WorkloadPlannerSolution && dotnet build -c Release`). See README.md for the layout.
- `src/core` must stay free of page code (no document/window/localStorage). `src/ui` is shared by both
  products; anything product-specific goes in `src/hosts/browser` or `src/hosts/pcf` via `PlannerHost`.
- Verify: `npm run check` (typecheck, lint, format, unit tests), then `npm run build && npm run parity`
  (headless Chrome, compares both products with the legacy goldens). For report-reading changes also
  run `npm run parity:private` (real reports, prints pass/fail only).
- Behaviour is pinned to the legacy tool by `tests/golden/`. An intentional behaviour change must update
  `tests/support/accepted.ts` or the goldens and be listed in README.md "Differences". Template-literal
  whitespace in `src/core/details.ts` is part of the output; keep it.
- `scripts/check-no-network.mjs` runs before every PCF build and follows the control's imports from
  `index.ts`. Don't weaken it to get a build through – the control must only send data out via
  `saveRequest`. Browser-only code must never be imported from `src/core`, `src/ui` or `src/hosts/pcf`.
  Reports are hard-deleted by the WPExpireReports / WPDeleteReports flows (docs/SETUP.md step 4) –
  never reintroduce `RemoveIf` on WorkloadReports.
- Releases: bump the control version in `ControlManifest.Input.xml` and the solution version in
  `src/Other/Solution.xml`. The PCF built-in lists are generated from `data/*.js`.
- New dependencies: exact versions published at least 7 days ago.
- Never commit report files (`Ward Reports/`, `tests/private/`) – they contain patient data. Only the
  synthetic fixtures in `tests/fixtures/mock/` may be committed. The GitHub repository is public.
