const fs = require("node:fs");
const path = require("node:path");

const TOMBSTONE = "__TOMBSTONE__";

class NanoLSM {
  constructor(dataDir, memtableLimit = 4) {
    this.dataDir = dataDir;
    this.memtableLimit = memtableLimit;
    this.memtable = new Map();
    this.sstables = []; // Newest first: [{ id, filePath, minKey, maxKey }]
    fs.mkdirSync(this.dataDir, { recursive: true });
    this._loadExistingTables();
  }

  _loadExistingTables() {
    const files = fs
      .readdirSync(this.dataDir)
      .filter((f) => f.endsWith(".sst.json"))
      .sort()
      .reverse();

    this.sstables = files.map((file) => {
      const filePath = path.join(this.dataDir, file);
      const entries = JSON.parse(fs.readFileSync(filePath, "utf8"));
      return {
        id: file,
        filePath,
        minKey: entries[0]?.key ?? null,
        maxKey: entries[entries.length - 1]?.key ?? null,
      };
    });
  }

  put(key, value) {
    this.memtable.set(key, value);
    if (this.memtable.size >= this.memtableLimit) {
      this.flush();
    }
    return this;
  }

  del(key) {
    return this.put(key, TOMBSTONE);
  }

  flush() {
    if (this.memtable.size === 0) return null;
    const sorted = Array.from(this.memtable.entries())
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, value]) => ({ key, value }));

    const id = `${String(Date.now()).padStart(15, "0")}-${Math.random().toString(16).slice(2, 6)}.sst.json`;
    const filePath = path.join(this.dataDir, id);
    fs.writeFileSync(filePath, JSON.stringify(sorted, null, 2), "utf8");

    this.sstables.unshift({
      id,
      filePath,
      minKey: sorted[0].key,
      maxKey: sorted[sorted.length - 1].key,
    });
    this.memtable.clear();
    return id;
  }

  get(key) {
    if (this.memtable.has(key)) {
      const val = this.memtable.get(key);
      return val === TOMBSTONE ? undefined : val;
    }

    for (const sst of this.sstables) {
      if (key < sst.minKey || key > sst.maxKey) continue;
      const entries = JSON.parse(fs.readFileSync(sst.filePath, "utf8"));
      let lo = 0;
      let hi = entries.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        if (entries[mid].key === key) {
          return entries[mid].value === TOMBSTONE ? undefined : entries[mid].value;
        }
        if (entries[mid].key < key) lo = mid + 1;
        else hi = mid - 1;
      }
    }
    return undefined;
  }

  compact() {
    this.flush();
    if (this.sstables.length <= 1) return 0;

    // Read oldest -> newest so newer entries overwrite older ones
    const merged = new Map();
    for (const sst of [...this.sstables].reverse()) {
      const entries = JSON.parse(fs.readFileSync(sst.filePath, "utf8"));
      for (const { key, value } of entries) {
        merged.set(key, value);
      }
    }

    // Drop tombstones during full compaction
    const compactedEntries = Array.from(merged.entries())
      .filter(([, value]) => value !== TOMBSTONE)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, value]) => ({ key, value }));

    const oldTables = [...this.sstables];
    this.sstables = [];

    if (compactedEntries.length > 0) {
      const id = `${String(Date.now()).padStart(15, "0")}-compacted.sst.json`;
      const filePath = path.join(this.dataDir, id);
      fs.writeFileSync(filePath, JSON.stringify(compactedEntries, null, 2), "utf8");
      this.sstables.push({
        id,
        filePath,
        minKey: compactedEntries[0].key,
        maxKey: compactedEntries[compactedEntries.length - 1].key,
      });
    }

    for (const old of oldTables) {
      if (fs.existsSync(old.filePath)) fs.unlinkSync(old.filePath);
    }
    return compactedEntries.length;
  }
}

if (require.main === module) {
  const demoDir = path.join(__dirname, ".demo-lsm");
  fs.rmSync(demoDir, { recursive: true, force: true });

  const engine = new NanoLSM(demoDir, 3);
  engine.put("user:03", "charlie").put("user:01", "alice").put("user:02", "bob"); // Flush #1
  engine.put("user:01", "alice_v2").del("user:02").put("user:04", "diana"); // Flush #2

  console.log("SSTables before compaction:", engine.sstables.length);
  console.log("Lookup user:01:", engine.get("user:01"));
  console.log("Lookup deleted user:02:", engine.get("user:02"));

  const liveKeys = engine.compact();
  console.log("SSTables after compaction:", engine.sstables.length, "| Live keys:", liveKeys);
  fs.rmSync(demoDir, { recursive: true, force: true });
}

module.exports = { NanoLSM };
