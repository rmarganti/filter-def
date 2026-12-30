import process from "node:process";
import { BigQuery } from "@google-cloud/bigquery";
import { OAuth2Client } from "google-auth-library";
import { beforeAll, describe, expect, expectTypeOf, it } from "vitest";
import type { SqlFilterInput, SqlFragment } from "./bigquery.ts";
import { sql, bigqueryFilter } from "./bigquery.ts";
import {
    exampleUsers,
    runIntegrationSuite,
} from "./testing/integration-suite.ts";

// ----------------------------------------------------------------
// Integration
// ----------------------------------------------------------------

/**
 * Integration tests need the goccy/bigquery-emulator (Google's ZetaSQL), ie.
 * `BIGQUERY_EMULATOR_HOST=http://127.0.0.1:9050`.
 */
const EMULATOR_HOST = process.env.BIGQUERY_EMULATOR_HOST;
const PROJECT = "test";
// `@filter-def/bigquery` tests use `filter_def`, possibly at the same time.
const DATASET = "filter_def_sql";
const USERS = `\`${PROJECT}.${DATASET}.users\``;
const ROWS = `\`${PROJECT}.${DATASET}.rows\``;

interface Row {
    id: number;
    name: string;
    tier: string;
    order: string;
    group: string;
    a: { b: string };
    a_b: string;
    label: string;
}

const stringifyParamValues = (body: unknown): unknown =>
    body &&
    JSON.parse(
        JSON.stringify(body, (key, value) =>
            key === "value" && typeof value === "number"
                ? String(value)
                : value,
        ),
    );

describe.skipIf(!EMULATOR_HOST)("bigquery integration (emulator)", () => {
    let bigquery: BigQuery;

    const selectIds = async (
        table: string,
        where: SqlFragment,
    ): Promise<number[]> => {
        const { query, params } =
            sql`WHERE id > ${0} AND ${where} AND name <> ${"nobody"} ORDER BY id`;
        const [rows] = await bigquery.query({
            query: `SELECT id FROM ${table} ${query}`,
            params,
        });
        return rows.map((row: { id: number }) => Number(row.id));
    };

    beforeAll(async () => {
        const authClient = new OAuth2Client();
        authClient.setCredentials({ access_token: "emulator" });

        bigquery = new BigQuery({
            projectId: PROJECT,
            apiEndpoint: EMULATOR_HOST,
            authClient,
        });

        // The client sends numeric parameter values as JSON numbers. BigQuery
        // accepts those, but the emulator only decodes strings
        // (https://github.com/goccy/bigquery-emulator/pull/526). Parameter
        // types are left as the client inferred them.
        bigquery.interceptors.push({
            request: (options) => ({
                ...options,
                uri: "uri" in options ? options.uri : options.url,
                json: stringifyParamValues(options.json),
            }),
        });

        await bigquery.dataset(DATASET).get({ autoCreate: true });

        await bigquery.query(`DROP TABLE IF EXISTS ${USERS}`);
        await bigquery.query(`
            CREATE TABLE ${USERS} (
                id INT64, name STRING, email STRING, age INT64, phone STRING,
                is_active INT64, score INT64, \`order\` INT64
            )
        `);
        for (const u of exampleUsers) {
            await bigquery.query({
                query: `INSERT INTO ${USERS} (id, name, email, age, phone, is_active, score, \`order\`)
                    VALUES (@id, @name, @email, @age, @phone, @isActive, @score, @order)`,
                params: u,
                // The client can't infer a type for null.
                types: { phone: "STRING" },
            });
        }

        await bigquery.query(`DROP TABLE IF EXISTS ${ROWS}`);
        await bigquery.query(`
            CREATE TABLE ${ROWS} (
                id INT64, name STRING, tier STRING, \`order\` STRING,
                \`group\` STRING, a STRUCT<b STRING>, a_b STRING, label STRING,
                addr STRUCT<city STRING>
            )
        `);
        await bigquery.query(`
            INSERT INTO ${ROWS} (id, name, tier, \`order\`, \`group\`, a, a_b, label, addr) VALUES
                (1, 'Alice', 'gold',     '1', 'x', STRUCT('p'), 'q', '50% off', STRUCT('NYC')),
                (2, 'Bob',   'gold',     '2', 'y', STRUCT('q'), 'q', '500 apples', STRUCT('LA')),
                (3, 'Bob',   'silver',   '3', 'x', STRUCT('p'), 'z', 'snake_case', STRUCT('NYC')),
                (4, 'Carol', 'platinum', '4', 'y', STRUCT('z'), 'z', 'snakeXcase', STRUCT('LA')),
                (5, 'Dave',  'silver',   '5', 'x', STRUCT('z'), 'z', 'C:\\\\dir', STRUCT('SF'))
        `);
    }, 60_000);

    runIntegrationSuite({
        sqlFilter: bigqueryFilter,
        caseSensitiveLike: true,
        // Real BigQuery does: https://docs.cloud.google.com/bigquery/docs/reference/standard-sql/operators#like_operator
        honorsLikeEscapes: false,
        // Fix pending: https://github.com/goccy/bigquery-emulator/pull/525
        // Until then, "queries reserved-word columns" covers string arrays.
        numericArrayParams: false,
        idOneOrTwo: sql`id = 1 OR id = 2`,
        selectIds: (where) => selectIds(USERS, where),
    });

    describe("bigquery specifics", () => {
        const ids = (where: SqlFragment) => selectIds(ROWS, where);

        it("custom filter OR stays inside its own group", async () => {
            const filter = bigqueryFilter<Row>().def({
                name: { kind: "eq" },
                vip: (_: boolean) =>
                    sql`tier = ${"gold"} OR tier = ${"platinum"}`,
            });

            // Only gold/platinum Bobs. Unwrapped, this would return 2, 4
            // (`name = 'Bob' AND tier = 'gold' OR tier = 'platinum'`).
            expect(await ids(filter({ vip: true, name: "Bob" }))).toEqual([2]);
        });

        it("queries reserved-word columns", async () => {
            const filter = bigqueryFilter<Row>().def({
                order: { kind: "gte" },
                group: { kind: "eq" },
                orderIn: { kind: "inArray", field: "order" },
            });

            expect(await ids(filter({ order: "2", group: "x" }))).toEqual([
                3, 5,
            ]);
            expect(await ids(filter({ orderIn: ["1", "4"] }))).toEqual([1, 4]);
        });

        it("resolves nested STRUCT paths", async () => {
            const filter = bigqueryFilter<Row>().def({
                ab: { kind: "eq", field: "a.b" },
            });

            expect(await ids(filter({ ab: "p" }))).toEqual([1, 3]);
        });

        it("resolves nested paths under a renamed parent", async () => {
            const filter = bigqueryFilter<{ address: { city: string } }>({
                columns: { address: "addr" },
            }).def({
                city: { kind: "eq", field: "address.city" },
            });

            expect(await ids(filter({ city: "NYC" }))).toEqual([1, 3]);
        });

        it("`a.b` and `a_b` keep their own values", async () => {
            const filter = bigqueryFilter<Row>().def({
                "a.b": { kind: "eq" },
                a_b: { kind: "eq" },
            });

            // Sharing one param would make this a.b = 'q' AND a_b = 'q' -> [2].
            expect(await ids(filter({ "a.b": "p", a_b: "q" }))).toEqual([1]);
        });

        it("boolean sub-params don't clash with a filter named like them", async () => {
            const filter = bigqueryFilter<Row>().def({
                order: {
                    kind: "and",
                    conditions: [
                        { kind: "gte", field: "order" },
                        { kind: "lte", field: "order" },
                    ],
                },
                order_0: { kind: "neq", field: "name" },
            });

            expect(await ids(filter({ order: "3", order_0: "Alice" }))).toEqual(
                [3],
            );
        });

        it("case-variant keys get distinct params", async () => {
            const filter = bigqueryFilter<Row>().def({
                name: { kind: "eq" },
                NAME: { kind: "neq", field: "tier" },
            });

            expect(await ids(filter({ name: "Bob", NAME: "gold" }))).toEqual([
                3,
            ]);
        });

        // The emulator can't match an escaped pattern (see
        // `honorsLikeEscapes`), so this only checks the half it can show: `%`
        // in the search text is no wildcard.
        it("contains treats `%` in the search text literally", async () => {
            const filter = bigqueryFilter<Row>().def({
                label: { kind: "contains" },
                labelCi: {
                    kind: "contains",
                    field: "label",
                    caseInsensitive: true,
                },
            });

            // Unescaped, "50%" would also match row 2, "500 apples".
            expect(await ids(filter({ label: "50%" }))).not.toContain(2);
            expect(await ids(filter({ labelCi: "50%" }))).not.toContain(2);
        });
    });
});

// ----------------------------------------------------------------
// Generated SQL
// ----------------------------------------------------------------

interface Employee {
    name: string;
    age: number;
    order: number;
    address: { city: string; geo: { lat: number } };
}

const render = (where: SqlFragment) => {
    const { query, params } = sql`${where}`;
    return { query, params };
};

describe("bigquery SQL output", () => {
    const employeeFilter = bigqueryFilter<Employee>().def({
        name: { kind: "eq" },
        order: { kind: "eq" },
        ageIn: { kind: "inArray", field: "age" },
        city: { kind: "contains", field: "address.city" },
        cityCi: {
            kind: "contains",
            field: "address.city",
            caseInsensitive: true,
        },
        minLat: { kind: "gte", field: "address.geo.lat" },
        search: {
            kind: "or",
            conditions: [
                { kind: "contains", field: "name" },
                { kind: "contains", field: "address.city" },
            ],
        },
        custom: (n: number) => sql`MOD(age, ${n}) = 0 OR age = ${n}`,
    });

    it("uses named @pN params across the whole query", () => {
        const where = employeeFilter({ name: "Bob", minLat: 40 });
        const query = sql`SELECT * FROM \`p.d.employees\` WHERE org_id = ${7} AND ${where}`;

        expect(query.query).toBe(
            "SELECT * FROM `p.d.employees` WHERE org_id = @p0 AND (`name` = @p1 AND `address`.`geo`.`lat` >= @p2)",
        );
        expect(query.params).toEqual({ p0: 7, p1: "Bob", p2: 40 });
    });

    it("quotes reserved words", () => {
        expect(render(employeeFilter({ order: 1 })).query).toBe(
            "`order` = @p0",
        );
    });

    it("uses IN UNNEST for inArray", () => {
        expect(render(employeeFilter({ ageIn: [1, 2] }))).toEqual({
            query: "`age` IN UNNEST(@p0)",
            params: { p0: [1, 2] },
        });
    });

    it("uses FALSE for an empty inArray", () => {
        expect(render(employeeFilter({ ageIn: [] })).query).toBe("FALSE");
    });

    it("escapes LIKE wildcards in contains", () => {
        expect(render(employeeFilter({ city: "a_b%c\\" }))).toEqual({
            query: "CAST(`address`.`city` AS STRING) LIKE @p0",
            params: { p0: "%a\\_b\\%c\\\\%" },
        });
    });

    it("lowercases both sides for caseInsensitive contains", () => {
        expect(render(employeeFilter({ cityCi: "NYC" })).query).toBe(
            "LOWER(CAST(`address`.`city` AS STRING)) LIKE LOWER(@p0)",
        );
    });

    it("groups or conditions", () => {
        expect(render(employeeFilter({ search: "x", order: 1 })).query).toBe(
            "(`order` = @p0 AND (CAST(`name` AS STRING) LIKE @p1 OR CAST(`address`.`city` AS STRING) LIKE @p2))",
        );
    });

    it("wraps custom filters in parentheses", () => {
        expect(render(employeeFilter({ custom: 3, order: 1 }))).toEqual({
            query: "(`order` = @p0 AND (MOD(age, @p1) = 0 OR age = @p2))",
            params: { p0: 1, p1: 3, p2: 3 },
        });
    });

    it("renders TRUE when no filters apply", () => {
        expect(render(employeeFilter()).query).toBe("TRUE");
    });

    it("escapes backticks in identifiers", () => {
        const filter = bigqueryFilter<Employee>({
            columns: { name: "we`ird" },
        }).def({ name: { kind: "eq" } });
        expect(render(filter({ name: "x" })).query).toBe("`we\\`ird` = @p0");
    });

    it("applies a renamed parent to nested paths", () => {
        const filter = bigqueryFilter<Employee>({
            columns: { address: "e.addr" },
        }).def({
            city: { kind: "eq", field: "address.city" },
            minLat: { kind: "gte", field: "address.geo.lat" },
        });

        expect(render(filter({ city: "NYC", minLat: 40 })).query).toBe(
            "(`e`.`addr`.`city` = @p0 AND `e`.`addr`.`geo`.`lat` >= @p1)",
        );
    });

    it("prefers the most specific rename", () => {
        const filter = bigqueryFilter<Employee>({
            columns: {
                address: "addr",
                "address.geo": "location",
                "address.city": "town",
            },
        }).def({
            city: { kind: "eq", field: "address.city" },
            minLat: { kind: "gte", field: "address.geo.lat" },
        });

        expect(render(filter({ city: "NYC", minLat: 40 })).query).toBe(
            "(`town` = @p0 AND `location`.`lat` >= @p1)",
        );
    });

    it("only exposes driver keys", () => {
        expect(Object.keys(sql`SELECT ${1}`)).toEqual(["query", "params"]);
    });

    it("infers input types", () => {
        type Input = SqlFilterInput<typeof employeeFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            name?: string;
            order?: number;
            ageIn?: number[];
            city?: string;
            cityCi?: string;
            minLat?: number;
            search?: string;
            custom?: number;
        }>();
    });

    it("rejects unknown columns in the columns option", () => {
        // @ts-expect-error `nope` is not a field of Employee
        bigqueryFilter<Employee>({ columns: { nope: "x" } });
    });
});
