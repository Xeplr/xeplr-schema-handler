# @xeplr/schema-handler — map

Isomorphic field-schema validation (`applySchema`), schema inference, dotted-path mapping and
`{path|date:FORMAT}` templating. Used by actions, actions-params, workflow-engine/api, jobs,
factory and the ui-schema-handler/ui-factory UIs. It is NOT a JSON-Schema implementation and
does no form layout (`group`, `showWhen` are ignored here on purpose).

## Where things are
- `index.js` — barrel; the export list is the public API
- `lib/types.js` — `TYPES`, `CHECKERS` (per-type predicates), `check()` (unknown type → passes)
- `lib/validate.js` → `applySchema(schema, values, label)`; helpers `optionValues()`, `checkConstraints()` (string/number/date/array `validation`), `applyNestedObject()` (recursive `validation.fields`)
- `lib/errors.js` — `ValidationError` with `details: [{ field, message }]`
- `lib/inference.js` — `inferType()`, `schemaFromObject()`, `mergeSchemas()` (learn mode: keeps existing keys), `schemasEqual()` (JSON compare)
- `lib/mapping.js` — `getPath()`, `resolveMapping()` (`{ target: 'a.b.c' }`)
- `lib/templating.js` — `interpolate()`/`interpolateAll()` (always text), `resolve()`/`resolveAll()` (a lone `{binding}` keeps its type), `formatDate()`, `PIPES`; private `lookup()`, `partsOf()`, `zoneFormat()`

## Flow
- Validate: caller → `applySchema()` → per field: default / required (`isBlank`: empty text, only spaces, `[]` count as missing) / `check()` / `options` / nested `applyNestedObject()` / `checkConstraints()` → returns new object or throws one `ValidationError` with all problems.
- Template: `resolve('{steps.x.rows}', ctx)` → `lookup()` → `getPath()` → pipes from `PIPES` (`date` → `formatDate()` → `partsOf()`).

## To change X, edit Y
- New field type → `lib/types.js` (`TYPES` + `CHECKERS`); constraints for it → `lib/validate.js → checkConstraints()`
- New `validation` constraint → `checkConstraints()` (only runs after the base type passed)
- Error wording / shape → `lib/validate.js` (messages) and `lib/errors.js`
- New template pipe → add a function to `PIPES` in `lib/templating.js` (signature `(value, arg, path)`)
- Date tokens or zone handling → `formatDate()` / `partsOf()` / `TOKENS`
- What counts as a path inside `{}` → `PATH` regex in `lib/templating.js`
- New export → `index.js` + README → API

## Rules and traps
- `applySchema()` returns ONLY schema fields; keys not in the schema are dropped. A non-array schema returns a shallow copy unchanged.
- `null` and `undefined` both count as missing; a `default` fills them.
- `details[].field` is keyed for UI (`parent.child`, `list[2]`) — DynamicForm's `errors` prop consumes it; keep the shape.
- Template errors carry `code: 'TEMPLATE_INVALID'`, `status: 400`; an unknown pipe on a valid path throws (a typo must not write an empty name), but non-path text in braces is looked up whole and renders empty.
- `date:HH:mm` is a time — the tail after the last `:` is a zone only if it has `/` or is `UTC`.
- Date-only strings (`YYYY-MM-DD`) are that calendar day in any zone; instants without a zone use the SERVER's zone.
- A list item is `.0` or `[0]` (`getPath()` turns `[n]` into `.n`; `PATH` allows it before pipes) — the formula language reads both too; keep the two in step.
- `{{`/`}}` are literal braces.
- Must stay browser-safe (no Node APIs) — UI packages import it.

## Test
- `npm test` (`node --test --test-concurrency=1 "test/**/*.test.js"`) — no env. Only `test/templating.test.js` exists; `applySchema` and inference have no tests here.
