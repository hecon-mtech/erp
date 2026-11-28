import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const path = name => fileURLToPath(new URL(name, import.meta.url));
// Only these sample business records may differ. New tables must match by default.
const exampleRecords = new Set([
  'staff', 'staff_role', 'resident', 'admission', 'recognition', 'room_assignment',
  'assessment', 'assessment_answer', 'care_plan_version', 'care_plan_item', 'care_plan_evidence', 'care_plan_meal', 'meal_record', 'outing', 'consultation', 'pc_record'
]);
const reference = new DatabaseSync(':memory:');
const schema = "SELECT type, name, tbl_name, sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name";
try {
  for (const file of ['template.sql', 'training-templates.sql']) {
    reference.exec(readFileSync(path(file), 'utf8'));
  }
  const definitions = reference.prepare(schema).all();
  for (const name of ['template', 'example']) {
    const db = new DatabaseSync(path(name + '.sqlite'), { readOnly: true });
    try {
      assert.deepEqual(db.prepare(schema).all(), definitions, name + ' schema');
      for (const table of definitions.filter(row => row.type === 'table')) {
        const sql = 'SELECT * FROM "' + table.name.replaceAll('"', '""') + '"';
        const rows = reference.prepare(sql).all();
        // The template contains only common reference data. The example may also hold business records.
        if (name === 'example' && exampleRecords.has(table.name) && rows.length === 0) continue;
        const ordered = values => values.map(row => JSON.stringify(row)).sort();
        assert.deepEqual(ordered(db.prepare(sql).all()), ordered(rows), name + '.' + table.name);
      }
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [], name + ' foreign keys');
    } finally {
      db.close();
    }
  }
  console.log('SQLite schemas and shared reference data match.');
} finally {
  reference.close();
}
