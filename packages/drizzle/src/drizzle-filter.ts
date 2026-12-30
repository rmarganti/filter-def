import type {
    BooleanFilter,
    ContainsFilter,
    CoreFilter,
    CoreFilterField,
    CoreFilterInput,
    PrimitiveFilter,
    Simplify,
    ValidateFilterDef,
} from "@filter-def/core";
import type { Column, InferSelectModel, SQL, Table } from "drizzle-orm";
import {
    and,
    eq,
    getTableColumns,
    gt,
    gte,
    ilike,
    inArray,
    is,
    isNotNull,
    isNull,
    like,
    lt,
    lte,
    ne,
    or,
    sql,
} from "drizzle-orm";
import { PgColumn, PgCustomColumn } from "drizzle-orm/pg-core";

// ----------------------------------------------------------------
// Entry Point
// ----------------------------------------------------------------

/**
 * Define a filter for a Drizzle table.
 *
 * ```typescript
 * import { pgTable, text, integer } from 'drizzle-orm/pg-core';
 *
 * const usersTable = pgTable('users', {
 *     id: integer('id').primaryKey(),
 *     name: text('name').notNull(),
 *     email: text('email').notNull(),
 * });
 *
 * const userFilter = drizzleFilter(usersTable).def({
 *     name: { kind: 'eq' },
 *     emailContains: { kind: 'contains', field: 'email' },
 * });
 * ```
 *
 * The resulting filter definition accepts a set of filter values and returns
 * a Drizzle SQL expression that can be passed to `.where()`.
 *
 * ```typescript
 * const where = userFilter({ name: 'John' });
 * await db.select().from(usersTable).where(where);
 * ```
 *
 * Custom filters can return SQL expressions directly:
 *
 * ```typescript
 * import { sql, eq } from 'drizzle-orm';
 *
 * const userFilter = drizzleFilter(usersTable).def({
 *     ageDivisibleBy: (divisor: number) =>
 *         sql`${usersTable.age} % ${divisor} = 0`,
 * });
 * ```
 */
export const drizzleFilter = <TTable extends Table>(table: TTable) => {
    type Entity = InferSelectModel<TTable>;
    const columns = getTableColumns(table);

    const def = <TFilterDef extends DrizzleFilterDef<Entity>>(
        filterDef: TFilterDef & ValidateFilterDef<Entity, TFilterDef>,
    ): DrizzleFilter<Simplify<DrizzleFilterDefInput<Entity, TFilterDef>>> => {
        return compileFilterDef<Entity, TFilterDef>(columns, filterDef);
    };

    return { def };
};

// ----------------------------------------------------------------
// Core Types
// ----------------------------------------------------------------

/**
 * A higher-order function that accepts a filter input (ie. `{ name: 'Bob' }`)
 * and returns a Drizzle SQL expression or undefined.
 */
export type DrizzleFilter<TFilterInput> = (
    filterInput?: TFilterInput,
) => SQL | undefined;

/**
 * The expected input for a DrizzleFilter.
 *
 * ```typescript
 * const userFilter = drizzleFilter(usersTable).def({ ... });
 * type UserFilterInput = DrizzleFilterInput<typeof userFilter>;
 * ```
 */
export type DrizzleFilterInput<T> =
    T extends DrizzleFilter<infer TInput> ? TInput : never;

/**
 * Custom filter function that returns a Drizzle SQL expression.
 * Unlike memory package which takes (entity, input), drizzle custom filters
 * take just (input).
 */
export type DrizzleCustomFilter<Input> = (input: Input) => SQL | undefined;

/**
 * A single filter field definition for Drizzle.
 */
type DrizzleFilterField<Entity> =
    | CoreFilterField<Entity>
    | DrizzleCustomFilter<any>;

// ----------------------------------------------------------------
// Filter definitions
// ----------------------------------------------------------------

/**
 * Filter definition type for Drizzle.
 * Allows core filter field definitions or custom SQL filter functions.
 */
export type DrizzleFilterDef<Entity> = Record<
    string,
    DrizzleFilterField<Entity>
>;

/**
 * Extract the input type for a DrizzleFilterDef.
 */
export type DrizzleFilterDefInput<
    Entity,
    TFilterDef extends DrizzleFilterDef<Entity>,
> = {
    [K in keyof TFilterDef]?: TFilterDef[K] extends DrizzleFilterField<Entity>
        ? DrizzleFilterFieldInput<K, Entity, TFilterDef[K]>
        : never;
};

// Helper type for filter field input
type DrizzleFilterFieldInput<K extends PropertyKey, Entity, TFilterField> =
    TFilterField extends DrizzleCustomFilter<infer Input>
        ? Input
        : TFilterField extends CoreFilter<Entity>
          ? CoreFilterInput<K, Entity, TFilterField>
          : never;

// ----------------------------------------------------------------
// Compilation
// ----------------------------------------------------------------

type ColumnsMap = Record<string, Column>;

/**
 * A compiled filter field that generates SQL for a single filter.
 */
type CompiledFilterField = (filterValue: unknown) => SQL | undefined;

/**
 * Pre-compiles a filter definition into an optimized function that returns SQL.
 */
const compileFilterDef = <Entity, TFilterDef extends DrizzleFilterDef<Entity>>(
    columns: ColumnsMap,
    filtersDef: TFilterDef,
): DrizzleFilter<DrizzleFilterDefInput<Entity, TFilterDef>> => {
    // Pre-compile all filters at definition time
    const compiledFilters: Array<{
        key: string;
        compiler: CompiledFilterField;
    }> = Object.entries(filtersDef).map(([key, filterDef]) => ({
        key,
        compiler: compileFilterField<Entity>(columns, key, filterDef),
    }));

    // Return the optimized filter function
    return (filterInput) => {
        if (!filterInput) {
            return undefined;
        }

        const conditions: SQL[] = [];

        for (let i = 0; i < compiledFilters.length; i++) {
            const { key, compiler } = compiledFilters[i];
            const filterValue = filterInput[key as keyof typeof filterInput];

            // If no filter value provided, skip this filter
            if (filterValue === undefined) {
                continue;
            }

            const condition = compiler(filterValue);
            if (condition) {
                conditions.push(condition);
            }
        }

        // Returning `undefined` lets Drizzle know there is no `where` clause to apply.
        if (conditions.length === 0) {
            return undefined;
        }

        if (conditions.length === 1) {
            return conditions[0];
        }

        return and(...conditions);
    };
};

/**
 * Pre-compiles a filter field into a function that generates SQL.
 */
const compileFilterField = <Entity>(
    columns: ColumnsMap,
    key: string,
    filterField: DrizzleFilterField<Entity> | ((input: any) => SQL | undefined),
): CompiledFilterField => {
    // Custom filter - call the function directly with input. The result is
    // wrapped, because Drizzle's `and()` doesn't wrap its operands, and an `OR`
    // inside would change the meaning of the surrounding conditions.
    if (typeof filterField === "function") {
        return (filterValue) => {
            const condition = filterField(filterValue);
            return condition ? sql`(${condition})` : undefined;
        };
    }

    switch (filterField.kind) {
        case "and":
        case "or":
            return compileBooleanFilter<Entity>(columns, filterField);

        default:
            return compilePrimitiveFilter<Entity>(columns, key, filterField);
    }
};

/**
 * Pre-compiles a boolean filter (and/or) into a function that generates SQL.
 */
const compileBooleanFilter = <Entity>(
    columns: ColumnsMap,
    filterField: BooleanFilter<Entity>,
): CompiledFilterField => {
    const compiledConditions = filterField.conditions.map((condition) =>
        compilePrimitiveFilter<Entity>(
            columns,
            condition.field as string,
            condition,
        ),
    );

    switch (filterField.kind) {
        case "and":
            return (filterValue) => {
                const conditions = compiledConditions
                    .map((compiler) => compiler(filterValue))
                    .filter((sql): sql is SQL => sql !== undefined);

                if (conditions.length === 0) return undefined;
                if (conditions.length === 1) return conditions[0];
                return and(...conditions);
            };

        case "or":
            return (filterValue) => {
                const conditions = compiledConditions
                    .map((compiler) => compiler(filterValue))
                    .filter((sql): sql is SQL => sql !== undefined);

                if (conditions.length === 0) return undefined;
                if (conditions.length === 1) return conditions[0];
                return or(...conditions);
            };
    }
};

/**
 * Pre-compiles a primitive filter into a function that generates SQL.
 */
const compilePrimitiveFilter = <Entity>(
    columns: ColumnsMap,
    key: string,
    filterField: PrimitiveFilter<Entity>,
): CompiledFilterField => {
    const fieldName = (filterField.field ?? key) as string;

    if (fieldName.includes(".")) {
        throw new Error(
            `Nested field path "${fieldName}" is not supported by drizzleFilter. ` +
                `Drizzle operates on flat table columns. Use a custom filter with ` +
                `JSON operators or joins for nested data.`,
        );
    }

    const column = columns[fieldName];

    if (!column) {
        throw new Error(
            `Column "${fieldName}" not found in table. Available columns: ${Object.keys(columns).join(", ")}`,
        );
    }

    switch (filterField.kind) {
        case "eq":
            return (filterValue) => eq(column, filterValue);

        case "neq":
            return (filterValue) => ne(column, filterValue);

        case "contains": {
            const containsFilter = filterField as ContainsFilter<Entity>;
            const operator = containsFilter.caseInsensitive ? ilike : like;
            const operand = needsTextCast(column)
                ? sql`cast(${column} as text)`
                : column;
            return (filterValue) =>
                sql`${operator(operand, containsPattern(filterValue))} escape '!'`;
        }

        case "inArray":
            return (filterValue) => inArray(column, filterValue as unknown[]);

        case "isNull":
            return (filterValue) =>
                filterValue ? isNull(column) : isNotNull(column);

        case "isNotNull":
            return (filterValue) =>
                filterValue ? isNotNull(column) : isNull(column);

        case "gt":
            return (filterValue) => gt(column, filterValue);

        case "gte":
            return (filterValue) => gte(column, filterValue);

        case "lt":
            return (filterValue) => lt(column, filterValue);

        case "lte":
            return (filterValue) => lte(column, filterValue);

        default:
            filterField satisfies never;
            return () => undefined;
    }
};

/**
 * Builds a `LIKE` pattern that matches the search text literally. Must be used
 * with `escape '!'`: SQLite has no default escape character, and no spelling of
 * a backslash literal is valid in Postgres, MySQL, and SQLite alike.
 */
const containsPattern = (filterValue: unknown): string =>
    `%${String(filterValue).replace(/[!%_]/g, "!$&")}%`;

/**
 * Whether a column must be cast to text before `LIKE`. Only Postgres needs it:
 * MySQL and SQLite convert the column themselves.
 *
 * Text columns are left alone, since a cast can stop Postgres using an index.
 */
const needsTextCast = (column: Column): boolean => {
    if (!is(column, PgColumn)) return false;

    const sqlType = column.getSQLType().toLowerCase();

    // Drizzle 1.0 reports an array as its element type plus `dimensions`;
    // earlier versions append `[]` to the SQL type.
    const { dimensions } = column as { dimensions?: number };
    if (dimensions || sqlType.endsWith("]")) return true;

    // A custom type can be anything, including `citext` or a domain over it,
    // where a cast would lose case-insensitive matching. Only cast the ones
    // known not to be text.
    return is(column, PgCustomColumn)
        ? PG_NON_TEXT_TYPE.test(sqlType)
        : !PG_TEXT_TYPE.test(sqlType);
};

/** The SQL types of Drizzle's own Postgres text columns. */
const PG_TEXT_TYPE = /^(text|varchar|char)(\s*\(\d+\))?$/;

/**
 * Built-in Postgres types that `LIKE` rejects, with any suffix, e.g.
 * `numeric(10, 2)` or `timestamp with time zone`.
 */
const PG_NON_TEXT_TYPE =
    /^(smallint|integer|int|int[248]|bigint|(small|big)?serial|decimal|numeric|real|double precision|float[48]?|money|bool|boolean|date|time|timetz|timestamp|timestamptz|interval|uuid|jsonb?|xml|bytea|inet|cidr|macaddr8?|bit|varbit|point|line|lseg|box|path|polygon|circle|tsvector|tsquery|(int[48]|num|ts|tstz|date)(multi)?range)(?![\w.])/;
