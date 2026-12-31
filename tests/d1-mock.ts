import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

type BindValue = string | number | null;

class MockPreparedStatement {
  private db: DatabaseSync;
  private sql: string;
  private values: BindValue[];

  constructor(db: DatabaseSync, sql: string, values: BindValue[] = []) {
    this.db = db;
    this.sql = sql;
    this.values = values;
  }

  bind(...values: BindValue[]): MockPreparedStatement {
    return new MockPreparedStatement(this.db, this.sql, values);
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.db.prepare(this.sql);
    const row = stmt.get(...this.values) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (colName) return (row[colName] as T) ?? null;
    return { ...row } as T;
  }

  async all<T = Record<string, unknown>>(): Promise<{
    results: T[];
    success: true;
    meta: Record<string, unknown>;
  }> {
    const stmt = this.db.prepare(this.sql);
    const rows = stmt.all(...this.values) as Record<string, unknown>[];
    return {
      results: rows.map((r) => ({ ...r }) as T),
      success: true,
      meta: {},
    };
  }

  async run(): Promise<{
    success: true;
    meta: { changes: number; last_row_id: number };
  }> {
    const stmt = this.db.prepare(this.sql);
    const result = stmt.run(...this.values);
    return {
      success: true,
      meta: {
        changes: Number(result.changes),
        last_row_id: Number(result.lastInsertRowid),
      },
    };
  }
}

export function createTestD1(): { db: D1Database; close: () => void } {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  const migrationsDir = path.resolve(process.cwd(), "migrations");
  const migrations = fs
    .readdirSync(migrationsDir)
    .filter((name) => /^\d+_.+\.sql$/.test(name))
    .sort();
  const seedSql = fs.readFileSync(path.resolve(process.cwd(), "db", "seed.sql"), "utf8");

  for (const migration of migrations) {
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, migration), "utf8"));
  }
  sqlite.exec(seedSql);

  const mockD1 = {
    prepare(sql: string) {
      return new MockPreparedStatement(sqlite, sql);
    },
    async batch(statements: MockPreparedStatement[]) {
      const results = [];
      sqlite.exec("BEGIN");
      try {
        for (const stmt of statements) {
          results.push(await stmt.run());
        }
        sqlite.exec("COMMIT");
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
      return results;
    },
  } as unknown as D1Database;

  return {
    db: mockD1,
    close: () => sqlite.close(),
  };
}
