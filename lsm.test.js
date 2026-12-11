const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { NanoLSM } = require("./lsm");

test("NanoLSM flushes sorted SSTables, resolves tombstones, and compacts segments", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nano-lsm-"));
  const db = new NanoLSM(dir, 2);

  db.put("b", 2).put("a", 1); // SSTable 1
  db.put("a", 10).del("b"); // SSTable 2
  db.put("c", 3); // In memtable

  assert.equal(db.sstables.length, 2);
  assert.equal(db.get("a"), 10);
  assert.equal(db.get("b"), undefined);
  assert.equal(db.get("c"), 3);

  const remaining = db.compact();
  assert.equal(remaining, 2);
  assert.equal(db.sstables.length, 1);
  assert.equal(db.get("a"), 10);
  assert.equal(db.get("b"), undefined);
  assert.equal(db.get("c"), 3);

  fs.rmSync(dir, { recursive: true, force: true });
});
