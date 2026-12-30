import { describe, expect, expectTypeOf, it } from "vitest";
import type {
    BigQueryFilterInput,
    BigQueryFilterResult,
} from "./bigquery-filter.ts";
import { bigqueryFilter } from "./bigquery-filter.ts";
// ----------------------------------------------------------------
// Test Entity
// ----------------------------------------------------------------

interface User {
    id: number;
    name: string;
    email: string;
    age: number;
    phone: string | null;
    isActive: number;
    score: number;
}

// ----------------------------------------------------------------
// Tests
// ----------------------------------------------------------------

describe("Eq Filter", () => {
    const userFilter = bigqueryFilter<User>().def({
        nameEq: { kind: "eq", field: "name" },
        ageEq: { kind: "eq", field: "age" },
    });

    it("should generate SQL for exact string match", () => {
        const result = userFilter({ nameEq: "John Doe" });

        expect(result).toEqual({
            sql: "`name` = @nameEq",
            params: { nameEq: "John Doe" },
        });
    });

    it("should generate SQL for exact number match", () => {
        const result = userFilter({ ageEq: 30 });

        expect(result).toEqual({
            sql: "`age` = @ageEq",
            params: { ageEq: 30 },
        });
    });

    it("should combine multiple eq filters with AND", () => {
        const result = userFilter({ nameEq: "John Doe", ageEq: 30 });

        expect(result).toEqual({
            sql: "`name` = @nameEq AND `age` = @ageEq",
            params: { nameEq: "John Doe", ageEq: 30 },
        });
    });

    it("should return true condition when no filter values provided", () => {
        const result = userFilter({});
        expect(result).toEqual({ sql: "true", params: {} });
    });

    it("should return true condition when filter input is undefined", () => {
        const result = userFilter(undefined);
        expect(result).toEqual({ sql: "true", params: {} });
    });

    it("should infer the correct input type", () => {
        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            nameEq?: string;
            ageEq?: number;
        }>();
    });
});

describe("Neq Filter", () => {
    const userFilter = bigqueryFilter<User>().def({
        nameNeq: { kind: "neq", field: "name" },
        ageNeq: { kind: "neq", field: "age" },
    });

    it("should generate SQL for not equal string match", () => {
        const result = userFilter({ nameNeq: "John Doe" });

        expect(result).toEqual({
            sql: "`name` != @nameNeq",
            params: { nameNeq: "John Doe" },
        });
    });

    it("should generate SQL for not equal number match", () => {
        const result = userFilter({ ageNeq: 30 });

        expect(result).toEqual({
            sql: "`age` != @ageNeq",
            params: { ageNeq: 30 },
        });
    });

    it("should combine multiple neq filters with AND", () => {
        const result = userFilter({ nameNeq: "John Doe", ageNeq: 25 });

        expect(result).toEqual({
            sql: "`name` != @nameNeq AND `age` != @ageNeq",
            params: { nameNeq: "John Doe", ageNeq: 25 },
        });
    });

    it("should infer the correct input type", () => {
        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            nameNeq?: string;
            ageNeq?: number;
        }>();
    });
});

describe("Contains Filter", () => {
    const userFilter = bigqueryFilter<User>().def({
        emailContains: { kind: "contains", field: "email" },
        iEmailContains: {
            kind: "contains",
            field: "email",
            caseInsensitive: true,
        },
        nameContains: { kind: "contains", field: "name" },
    });

    it("should generate SQL for substring match with LIKE", () => {
        const result = userFilter({ emailContains: "example.com" });

        expect(result).toEqual({
            sql: "CAST(`email` AS STRING) LIKE @emailContains",
            params: { emailContains: "%example.com%" },
        });
    });

    it("should cast the column so non-STRING types can be matched", () => {
        const filter = bigqueryFilter<User>().def({
            age: { kind: "contains" },
        });

        expect(filter({ age: "3" })).toEqual({
            sql: "CAST(`age` AS STRING) LIKE @age",
            params: { age: "%3%" },
        });
    });

    it("should generate case-insensitive SQL with LOWER", () => {
        const result = userFilter({ iEmailContains: ".OrG" });

        expect(result).toEqual({
            sql: "LOWER(CAST(`email` AS STRING)) LIKE LOWER(@iEmailContains)",
            params: { iEmailContains: "%.OrG%" },
        });
    });

    it("should infer the correct input type", () => {
        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            emailContains?: string;
            iEmailContains?: string;
            nameContains?: string;
        }>();
    });
});

describe("InArray Filter", () => {
    const userFilter = bigqueryFilter<User>().def({
        ageInArray: { kind: "inArray", field: "age" },
        nameInArray: { kind: "inArray", field: "name" },
    });

    it("should generate SQL with IN UNNEST for array", () => {
        const result = userFilter({ ageInArray: [25, 30] });

        expect(result).toEqual({
            sql: "`age` IN UNNEST(@ageInArray)",
            params: { ageInArray: [25, 30] },
        });
    });

    it("should work with single-element array", () => {
        const result = userFilter({ ageInArray: [40] });

        expect(result).toEqual({
            sql: "`age` IN UNNEST(@ageInArray)",
            params: { ageInArray: [40] },
        });
    });

    it("should infer the correct input type", () => {
        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            ageInArray?: number[];
            nameInArray?: string[];
        }>();
    });
});

describe("IsNull Filter", () => {
    const userFilter = bigqueryFilter<User>().def({
        phoneIsNull: { kind: "isNull", field: "phone" },
    });

    it("should generate IS NULL when filter is true", () => {
        const result = userFilter({ phoneIsNull: true });

        expect(result).toEqual({
            sql: "`phone` IS NULL",
            params: {},
        });
    });

    it("should generate IS NOT NULL when filter is false", () => {
        const result = userFilter({ phoneIsNull: false });

        expect(result).toEqual({
            sql: "`phone` IS NOT NULL",
            params: {},
        });
    });

    it("should infer the correct input type", () => {
        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            phoneIsNull?: boolean;
        }>();
    });
});

describe("IsNotNull Filter", () => {
    const userFilter = bigqueryFilter<User>().def({
        phoneIsNotNull: { kind: "isNotNull", field: "phone" },
    });

    it("should generate IS NOT NULL when filter is true", () => {
        const result = userFilter({ phoneIsNotNull: true });

        expect(result).toEqual({
            sql: "`phone` IS NOT NULL",
            params: {},
        });
    });

    it("should generate IS NULL when filter is false", () => {
        const result = userFilter({ phoneIsNotNull: false });

        expect(result).toEqual({
            sql: "`phone` IS NULL",
            params: {},
        });
    });

    it("should infer the correct input type", () => {
        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            phoneIsNotNull?: boolean;
        }>();
    });
});

describe("Greater Than (GT) Filter", () => {
    const userFilter = bigqueryFilter<User>().def({
        ageGreaterThan: { kind: "gt", field: "age" },
        scoreGreaterThan: { kind: "gt", field: "score" },
    });

    it("should generate SQL with > operator", () => {
        const result = userFilter({ ageGreaterThan: 28 });

        expect(result).toEqual({
            sql: "`age` > @ageGreaterThan",
            params: { ageGreaterThan: 28 },
        });
    });

    it("should infer the correct input type", () => {
        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            ageGreaterThan?: number;
            scoreGreaterThan?: number;
        }>();
    });
});

describe("Greater Than or Equal (GTE) Filter", () => {
    const userFilter = bigqueryFilter<User>().def({
        ageGreaterThanOrEqual: { kind: "gte", field: "age" },
        scoreGreaterThanOrEqual: { kind: "gte", field: "score" },
    });

    it("should generate SQL with >= operator", () => {
        const result = userFilter({ ageGreaterThanOrEqual: 30 });

        expect(result).toEqual({
            sql: "`age` >= @ageGreaterThanOrEqual",
            params: { ageGreaterThanOrEqual: 30 },
        });
    });

    it("should infer the correct input type", () => {
        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            ageGreaterThanOrEqual?: number;
            scoreGreaterThanOrEqual?: number;
        }>();
    });
});

describe("Less Than (LT) Filter", () => {
    const userFilter = bigqueryFilter<User>().def({
        ageLessThan: { kind: "lt", field: "age" },
        scoreLessThan: { kind: "lt", field: "score" },
    });

    it("should generate SQL with < operator", () => {
        const result = userFilter({ ageLessThan: 30 });

        expect(result).toEqual({
            sql: "`age` < @ageLessThan",
            params: { ageLessThan: 30 },
        });
    });

    it("should infer the correct input type", () => {
        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            ageLessThan?: number;
            scoreLessThan?: number;
        }>();
    });
});

describe("Less Than or Equal (LTE) Filter", () => {
    const userFilter = bigqueryFilter<User>().def({
        ageLessThanOrEqual: { kind: "lte", field: "age" },
        scoreLessThanOrEqual: { kind: "lte", field: "score" },
    });

    it("should generate SQL with <= operator", () => {
        const result = userFilter({ ageLessThanOrEqual: 28 });

        expect(result).toEqual({
            sql: "`age` <= @ageLessThanOrEqual",
            params: { ageLessThanOrEqual: 28 },
        });
    });

    it("should infer the correct input type", () => {
        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            ageLessThanOrEqual?: number;
            scoreLessThanOrEqual?: number;
        }>();
    });
});

describe("Combined Filters", () => {
    const userFilter = bigqueryFilter<User>().def({
        nameContains: { kind: "contains", field: "name" },
        ageGreaterThan: { kind: "gt", field: "age" },
        ageLessThan: { kind: "lt", field: "age" },
        isActive: { kind: "eq", field: "isActive" },
        phoneIsNotNull: { kind: "isNotNull", field: "phone" },
    });

    it("should combine all filters with AND logic", () => {
        const result = userFilter({
            nameContains: "Doe",
            ageGreaterThan: 24,
            ageLessThan: 31,
            isActive: 1,
            phoneIsNotNull: true,
        });

        expect(result).toEqual({
            sql: "CAST(`name` AS STRING) LIKE @nameContains AND `age` > @ageGreaterThan AND `age` < @ageLessThan AND `isActive` = @isActive AND `phone` IS NOT NULL",
            params: {
                nameContains: "%Doe%",
                ageGreaterThan: 24,
                ageLessThan: 31,
                isActive: 1,
            },
        });
    });

    it("should support partial filtering", () => {
        const result = userFilter({
            nameContains: "Smith",
            isActive: 0,
        });

        expect(result).toEqual({
            sql: "CAST(`name` AS STRING) LIKE @nameContains AND `isActive` = @isActive",
            params: { nameContains: "%Smith%", isActive: 0 },
        });
    });

    it("should infer the correct input type", () => {
        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            nameContains?: string;
            ageGreaterThan?: number;
            ageLessThan?: number;
            isActive?: number;
            phoneIsNotNull?: boolean;
        }>();
    });
});

describe("Boolean AND Filter", () => {
    it("should generate AND conditions with indexed params", () => {
        const ageExactFilter = bigqueryFilter<User>().def({
            ageExact: {
                kind: "and",
                conditions: [
                    { kind: "gte", field: "age" },
                    { kind: "lte", field: "age" },
                ],
            },
        });

        const result = ageExactFilter({ ageExact: 30 });

        expect(result).toEqual({
            sql: "(`age` >= @ageExact_0 AND `age` <= @ageExact_1)",
            params: { ageExact_0: 30, ageExact_1: 30 },
        });
    });

    it("should work with multiple numeric comparisons on same field", () => {
        const ageFilter = bigqueryFilter<User>().def({
            ageNotInRange: {
                kind: "and",
                conditions: [
                    { kind: "gt", field: "age" },
                    { kind: "lt", field: "age" },
                ],
            },
        });

        const result = ageFilter({ ageNotInRange: 30 });

        expect(result).toEqual({
            sql: "(`age` > @ageNotInRange_0 AND `age` < @ageNotInRange_1)",
            params: { ageNotInRange_0: 30, ageNotInRange_1: 30 },
        });
    });

    it("should return true condition when filter value is undefined", () => {
        const ageFilter = bigqueryFilter<User>().def({
            ageExact: {
                kind: "and",
                conditions: [
                    { kind: "gte", field: "age" },
                    { kind: "lte", field: "age" },
                ],
            },
        });

        const result = ageFilter({});
        expect(result).toEqual({ sql: "true", params: {} });
    });

    it("should infer the correct input type", () => {
        const ageFilter = bigqueryFilter<User>().def({
            ageExact: {
                kind: "and",
                conditions: [
                    { kind: "gte", field: "age" },
                    { kind: "lte", field: "age" },
                ],
            },
        });

        type Input = BigQueryFilterInput<typeof ageFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            ageExact?: number;
        }>();
    });
});

describe("Boolean OR Filter", () => {
    it("should generate OR conditions with indexed params", () => {
        const ageOutsideRangeFilter = bigqueryFilter<User>().def({
            youngOrOld: {
                kind: "or",
                conditions: [
                    { kind: "lt", field: "age" },
                    { kind: "gt", field: "age" },
                ],
            },
        });

        const result = ageOutsideRangeFilter({ youngOrOld: 28 });

        expect(result).toEqual({
            sql: "(`age` < @youngOrOld_0 OR `age` > @youngOrOld_1)",
            params: { youngOrOld_0: 28, youngOrOld_1: 28 },
        });
    });

    it("should work with string contains on multiple fields", () => {
        const stringFilter = bigqueryFilter<User>().def({
            containsInNameOrEmail: {
                kind: "or",
                conditions: [
                    { kind: "contains", field: "name" },
                    { kind: "contains", field: "email" },
                ],
            },
        });

        const result = stringFilter({ containsInNameOrEmail: "Doe" });

        expect(result).toEqual({
            sql: "(CAST(`name` AS STRING) LIKE @containsInNameOrEmail_0 OR CAST(`email` AS STRING) LIKE @containsInNameOrEmail_1)",
            params: {
                containsInNameOrEmail_0: "%Doe%",
                containsInNameOrEmail_1: "%Doe%",
            },
        });
    });

    it("should return true condition when filter value is undefined", () => {
        const ageFilter = bigqueryFilter<User>().def({
            youngOrOld: {
                kind: "or",
                conditions: [
                    { kind: "lt", field: "age" },
                    { kind: "gt", field: "age" },
                ],
            },
        });

        const result = ageFilter({});
        expect(result).toEqual({ sql: "true", params: {} });
    });

    it("should infer the correct input type", () => {
        const ageFilter = bigqueryFilter<User>().def({
            youngOrOld: {
                kind: "or",
                conditions: [
                    { kind: "lt", field: "age" },
                    { kind: "gt", field: "age" },
                ],
            },
        });

        type Input = BigQueryFilterInput<typeof ageFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            youngOrOld?: number;
        }>();
    });
});

describe("Complex Boolean Filters", () => {
    it("should support multiple boolean filters together", () => {
        const complexFilter = bigqueryFilter<User>().def({
            ageExact: {
                kind: "and",
                conditions: [
                    { kind: "gte", field: "age" },
                    { kind: "lte", field: "age" },
                ],
            },
            scoreExact: {
                kind: "and",
                conditions: [
                    { kind: "gte", field: "score" },
                    { kind: "lte", field: "score" },
                ],
            },
        });

        const result = complexFilter({ ageExact: 30, scoreExact: 85 });

        expect(result).toEqual({
            sql: "(`age` >= @ageExact_0 AND `age` <= @ageExact_1) AND (`score` >= @scoreExact_0 AND `score` <= @scoreExact_1)",
            params: {
                ageExact_0: 30,
                ageExact_1: 30,
                scoreExact_0: 85,
                scoreExact_1: 85,
            },
        });
    });

    it("should combine boolean filter with primitive filters", () => {
        const mixedFilter = bigqueryFilter<User>().def({
            nameContains: { kind: "contains", field: "name" },
            ageOutsideRange: {
                kind: "or",
                conditions: [
                    { kind: "lt", field: "age" },
                    { kind: "gt", field: "age" },
                ],
            },
        });

        const result = mixedFilter({
            nameContains: "Doe",
            ageOutsideRange: 27,
        });

        expect(result).toEqual({
            sql: "CAST(`name` AS STRING) LIKE @nameContains AND (`age` < @ageOutsideRange_0 OR `age` > @ageOutsideRange_1)",
            params: {
                nameContains: "%Doe%",
                ageOutsideRange_0: 27,
                ageOutsideRange_1: 27,
            },
        });
    });

    it("should handle three numeric conditions in AND on same field", () => {
        const tripleAndFilter = bigqueryFilter<User>().def({
            scoreInRange: {
                kind: "and",
                conditions: [
                    { kind: "gte", field: "score" },
                    { kind: "lte", field: "score" },
                    { kind: "eq", field: "score" },
                ],
            },
        });

        const result = tripleAndFilter({ scoreInRange: 85 });

        expect(result).toEqual({
            sql: "(`score` >= @scoreInRange_0 AND `score` <= @scoreInRange_1 AND `score` = @scoreInRange_2)",
            params: {
                scoreInRange_0: 85,
                scoreInRange_1: 85,
                scoreInRange_2: 85,
            },
        });
    });

    it("should infer the correct input type", () => {
        const complexFilter = bigqueryFilter<User>().def({
            ageExact: {
                kind: "and",
                conditions: [
                    { kind: "gte", field: "age" },
                    { kind: "lte", field: "age" },
                ],
            },
            scoreExact: {
                kind: "and",
                conditions: [
                    { kind: "gte", field: "score" },
                    { kind: "lte", field: "score" },
                ],
            },
        });

        type Input = BigQueryFilterInput<typeof complexFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            ageExact?: number;
            scoreExact?: number;
        }>();
    });
});

describe("Custom Filters", () => {
    it("should work with custom SQL filter", () => {
        const userFilter = bigqueryFilter<User>().def({
            ageDivisibleBy: (divisor: number): BigQueryFilterResult => ({
                sql: "MOD(age, @divisor) = 0",
                params: { divisor },
            }),
        });

        const result = userFilter({ ageDivisibleBy: 10 });

        expect(result).toEqual({
            sql: "(MOD(age, @divisor) = 0)",
            params: { divisor: 10 },
        });
    });

    it("should work with custom filter that conditionally applies", () => {
        const userFilter = bigqueryFilter<User>().def({
            optionalAgeFilter: (val: number | "all"): BigQueryFilterResult =>
                val === "all"
                    ? { sql: "true", params: {} }
                    : { sql: "age = @age", params: { age: val } },
        });

        const result = userFilter({ optionalAgeFilter: "all" });
        expect(result).toEqual({ sql: "(true)", params: {} });
    });

    it("should combine custom filters with primitive filters", () => {
        const userFilter = bigqueryFilter<User>().def({
            name: { kind: "eq" },
            ageDivisibleBy: (divisor: number): BigQueryFilterResult => ({
                sql: "MOD(age, @divisor) = 0",
                params: { divisor },
            }),
        });

        const result = userFilter({ name: "John", ageDivisibleBy: 5 });

        expect(result).toEqual({
            sql: "`name` = @name AND (MOD(age, @divisor) = 0)",
            params: { name: "John", divisor: 5 },
        });
    });

    it("should infer the correct input type for custom filters", () => {
        const userFilter = bigqueryFilter<User>().def({
            ageDivisibleBy: (divisor: number): BigQueryFilterResult => ({
                sql: "MOD(age, @divisor) = 0",
                params: { divisor },
            }),
            optionalFilter: (val: string | null): BigQueryFilterResult =>
                val
                    ? { sql: "name = @name", params: { name: val } }
                    : { sql: "true", params: {} },
        });

        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            ageDivisibleBy?: number;
            optionalFilter?: string | null;
        }>();
    });
});

describe("Edge Cases", () => {
    const userFilter = bigqueryFilter<User>().def({
        nameEq: { kind: "eq", field: "name" },
        emailContains: { kind: "contains", field: "email" },
        ageGreaterThan: { kind: "gt", field: "age" },
    });

    it("should handle empty filter input", () => {
        const result = userFilter({});
        expect(result).toEqual({ sql: "true", params: {} });
    });

    it("should handle undefined filter input", () => {
        const result = userFilter(undefined);
        expect(result).toEqual({ sql: "true", params: {} });
    });

    it("should handle partial filter input", () => {
        const result = userFilter({ nameEq: "John Doe" });

        expect(result).toEqual({
            sql: "`name` = @nameEq",
            params: { nameEq: "John Doe" },
        });
    });

    it("should handle zero in numeric comparisons", () => {
        const result = userFilter({ ageGreaterThan: 0 });

        expect(result).toEqual({
            sql: "`age` > @ageGreaterThan",
            params: { ageGreaterThan: 0 },
        });
    });

    it("should handle empty string in contains filter", () => {
        const result = userFilter({ emailContains: "" });

        expect(result).toEqual({
            sql: "CAST(`email` AS STRING) LIKE @emailContains",
            params: { emailContains: "%%" },
        });
    });

    it("should infer the correct input type", () => {
        type Input = BigQueryFilterInput<typeof userFilter>;

        expectTypeOf<Input>().toEqualTypeOf<{
            nameEq?: string;
            emailContains?: string;
            ageGreaterThan?: number;
        }>();
    });
});

describe("Field Inference", () => {
    it("should infer field from filter key when not specified", () => {
        const userFilter = bigqueryFilter<User>().def({
            name: { kind: "eq" },
            age: { kind: "gte" },
        });

        const result = userFilter({ name: "John Doe", age: 30 });

        expect(result).toEqual({
            sql: "`name` = @name AND `age` >= @age",
            params: { name: "John Doe", age: 30 },
        });
    });

    it("should use explicit field over key", () => {
        const userFilter = bigqueryFilter<User>().def({
            emailContains: { kind: "contains", field: "email" },
            nameSearch: { kind: "contains", field: "name" },
        });

        const result = userFilter({
            emailContains: "example.com",
            nameSearch: "Doe",
        });

        expect(result).toEqual({
            sql: "CAST(`email` AS STRING) LIKE @emailContains AND CAST(`name` AS STRING) LIKE @nameSearch",
            params: { emailContains: "%example.com%", nameSearch: "%Doe%" },
        });
    });
});

describe("SQL Output Verification", () => {
    it("should return true condition when no filters applied", () => {
        const userFilter = bigqueryFilter<User>().def({
            name: { kind: "eq" },
        });

        const result = userFilter({});
        expect(result).toEqual({ sql: "true", params: {} });
    });

    it("should return true condition when filter input is undefined", () => {
        const userFilter = bigqueryFilter<User>().def({
            name: { kind: "eq" },
        });

        const result = userFilter(undefined);
        expect(result).toEqual({ sql: "true", params: {} });
    });

    it("should return result when filter is applied", () => {
        const userFilter = bigqueryFilter<User>().def({
            name: { kind: "eq" },
        });

        const result = userFilter({ name: "John" });
        expect(result).toBeDefined();
        expect(result?.sql).toBe("`name` = @name");
        expect(result?.params).toEqual({ name: "John" });
    });
});

describe("BigQuery Integration Usage Pattern", () => {
    it("should produce output compatible with @google-cloud/bigquery", () => {
        const userFilter = bigqueryFilter<User>().def({
            name: { kind: "eq" },
            minAge: { kind: "gte", field: "age" },
            maxAge: { kind: "lte", field: "age" },
        });

        const result = userFilter({ name: "John", minAge: 18, maxAge: 65 });

        // This is the format @google-cloud/bigquery expects
        expect(result).toEqual({
            sql: "`name` = @name AND `age` >= @minAge AND `age` <= @maxAge",
            params: { name: "John", minAge: 18, maxAge: 65 },
        });

        // Usage pattern:
        // const [rows] = await bigquery.query({
        //     query: `SELECT * FROM \`myproject.dataset.users\` WHERE ${result.sql}`,
        //     params: result.params,
        // });
    });
});

describe("Nested field filtering", () => {
    interface UserWithAddress {
        name: { first: string; last: string };
        address: { city: string; geo: { lat: number; lng: number } };
    }

    it("eq on nested field produces dot-path SQL with sanitized param", () => {
        const filter = bigqueryFilter<UserWithAddress>().def({
            firstName: { kind: "eq", field: "name.first" },
        });
        const result = filter({ firstName: "Alice" });
        expect(result).toEqual({
            sql: "`name`.`first` = @firstName",
            params: { firstName: "Alice" },
        });
    });

    it("handles booleans with nested fields", () => {
        const filter = bigqueryFilter<UserWithAddress>().def({
            firstName: { kind: "eq", field: "name.first" },
            lat: { kind: "eq", field: "address.geo.lat" },
        });

        const result = filter({ firstName: "Bob", lat: 21 });

        expect(result).toEqual({
            sql: "`name`.`first` = @firstName AND `address`.`geo`.`lat` = @lat",
            params: { firstName: "Bob", lat: 21 },
        });
    });

    it("eq using key-as-path sanitizes param key", () => {
        const filter = bigqueryFilter<UserWithAddress>().def({
            "name.first": { kind: "eq" },
        });
        const result = filter({ "name.first": "Bob" });
        expect(result).toEqual({
            sql: "`name`.`first` = @name_first",
            params: { name_first: "Bob" },
        });
    });

    it("contains on nested field", () => {
        const filter = bigqueryFilter<UserWithAddress>().def({
            cityContains: {
                kind: "contains",
                field: "address.city",
                caseInsensitive: true,
            },
        });
        const result = filter({ cityContains: "port" });
        expect(result).toEqual({
            sql: "LOWER(CAST(`address`.`city` AS STRING)) LIKE LOWER(@cityContains)",
            params: { cityContains: "%port%" },
        });
    });

    it("gt on deeply nested field", () => {
        const filter = bigqueryFilter<UserWithAddress>().def({
            latAbove: { kind: "gt", field: "address.geo.lat" },
        });
        const result = filter({ latAbove: 46 });
        expect(result).toEqual({
            sql: "`address`.`geo`.`lat` > @latAbove",
            params: { latAbove: 46 },
        });
    });

    it("type-checks: nested field input has correct type", () => {
        const filter = bigqueryFilter<UserWithAddress>().def({
            firstName: { kind: "eq", field: "name.first" },
        });
        type Input = BigQueryFilterInput<typeof filter>;
        expectTypeOf<Input["firstName"]>().toEqualTypeOf<string | undefined>();
    });
});

// ----------------------------------------------------------------
// SQL safety (GH #50)
// ----------------------------------------------------------------

describe("Custom filter SQL is parenthesized", () => {
    interface Customer {
        name: string;
        tier: string;
    }

    it("keeps an OR inside a custom filter from leaking into the AND chain", () => {
        const filter = bigqueryFilter<Customer>().def({
            name: { kind: "eq" },
            vip: (): BigQueryFilterResult => ({
                sql: "tier = 'gold' OR tier = 'platinum'",
                params: {},
            }),
        });

        expect(filter({ vip: true, name: "Bob" })).toEqual({
            sql: "`name` = @name AND (tier = 'gold' OR tier = 'platinum')",
            params: { name: "Bob" },
        });
    });

    it("wraps a lone custom filter so callers can append more conditions", () => {
        const filter = bigqueryFilter<Customer>().def({
            vip: (): BigQueryFilterResult => ({
                sql: "tier = 'gold' OR tier = 'platinum'",
                params: {},
            }),
        });

        expect(filter({ vip: true }).sql).toBe(
            "(tier = 'gold' OR tier = 'platinum')",
        );
    });
});

describe("Column names are quoted", () => {
    interface Row {
        order: number;
        group: string;
        user: { select: string };
    }

    it("quotes reserved words", () => {
        const filter = bigqueryFilter<Row>().def({
            order: { kind: "gt" },
            group: { kind: "eq" },
        });

        expect(filter({ order: 1, group: "a" })).toEqual({
            sql: "`order` > @order AND `group` = @group",
            params: { order: 1, group: "a" },
        });
    });

    it("quotes each segment of a nested path", () => {
        const filter = bigqueryFilter<Row>().def({
            userSelect: { kind: "isNull", field: "user.select" },
        });

        expect(filter({ userSelect: true }).sql).toBe(
            "`user`.`select` IS NULL",
        );
    });

    it("quotes columns inside boolean filters", () => {
        const filter = bigqueryFilter<Row>().def({
            either: {
                kind: "or",
                conditions: [
                    { kind: "eq", field: "group" },
                    { kind: "eq", field: "user.select" },
                ],
            },
        });

        expect(filter({ either: "x" }).sql).toBe(
            "(`group` = @either_0 OR `user`.`select` = @either_1)",
        );
    });

    it("escapes backticks and backslashes inside a name", () => {
        const filter = bigqueryFilter<Record<string, string>>().def({
            weird: { kind: "eq", field: "a`b\\c" },
        });

        expect(filter({ weird: "x" }).sql).toBe("`a\\`b\\\\c` = @weird");
    });
});

describe("Param names never collide", () => {
    interface Row {
        a: { b: string };
        a_b: string;
        x: number;
        x_0: number;
        name: string;
    }

    it("gives `a.b` and `a_b` distinct params", () => {
        const filter = bigqueryFilter<Row>().def({
            "a.b": { kind: "eq" },
            a_b: { kind: "eq" },
        });

        expect(filter({ "a.b": "dotted", a_b: "underscored" })).toEqual({
            sql: "`a`.`b` = @a_b AND `a_b` = @a_b_2",
            params: { a_b: "dotted", a_b_2: "underscored" },
        });
    });

    it("keeps boolean sub-params apart from a filter named like them", () => {
        const filter = bigqueryFilter<Row>().def({
            x: {
                kind: "and",
                conditions: [
                    { kind: "gte", field: "x" },
                    { kind: "lte", field: "x" },
                ],
            },
            x_0: { kind: "eq" },
        });

        expect(filter({ x: 5, x_0: 99 })).toEqual({
            sql: "(`x` >= @x_0 AND `x` <= @x_1) AND `x_0` = @x_0_2",
            params: { x_0: 5, x_1: 5, x_0_2: 99 },
        });
    });

    it("treats param names case-insensitively, like BigQuery", () => {
        const filter = bigqueryFilter<Row>().def({
            name: { kind: "eq" },
            NAME: { kind: "neq", field: "name" },
        });

        expect(filter({ name: "a", NAME: "b" })).toEqual({
            sql: "`name` = @name AND `name` != @NAME_2",
            params: { name: "a", NAME_2: "b" },
        });
    });

    it("turns any filter key into a valid param name", () => {
        const filter = bigqueryFilter<Row>().def({
            "first-name": { kind: "eq", field: "name" },
            "1st": { kind: "eq", field: "name" },
        });

        expect(filter({ "first-name": "a", "1st": "b" })).toEqual({
            sql: "`name` = @first_name AND `name` = @_1st",
            params: { first_name: "a", _1st: "b" },
        });
    });

    it("throws when a custom filter reuses a param name", () => {
        const filter = bigqueryFilter<Row>().def({
            name: { kind: "eq" },
            custom: (value: string): BigQueryFilterResult => ({
                sql: "LOWER(name) = @name",
                params: { name: value },
            }),
        });

        // Separately, both are fine.
        expect(filter({ name: "a" }).params).toEqual({ name: "a" });
        expect(filter({ custom: "b" }).params).toEqual({ name: "b" });

        // Together, one value would silently overwrite the other.
        expect(() => filter({ name: "a", custom: "b" })).toThrow(
            /filter "custom" uses param "@name"/,
        );
    });

    it("lets custom filters share a param with the same value", () => {
        const filter = bigqueryFilter<Row>().def({
            min: (min: number): BigQueryFilterResult => ({
                sql: "name = @tenant AND x >= @min",
                params: { tenant: "T", min },
            }),
            max: (max: number): BigQueryFilterResult => ({
                sql: "name = @tenant AND x <= @max",
                params: { tenant: "T", max },
            }),
        });

        expect(filter({ min: 1, max: 5 })).toEqual({
            sql: "(name = @tenant AND x >= @min) AND (name = @tenant AND x <= @max)",
            params: { tenant: "T", min: 1, max: 5 },
        });
    });

    it("throws when two custom filters give a param different values", () => {
        const filter = bigqueryFilter<Row>().def({
            one: (v: number): BigQueryFilterResult => ({
                sql: "x = @v",
                params: { v },
            }),
            two: (v: number): BigQueryFilterResult => ({
                sql: "x_0 = @v",
                params: { v },
            }),
        });

        expect(() => filter({ one: 1, two: 2 })).toThrow(
            /filter "two" uses param "@v"/,
        );
    });

    it("throws when custom filter params differ only by case", () => {
        const filter = bigqueryFilter<Row>().def({
            one: (v: number): BigQueryFilterResult => ({
                sql: "x = @v",
                params: { v },
            }),
            two: (v: number): BigQueryFilterResult => ({
                sql: "x_0 = @V",
                params: { V: v },
            }),
        });

        // Even with equal values, BigQuery rejects `@v` alongside `@V`.
        expect(() => filter({ one: 1, two: 1 })).toThrow(
            /filter "two" uses param "@V"/,
        );
    });
});

describe("Contains escapes LIKE wildcards", () => {
    const filter = bigqueryFilter<User>().def({
        nameContains: { kind: "contains", field: "name" },
        nameContainsI: {
            kind: "contains",
            field: "name",
            caseInsensitive: true,
        },
    });

    it.each([
        ["50%", "%50\\%%"],
        ["a_b", "%a\\_b%"],
        ["C:\\dir", "%C:\\\\dir%"],
        ["plain", "%plain%"],
    ])("escapes %j", (input, expected) => {
        expect(filter({ nameContains: input }).params).toEqual({
            nameContains: expected,
        });
        expect(filter({ nameContainsI: input }).params).toEqual({
            nameContainsI: expected,
        });
    });
});
