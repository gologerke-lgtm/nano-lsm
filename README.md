# NanoLSM — Zero-Dependency Node.js LSM-Tree Storage Engine

A Log-Structured Merge-Tree (LSM-Tree) key-value storage engine in pure Node.js featuring bounded MemTable flushes, sorted immutable SSTables with binary search and key-range pruning, tombstone deletes, and full compaction.

## Architecture & Modules
- **LSM Storage Engine (`lsm.js`)**: Sorted MemTable buffer, immutable `.sst.json` segment writer, binary search reader with `[minKey, maxKey]` range pruning, and tombstone-purging compaction.
- **Automated Regression Suite (`lsm.test.js`)**: `node:test` verification covering multi-segment flush ordering, shadow overwrites, tombstone masking, and segment compaction.
