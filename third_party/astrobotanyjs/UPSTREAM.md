# Upstream Attribution: AstrobotanyJS

This directory vendors `src/`, `LICENSE`, and `THIRD_PARTY.md` from
**AstrobotanyJS** for the live Caelus `v0.27` integration showcase at `/worlds`.

- **Project**: [AstrobotanyJS](https://github.com/AdamJSturrock/AstrobotanyJS)
- **Live Studio**: [adamjsturrock.github.io/AstrobotanyJS](https://adamjsturrock.github.io/AstrobotanyJS/)
- **Author**: Adam Sturrock (`@AdamJSturrock`)
- **License**: MIT (see [`LICENSE`](./LICENSE))
- **Upstream commit**: `2f7af18d8e933736c6fd6f47732aaa10f54c7687` (`2026-12-18T22:20:11Z`)
- **Derived upstream data/code**: Earth tree kin families derive from [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) by SamG-Coder (MIT, see [`THIRD_PARTY.md`](./THIRD_PARTY.md)).

## Scope and boundaries

Only `src/` is vendored here (no `studio/`, `trailer/`, or `docs/media/`).
`scripts/build-astrobotany-demo.mjs` compiles `apps/web/widget/astrobotany-runtime.ts`
into a standalone browser ESM bundle at `apps/web/public/demos/astrobotany-runtime.mjs`
that is lazy-loaded only when visiting `/worlds`.
