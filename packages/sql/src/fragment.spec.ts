import { describe, expect, it } from "vitest";
import * as bigquery from "./bigquery.ts";
import * as mysql from "./mysql.ts";
import * as postgres from "./postgres.ts";

interface User {
    name: string;
    age: number;
}

const dialects = [
    {
        name: "postgres",
        sql: postgres.sql,
        sqlFilter: postgres.postgresFilter,
        other: { name: "mysql", sql: mysql.sql },
    },
    {
        name: "mysql",
        sql: mysql.sql,
        sqlFilter: mysql.mysqlFilter,
        other: { name: "bigquery", sql: bigquery.sql },
    },
    {
        name: "bigquery",
        sql: bigquery.sql,
        sqlFilter: bigquery.bigqueryFilter,
        other: { name: "postgres", sql: postgres.sql },
    },
];

describe.each(dialects)(
    "$name fragments",
    ({ name, sql, sqlFilter, other }) => {
        const userFilter = sqlFilter<User>().def({
            name: { kind: "eq" },
            age: { kind: "eq" },
        });

        describe("used as a plain string", () => {
            const error = /Put it inside the `sql` tag/;

            it.each([
                { input: undefined },
                { input: { name: "Bob" } },
                { input: { name: "Bob", age: 30 } },
            ])("throws for a filter called with $input", ({ input }) => {
                const where = userFilter(input);

                expect(() => `WHERE ${where}`).toThrow(error);
                expect(() => "WHERE " + where).toThrow(error);
                expect(() => String(where)).toThrow(error);
            });

            it("throws for a `sql` result", () => {
                const query = sql`age > ${18}`;

                expect(() => `WHERE ${query}`).toThrow(error);
            });
        });

        describe("used with another dialect", () => {
            it.each([
                { input: undefined },
                { input: { name: "Bob" } },
                { input: { name: "Bob", age: 30 } },
            ])("throws for a filter called with $input", ({ input }) => {
                const where = userFilter(input);

                expect(() => other.sql`SELECT 1 WHERE ${where}`).toThrow(
                    `Can't use a ${name} fragment in a ${other.name} query`,
                );
            });

            it("throws for a nested `sql` result", () => {
                const condition = sql`age > ${18}`;

                expect(() => other.sql`SELECT 1 WHERE ${condition}`).toThrow(
                    `Can't use a ${name} fragment in a ${other.name} query`,
                );
            });

            it("throws for a custom filter built with the wrong `sql` tag", () => {
                const filter = sqlFilter<User>().def({
                    olderThan: (age: number) => other.sql`age > ${age}`,
                });

                expect(() => filter({ olderThan: 18 })).toThrow(
                    `Can't use a ${other.name} fragment in a ${name} query`,
                );
            });
        });

        it("can be nested within the same dialect", () => {
            const condition = sql`${userFilter({ name: "Bob" })} OR ${sql`age > ${18}`}`;

            expect(() => sql`SELECT 1 WHERE ${condition}`).not.toThrow();
        });
    },
);
