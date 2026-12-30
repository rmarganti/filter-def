---
"@filter-def/drizzle": patch
"@filter-def/bigquery": patch
---

`contains` now works on non-text columns, such as integers, by matching their text form ([#53](https://github.com/rmarganti/filter-def/issues/53)). Postgres and BigQuery used to reject these queries.

- Drizzle: non-text Postgres columns are cast to `text`. The SQL for text columns, MySQL and SQLite is unchanged.
- BigQuery: the column is always cast to `STRING`, so tests that compare SQL strings will need updating.

The database decides the text form, so dates and floats may not match JavaScript's `String()`.
