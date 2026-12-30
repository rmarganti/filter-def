---
"@filter-def/drizzle": major
---

Generate safer SQL ([#55](https://github.com/rmarganti/filter-def/issues/55)).

- Custom filter SQL is wrapped in parentheses, so an `OR` inside it can't change the meaning of the rest of the query.
- `contains` escapes `%` and `_` and adds `escape '!'`, so the search text (including `\`) is matched literally on Postgres, MySQL and SQLite.

**Breaking:** the generated SQL text changes, so tests that compare SQL strings will need updating. `%` and `_` in `contains` input no longer work as wildcards.
