# @filter-def/drizzle

## 3.0.0

### Major Changes

- 1ed541e: Generate safer SQL ([#55](https://github.com/rmarganti/filter-def/issues/55)).

  - Custom filter SQL is wrapped in parentheses, so an `OR` inside it can't change the meaning of the rest of the query.
  - `contains` escapes `%` and `_` and adds `escape '!'`, so the search text (including `\`) is matched literally on Postgres, MySQL and SQLite.

  **Breaking:** the generated SQL text changes, so tests that compare SQL strings will need updating. `%` and `_` in `contains` input no longer work as wildcards.

## 2.0.1

### Patch Changes

- 99152d0: Use `InferSelectModel` to derive the entity type, fixing type errors with drizzle-orm v1.

## 2.0.0

### Major Changes

- 0cafa5d: Remove unused utility types and re-export core types

  - drizzle: Remove `DrizzleFilterDefInput` export
  - drizzle: Re-export all core types (`CoreFilter`, `CoreFilterDef`, `EqFilter`, etc.) for convenience
  - in-memory: Remove `ExtractFilterKind`, `IsCustomFilter`, and `ExtractCustomFilterInput` utility types
  - in-memory: Re-export all core types (`CoreFilter`, `CoreFilterDef`, `EqFilter`, etc.) for convenience

## 1.1.0

### Minor Changes

- 0baebc1: ## Changes

  - Adds support for filtering on nested fields in `@filter-def/in-memory` and `@filter-def/bigquery` packages
  - errors for `@filter-def/drizzle`, due to driver-specific implementations. For now, we are driver agnostic.

  ## Example (BigQuery):

  ```typescript
  interface UserWithAddress {
    name: { first: string; last: string };
    address: { city: string; geo: { lat: number; lng: number } };
  }

  interface UserWithAddress {
    name: { first: string; last: string };
    address: { city: string; geo: { lat: number; lng: number } };
  }

  const userFilter = bigqueryFilter<UserWithAddress>().def({
    firstName: { kind: "eq", field: "name.first" },
    lat: { kind: "eq", field: "address.geo.lat" },
  });

  const where = userFilter({ firstName: "Bob", lat: 25 });
  // {
  //     sql: 'name.first = @firstName AND address.geo.lat = @lat',
  //     params: { firstName: 'Bob', lat: 21 },
  // }
  ```

### Patch Changes

- Updated dependencies [0baebc1]
  - @filter-def/core@1.1.0

## 1.0.0

### Major Changes

- 7f24812: Enforce non-null filter inputs for all filter types.

  **Breaking change**: Filter inputs can no longer accept `null` or `undefined` values. The `CoreFilterInput` type now excludes these values, requiring explicit filter values. When a value can be nullable, prefer the `isNull` filter kind instead.

  Refactored `CoreFilterInputMap` type to use a new `FieldTypeForFilter` helper, reducing type repetition and improving maintainability.

  Added type tests for `CoreFilterInput` behavior via vitest.

### Patch Changes

- Updated dependencies [7f24812]
  - @filter-def/core@1.0.0

## 0.2.0

### Minor Changes

- f41a01b: Supply both CommonJS and ESM

### Patch Changes

- Updated dependencies [f41a01b]
  - @filter-def/core@0.2.0

## 0.1.0

### Minor Changes

- 8445c2f: ### Monorepo Restructure

  Restructured filter-def as a pnpm monorepo with three packages:

  - `@filter-def/core` - Core types and utilities (types-only)
  - `@filter-def/in-memory` - In-memory filtering with native array methods
  - `@filter-def/drizzle` - Drizzle ORM adapter for SQL databases

  ### @filter-def/core

  New types-only package containing shared filter definition types:

  - `FilterDef<Entity>` and all primitive filter types (`eq`, `neq`, `contains`, `inArray`, `gt`, `gte`, `lt`, `lte`, `isNull`, `isNotNull`)
  - Boolean filter types (`and`, `or`)
  - `CustomFilter<Entity, Input>` for adapter-specific implementations
  - Type utilities for adapter authors (`ExtractFilterKind`, `GetFieldForFilter`, etc.)

  ### @filter-def/in-memory

  Existing in-memory filtering implementation, now as a standalone package:

  - `inMemoryFilter<T>().def()` API for defining filters
  - `makeFilterHelpers()` for convenient array filtering
  - Full custom filter support
  - Re-exports core types for convenience

  ### @filter-def/drizzle

  New Drizzle ORM adapter for SQL database filtering:

  - `drizzleFilter(table).def()` API matching the memory package pattern
  - Compiles filter definitions to Drizzle `SQL` expressions
  - Maps all primitive filters to Drizzle operators (`eq`, `ne`, `like`, `inArray`, `gt`, `gte`, `lt`, `lte`, `isNull`, `isNotNull`)
  - Boolean filter composition with `and()`/`or()`
  - Custom filters return `SQL | undefined` for EXISTS subqueries and complex conditions
  - `contains` filter uses case-insensitive `ilike` with `%value%` pattern

### Patch Changes

- Updated dependencies [8445c2f]
  - @filter-def/core@0.1.0
