const fs = require('fs');
const net = require('net');
const path = require('path');
const { BSON, EJSON, Long, ObjectId } = require('bson');

/**
 * Lightweight pure-JS MongoDB Wire Protocol (OP_QUERY / OP_MSG) server
 * backed by persistent EJSON storage so Mongoose works locally with zero external setup.
 */
class LocalMongoWireServer {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.storeFile = path.join(dataDir, 'store.json');
    this.collections = new Map();
    this.uniqueIndexes = new Map(); // ns -> Array<Record<string, 1|-1>>
    this.server = null;
    this.nextRequestId = 1;
    this._load();
  }

  _load() {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
    if (fs.existsSync(this.storeFile)) {
      try {
        const raw = fs.readFileSync(this.storeFile, 'utf-8');
        const parsed = EJSON.parse(raw);
        for (const [col, docs] of Object.entries(parsed.collections || {})) {
          this.collections.set(col, docs);
        }
        for (const [col, idxs] of Object.entries(parsed.uniqueIndexes || {})) {
          this.uniqueIndexes.set(col, idxs);
        }
      } catch {
        // Start clean if file is corrupt
      }
    }
  }

  _save() {
    const obj = {
      collections: Object.fromEntries(this.collections.entries()),
      uniqueIndexes: Object.fromEntries(this.uniqueIndexes.entries()),
    };
    fs.writeFileSync(this.storeFile, EJSON.stringify(obj, { relaxed: false }), 'utf-8');
  }

  _getCol(name) {
    if (!this.collections.has(name)) {
      this.collections.set(name, []);
    }
    return this.collections.get(name);
  }

  _valuesEqual(a, b) {
    if (a === b) return true;
    if (a == null || b == null) return false;
    if (a instanceof ObjectId && b instanceof ObjectId) return a.equals(b);
    if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
    if (typeof a === 'object' && typeof b === 'object') {
      return String(a) === String(b);
    }
    return false;
  }

  _getField(doc, dotPath) {
    const parts = dotPath.split('.');
    let cur = doc;
    for (const part of parts) {
      if (cur == null) return undefined;
      cur = cur[part];
    }
    return cur;
  }

  _setField(doc, dotPath, value) {
    const parts = dotPath.split('.');
    let cur = doc;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const part = parts[i];
      if (cur[part] == null || typeof cur[part] !== 'object') {
        cur[part] = {};
      }
      cur = cur[part];
    }
    cur[parts[parts.length - 1]] = value;
  }

  _matchesCondition(val, cond) {
    if (cond instanceof RegExp) {
      return typeof val === 'string' && cond.test(val);
    }
    if (cond && typeof cond === 'object' && cond._bsontype === 'BSONRegExp') {
      const re = new RegExp(cond.pattern, cond.options);
      return typeof val === 'string' && re.test(val);
    }
    if (cond && typeof cond === 'object' && !(cond instanceof ObjectId) && !(cond instanceof Date) && !Array.isArray(cond)) {
      const ops = Object.keys(cond);
      if (ops.some((k) => k.startsWith('$'))) {
        for (const op of ops) {
          const target = cond[op];
          if (op === '$eq' && !this._valuesEqual(val, target)) return false;
          if (op === '$ne' && this._valuesEqual(val, target)) return false;
          if (op === '$in') {
            const arr = Array.isArray(val) ? val : [val];
            if (!arr.some((v) => target.some((t) => this._valuesEqual(v, t)))) return false;
          }
          if (op === '$nin') {
            const arr = Array.isArray(val) ? val : [val];
            if (arr.some((v) => target.some((t) => this._valuesEqual(v, t)))) return false;
          }
          if (op === '$gt' && !(val > target)) return false;
          if (op === '$gte' && !(val >= target)) return false;
          if (op === '$lt' && !(val < target)) return false;
          if (op === '$lte' && !(val <= target)) return false;
          if (op === '$exists' && Boolean(val !== undefined) !== Boolean(target)) return false;
          if (op === '$regex') {
            const re = target instanceof RegExp ? target : new RegExp(target, cond.$options || '');
            if (typeof val !== 'string' || !re.test(val)) return false;
          }
        }
        return true;
      }
    }
    if (Array.isArray(val)) {
      return val.some((item) => this._valuesEqual(item, cond));
    }
    return this._valuesEqual(val, cond);
  }

  _matchesFilter(doc, filter = {}) {
    for (const [key, val] of Object.entries(filter)) {
      if (key === '$and') {
        if (!val.every((sub) => this._matchesFilter(doc, sub))) return false;
      } else if (key === '$or') {
        if (!val.some((sub) => this._matchesFilter(doc, sub))) return false;
      } else if (key === '$nor') {
        if (val.some((sub) => this._matchesFilter(doc, sub))) return false;
      } else {
        const docVal = this._getField(doc, key);
        if (!this._matchesCondition(docVal, val)) return false;
      }
    }
    return true;
  }

  _projectDoc(doc, projection) {
    if (!projection || !Object.keys(projection).length) return doc;
    const keys = Object.keys(projection);
    const isInclusion = keys.some((k) => k !== '_id' && projection[k]);
    const out = {};
    if (isInclusion) {
      if (projection._id !== 0) out._id = doc._id;
      for (const k of keys) {
        if (projection[k]) out[k] = doc[k];
      }
      return out;
    }
    Object.assign(out, doc);
    for (const k of keys) {
      if (projection[k] === 0) delete out[k];
    }
    return out;
  }

  _sortDocs(docs, sortSpec) {
    if (!sortSpec || !Object.keys(sortSpec).length) return docs;
    const entries = Object.entries(sortSpec);
    return [...docs].sort((a, b) => {
      for (const [field, dir] of entries) {
        const av = this._getField(a, field);
        const bv = this._getField(b, field);
        if (av === bv) continue;
        if (av == null) return -1 * dir;
        if (bv == null) return 1 * dir;
        if (av < bv) return -1 * dir;
        if (av > bv) return 1 * dir;
      }
      return 0;
    });
  }

  _handleCommand(cmd) {
    if (cmd.hello || cmd.ismaster || cmd.isMaster) {
      return {
        ok: 1,
        isWritablePrimary: true,
        ismaster: true,
        maxBsonObjectSize: 16777216,
        maxMessageSizeBytes: 48000000,
        maxWriteBatchSize: 100000,
        localTime: new Date(),
        minWireVersion: 0,
        maxWireVersion: 21,
        readOnly: false,
      };
    }

    if (cmd.ping || cmd.endSessions || cmd.saslContinue) {
      return { ok: 1 };
    }

    if (cmd.buildInfo || cmd.buildinfo) {
      return { ok: 1, version: '7.0.0', versionArray: [7, 0, 0, 0] };
    }

    if (cmd.listCollections) {
      const batch = [...this.collections.keys()].map((name) => ({ name, type: 'collection' }));
      return { ok: 1, cursor: { id: Long.fromNumber(0), ns: `${cmd.$db}.$cmd`, firstBatch: batch } };
    }

    if (cmd.createIndexes) {
      const colName = cmd.createIndexes;
      const list = this.uniqueIndexes.get(colName) || [];
      for (const idx of cmd.indexes || []) {
        if (idx.unique) {
          list.push(idx.key);
        }
      }
      this.uniqueIndexes.set(colName, list);
      this._save();
      return { ok: 1, createdCollectionAutomatically: true, numIndexesBefore: 1, numIndexesAfter: list.length + 1 };
    }

    if (cmd.drop) {
      this.collections.set(cmd.drop, []);
      this._save();
      return { ok: 1, ns: `${cmd.$db}.${cmd.drop}` };
    }

    if (cmd.insert) {
      const colName = cmd.insert;
      const docs = this._getCol(colName);
      const toInsert = cmd.documents || [];
      const uIndexes = this.uniqueIndexes.get(colName) || [];
      let inserted = 0;
      const writeErrors = [];

      for (let i = 0; i < toInsert.length; i += 1) {
        const doc = { ...toInsert[i] };
        if (!doc._id) doc._id = new ObjectId();

        let dupField = null;
        for (const keySpec of uIndexes) {
          const fields = Object.keys(keySpec);
          const conflict = docs.some((existing) =>
            fields.every((f) => this._valuesEqual(this._getField(existing, f), this._getField(doc, f)))
          );
          if (conflict) {
            dupField = fields.join(', ');
            break;
          }
        }

        if (dupField) {
          writeErrors.push({
            index: i,
            code: 11000,
            errmsg: `E11000 duplicate key error collection: ${colName} index: ${dupField}`,
          });
          if (cmd.ordered !== false) break;
        } else {
          docs.push(doc);
          inserted += 1;
        }
      }

      this._save();
      const res = { ok: 1, n: inserted };
      if (writeErrors.length) res.writeErrors = writeErrors;
      return res;
    }

    if (cmd.find) {
      const colName = cmd.find;
      let docs = this._getCol(colName).filter((d) => this._matchesFilter(d, cmd.filter || {}));
      if (cmd.sort) docs = this._sortDocs(docs, cmd.sort);
      if (cmd.skip) docs = docs.slice(cmd.skip);
      if (cmd.limit && cmd.limit > 0) docs = docs.slice(0, cmd.limit);
      docs = docs.map((d) => this._projectDoc(d, cmd.projection));
      return {
        ok: 1,
        cursor: {
          id: Long.fromNumber(0),
          ns: `${cmd.$db || 'ai_study_platform'}.${colName}`,
          firstBatch: docs,
        },
      };
    }

    if (cmd.update) {
      const colName = cmd.update;
      const docs = this._getCol(colName);
      let matched = 0;
      let modified = 0;

      for (const spec of cmd.updates || []) {
        const targets = docs.filter((d) => this._matchesFilter(d, spec.q || {}));
        const selected = spec.multi ? targets : targets.slice(0, 1);

        if (selected.length === 0 && spec.upsert) {
          const newDoc = { _id: new ObjectId(), ...(spec.q || {}), ...(spec.u?.$set || {}) };
          docs.push(newDoc);
          matched += 1;
          modified += 1;
          continue;
        }

        for (const doc of selected) {
          matched += 1;
          if (spec.u && (spec.u.$set || spec.u.$unset || spec.u.$inc)) {
            if (spec.u.$set) {
              for (const [k, v] of Object.entries(spec.u.$set)) this._setField(doc, k, v);
            }
            if (spec.u.$unset) {
              for (const k of Object.keys(spec.u.$unset)) delete doc[k];
            }
            if (spec.u.$inc) {
              for (const [k, v] of Object.entries(spec.u.$inc)) {
                const current = Number(this._getField(doc, k) || 0);
                this._setField(doc, k, current + v);
              }
            }
          } else if (spec.u) {
            const keepId = doc._id;
            for (const k of Object.keys(doc)) delete doc[k];
            Object.assign(doc, spec.u, { _id: spec.u._id || keepId });
          }
          modified += 1;
        }
      }

      this._save();
      return { ok: 1, n: matched, nModified: modified };
    }

    if (cmd.delete) {
      const colName = cmd.delete;
      const docs = this._getCol(colName);
      let deleted = 0;

      for (const spec of cmd.deletes || []) {
        let removedForSpec = 0;
        for (let i = docs.length - 1; i >= 0; i -= 1) {
          if (this._matchesFilter(docs[i], spec.q || {})) {
            docs.splice(i, 1);
            deleted += 1;
            removedForSpec += 1;
            if (spec.limit === 1 && removedForSpec >= 1) break;
          }
        }
      }

      this._save();
      return { ok: 1, n: deleted };
    }

    if (cmd.count) {
      const colName = cmd.count;
      const count = this._getCol(colName).filter((d) => this._matchesFilter(d, cmd.query || {})).length;
      return { ok: 1, n: count };
    }

    if (cmd.aggregate) {
      const colName = cmd.aggregate;
      let docs = [...this._getCol(colName)];

      for (const stage of cmd.pipeline || []) {
        if (stage.$match) {
          docs = docs.filter((d) => this._matchesFilter(d, stage.$match));
        } else if (stage.$group) {
          const groupSpec = stage.$group;
          const idExpr = groupSpec._id;
          const groups = new Map();

          for (const doc of docs) {
            const keyVal =
              typeof idExpr === 'string' && idExpr.startsWith('$')
                ? this._getField(doc, idExpr.slice(1))
                : idExpr;
            const mapKey = String(keyVal);

            if (!groups.has(mapKey)) {
              const init = { _id: keyVal };
              for (const [outField, acc] of Object.entries(groupSpec)) {
                if (outField !== '_id') init[outField] = 0;
              }
              groups.set(mapKey, init);
            }

            const entry = groups.get(mapKey);
            for (const [outField, acc] of Object.entries(groupSpec)) {
              if (outField === '_id') continue;
              if (acc && acc.$sum !== undefined) {
                const inc =
                  typeof acc.$sum === 'string' && acc.$sum.startsWith('$')
                    ? Number(this._getField(doc, acc.$sum.slice(1)) || 0)
                    : Number(acc.$sum);
                entry[outField] += inc;
              }
            }
          }
          docs = [...groups.values()];
        } else if (stage.$sort) {
          docs = this._sortDocs(docs, stage.$sort);
        } else if (stage.$limit) {
          docs = docs.slice(0, stage.$limit);
        }
      }

      return {
        ok: 1,
        cursor: {
          id: Long.fromNumber(0),
          ns: `${cmd.$db || 'ai_study_platform'}.${colName}`,
          firstBatch: docs,
        },
      };
    }

    return { ok: 1 };
  }

  _readCString(buf, offset) {
    const end = buf.indexOf(0, offset);
    return { str: buf.toString('utf8', offset, end), nextOffset: end + 1 };
  }

  _buildOpReply(requestId, doc) {
    const body = BSON.serialize(doc);
    const totalLen = 16 + 20 + body.length;
    const out = Buffer.allocUnsafe(totalLen);
    out.writeInt32LE(totalLen, 0);
    out.writeInt32LE(this.nextRequestId++, 4);
    out.writeInt32LE(requestId, 8);
    out.writeInt32LE(1, 12); // OP_REPLY
    out.writeInt32LE(8, 16); // AwaitCapable
    out.writeBigInt64LE(0n, 20);
    out.writeInt32LE(0, 28);
    out.writeInt32LE(1, 32);
    body.copy(out, 36);
    return out;
  }

  _buildOpMsgReply(requestId, doc) {
    const body = BSON.serialize(doc);
    const totalLen = 16 + 4 + 1 + body.length;
    const out = Buffer.allocUnsafe(totalLen);
    out.writeInt32LE(totalLen, 0);
    out.writeInt32LE(this.nextRequestId++, 4);
    out.writeInt32LE(requestId, 8);
    out.writeInt32LE(2013, 12); // OP_MSG
    out.writeUInt32LE(0, 16); // flagBits
    out.writeUInt8(0, 20); // section kind 0
    body.copy(out, 21);
    return out;
  }

  _processPacket(buf, socket) {
    const requestId = buf.readInt32LE(4);
    const opCode = buf.readInt32LE(12);

    if (opCode === 2004) {
      // Legacy OP_QUERY handshake
      let offset = 20;
      offset = this._readCString(buf, offset).nextOffset;
      offset += 8; // numberToSkip + numberToReturn
      const docLen = buf.readInt32LE(offset);
      const queryDoc = BSON.deserialize(buf.subarray(offset, offset + docLen));
      const reply = this._handleCommand(queryDoc);
      socket.write(this._buildOpReply(requestId, reply));
      return;
    }

    if (opCode === 2013) {
      let offset = 20;
      let cmdDoc = null;

      while (offset < buf.length) {
        const kind = buf.readUInt8(offset);
        offset += 1;
        if (kind === 0) {
          const docLen = buf.readInt32LE(offset);
          cmdDoc = BSON.deserialize(buf.subarray(offset, offset + docLen));
          offset += docLen;
        } else if (kind === 1) {
          const seqLen = buf.readInt32LE(offset);
          const seqEnd = offset + seqLen;
          offset += 4;
          const { str: identifier, nextOffset } = this._readCString(buf, offset);
          offset = nextOffset;
          const seqDocs = [];
          while (offset < seqEnd) {
            const docLen = buf.readInt32LE(offset);
            seqDocs.push(BSON.deserialize(buf.subarray(offset, offset + docLen)));
            offset += docLen;
          }
          if (cmdDoc) cmdDoc[identifier] = seqDocs;
        } else {
          break;
        }
      }

      const reply = this._handleCommand(cmdDoc || {});
      socket.write(this._buildOpMsgReply(requestId, reply));
    }
  }

  start() {
    return new Promise((resolve, reject) => {
      this.server = net.createServer((socket) => {
        socket.on('error', () => {});
        let buffer = Buffer.alloc(0);
        socket.on('data', (chunk) => {
          buffer = Buffer.concat([buffer, chunk]);
          while (buffer.length >= 4) {
            const msgLen = buffer.readInt32LE(0);
            if (buffer.length < msgLen) break;
            const packet = buffer.subarray(0, msgLen);
            buffer = buffer.subarray(msgLen);
            try {
              this._processPacket(packet, socket);
            } catch (err) {
              console.error('[LocalMongoWire] Packet error:', err);
            }
          }
        });
      });

      this.server.on('error', reject);
      this.server.listen(0, '127.0.0.1', () => {
        const addr = this.server.address();
        resolve(`mongodb://127.0.0.1:${addr.port}/ai_study_platform`);
      });
    });
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.server) return resolve();
      this.server.close(() => resolve());
    });
  }
}

module.exports = { LocalMongoWireServer };
