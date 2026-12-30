# @filter-def/sql

Type-safe filters that produce parameterized SQL for Postgres, MySQL, and BigQuery. Works with raw drivers like `pg`, `mysql2`, and `@google-cloud/bigquery`. No runtime dependencies.

## Installation

```bash
npm install @filter-def/sql
```

## Quick Start

Pick your database with the import path. Each path exports a filter factory named after the database (`postgresFilter`, `mysqlFilter`, or `bigqueryFilter`) and a `sql` tag to build queries.

```typescript
import { sql, postgresFilter } from "@filter-def/sql/postgres";
// or { sql, mysqlFilter } from "@filter-def/sql/mysql"
// or { sql, bigqueryFilter } from "@filter-def/sql/bigquery"

interface User {
    id: number;
    name: string;
    email: string;
    age: number;
    isActive: boolean;
}

const userFilter = postgresFilter<User>({
    columns: { isActive: "is_active" },
}).def({
    name: { kind: "eq" },
    emailContains: { kind: "contains", field: "email" },
    minAge: { kind: "gte", field: "age" },
    isActive: { kind: "eq" },
});

const where = userFilter({ name: "John", minAge: 18 });

const query = sql`SELECT * FROM users WHERE org_id = ${orgId} AND ${where}`;
// {
//     text: 'SELECT * FROM users WHERE org_id = $1 AND ("name" = $2 AND "age" >= $3)',
//     values: [orgId, "John", 18],
// }

await pool.query(query);
```

A filter returns a SQL fragment, not a string. Put it inside the `sql` tag, which numbers every parameter in the final query. Your own values and the filter's values never clash.

## The `sql` tag

Interpolated filters and other `sql` results are inlined. Everything else becomes a bound parameter. The result is the object your driver expects:

| Import                     | Result              | Driver call                 |
| -------------------------- | ------------------- | --------------------------- |
| `@filter-def/sql/postgres` | `{ text, values }`  | `pool.query(query)`         |
| `@filter-def/sql/mysql`    | `{ sql, values }`   | `connection.execute(query)` |
| `@filter-def/sql/bigquery` | `{ query, params }` | `bigquery.query(query)`     |

> **MySQL:** prefer `execute()`. If you use `query()`, use `mysql2` 3.17.0 or later. Older versions expand object values into raw SQL, so unvalidated input like `{ name: { name: 1 } }` can change the condition.

To get the SQL for a filter on its own:

```typescript
const { text, values } = sql`${userFilter({ name: "John" })}`;
```

When no filters apply, the filter returns `TRUE`, so `WHERE ${where}` is always valid.

Two mistakes throw an error when the query is built:

- Putting a filter in a plain string instead of the `sql` tag.
- Mixing databases, like a Postgres filter inside the MySQL `sql` tag.

If one file needs two databases, rename one tag:

```typescript
import { sql, postgresFilter } from "@filter-def/sql/postgres";
import { sql as mysqlSql, mysqlFilter } from "@filter-def/sql/mysql";
```

## Column names

Field names are used exactly as written, and always quoted (`"name"` in Postgres, `` `name` `` in MySQL and BigQuery). Reserved words like `order` just work.

When a column name differs from the field name, list it in `columns`. This applies to every filter in the definition:

```typescript
postgresFilter<User>({ columns: { isActive: "is_active" } });
```

Dots in a column name are treated as qualifiers, which helps with joins:

```typescript
postgresFilter<User>({ columns: { name: "u.name" } }); // "u"."name"
```

### Postgres is case-sensitive with quoted names

Postgres matches quoted names exactly. If your TypeScript field is `isActive` and the column is `is_active` (or `isactive`), add it to `columns`. Otherwise the query fails with `column "isActive" does not exist`.

## Nested fields

- **BigQuery:** dotted paths map to STRUCT fields. `address.city` becomes `` `address`.`city` ``. Renaming the parent applies here too: with `columns: { address: "addr" }`, it becomes `` `addr`.`city` ``.
- **Postgres and MySQL:** dotted paths throw when you define the filter. Map them to a column with `columns`, or use a custom filter for JSON columns.

## Filter Types

| Kind                          | Postgres                                | MySQL                      | BigQuery                                     |
| ----------------------------- | --------------------------------------- | -------------------------- | -------------------------------------------- |
| `eq`                          | `col = $1`                              | `col = ?`                  | `col = @p0`                                  |
| `neq`                         | `col <> $1`                             | `col <> ?`                 | `col <> @p0`                                 |
| `contains`                    | `CAST(col AS TEXT) LIKE $1 ESCAPE '\'`  | `col LIKE ?`               | `CAST(col AS STRING) LIKE @p0`               |
| `contains`, `caseInsensitive` | `CAST(col AS TEXT) ILIKE $1 ESCAPE '\'` | `LOWER(col) LIKE LOWER(?)` | `LOWER(CAST(col AS STRING)) LIKE LOWER(@p0)` |
| `inArray`                     | `col = ANY($1)`                         | `col IN (?, ?, ?)`         | `col IN UNNEST(@p0)`                         |
| `gt`, `gte`, `lt`, `lte`      | `col > $1`, etc.                        | `col > ?`, etc.            | `col > @p0`, etc.                            |
| `isNull`                      | `col IS NULL`                           | `col IS NULL`              | `col IS NULL`                                |
| `isNotNull`                   | `col IS NOT NULL`                       | `col IS NOT NULL`          | `col IS NOT NULL`                            |

Things to know:

- **`contains` escapes `%`, `_`, and `\`** in the input, so searching for `50%` matches the literal text.
- **`contains` works on non-text columns** (e.g. integers) by matching their text form. The database decides that form, so dates and floats may not match JavaScript's `String()`.
- **An empty `inArray` list** produces `FALSE` and matches nothing.
- **`neq` follows SQL rules:** rows where the column is `NULL` don't match. This differs from `@filter-def/in-memory`.
- **MySQL `contains` is case-insensitive** with the default collation, even without `caseInsensitive`.
- **Values go to the driver unchanged.** Dates, booleans, and so on are handled by your driver.

## Boolean Filters

`and`/`or` conditions are grouped in parentheses:

```typescript
const userFilter = postgresFilter<User>().def({
    search: {
        kind: "or",
        conditions: [
            { kind: "contains", field: "name" },
            { kind: "contains", field: "email" },
        ],
    },
});

userFilter({ search: "john" });
// (CAST("name" AS TEXT) LIKE $1 ESCAPE '\' OR CAST("email" AS TEXT) LIKE $2 ESCAPE '\')
```

## Custom Filters

Return a fragment built with the same `sql` tag, or `undefined` to skip the filter. Custom SQL is always wrapped in parentheses, so an `OR` inside it can't leak into the rest of the query.

```typescript
const userFilter = postgresFilter<User>().def({
    ageDivisibleBy: (divisor: number) => sql`MOD(age, ${divisor}) = 0`,
    hasPostWithTitle: (title: string) =>
        sql`EXISTS (SELECT 1 FROM posts WHERE posts.author_id = users.id AND posts.title = ${title})`,
});
```

## Type Utilities

```typescript
import type { SqlFilterInput } from "@filter-def/sql/postgres";

type UserFilterInput = SqlFilterInput<typeof userFilter>;
// { name?: string; emailContains?: string; minAge?: number; isActive?: boolean }
```

## Related Packages

- [`@filter-def/core`](../core) - Core types and utilities
- [`@filter-def/in-memory`](../in-memory) - In-memory filtering with native array methods
- [`@filter-def/drizzle`](../drizzle) - Drizzle ORM adapter
