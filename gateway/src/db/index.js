/**
 * Tier 4 persistence. Two interchangeable back-ends with the same tiny API:
 *   - MongoStore: MongoDB (used when MONGO_URI is set) with the compound index
 *     {child_id: 1, recorded_at: -1} from Section 4.8.
 *   - FileStore: zero-install JSON store for laptops without MongoDB (prototype/dev).
 * Filters are plain equality objects; that is all the gateway needs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

const COLLECTIONS = ['users', 'children', 'sessions', 'consent_log', 'audit'];

const matches = (doc, filter) => Object.entries(filter).every(([k, v]) => doc[k] === v);
const clone = (d) => (d == null ? d : structuredClone(d));

function sortDocs(docs, sort) {
  if (!sort) return docs;
  const [[key, dir]] = Object.entries(sort);
  return docs.sort((a, b) => (a[key] < b[key] ? -dir : a[key] > b[key] ? dir : 0));
}

class FileCollection {
  constructor(store, name) { this.store = store; this.name = name; }
  get docs() { return this.store.data[this.name]; }
  async insertOne(doc) { this.docs.push(clone(doc)); this.store.persist(); return doc; }
  async findOne(filter) { return clone(this.docs.find((d) => matches(d, filter)) ?? null); }
  async find(filter = {}, { sort, limit } = {}) {
    let out = sortDocs(this.docs.filter((d) => matches(d, filter)).map(clone), sort);
    if (limit) out = out.slice(0, limit);
    return out;
  }
  async countDocuments(filter = {}) { return this.docs.filter((d) => matches(d, filter)).length; }
  async updateOne(filter, set) {
    const d = this.docs.find((x) => matches(x, filter));
    if (d) { Object.assign(d, clone(set)); this.store.persist(); }
    return { matchedCount: d ? 1 : 0 };
  }
  async deleteMany(filter) {
    const before = this.docs.length;
    this.store.data[this.name] = this.docs.filter((d) => !matches(d, filter));
    this.store.persist();
    return { deletedCount: before - this.docs.length };
  }
}

class FileStore {
  constructor(dir) {
    this.file = path.join(dir, 'ankur-db.json');
    fs.mkdirSync(dir, { recursive: true });
    this.data = Object.fromEntries(COLLECTIONS.map((c) => [c, []]));
    if (fs.existsSync(this.file)) Object.assign(this.data, JSON.parse(fs.readFileSync(this.file, 'utf8')));
    this.timer = null;
    this.kind = 'file';
  }
  collection(name) { return new FileCollection(this, name); }
  persist() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 50);
  }
  flush() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file); // atomic replace
  }
  async close() { clearTimeout(this.timer); this.flush(); }
}

class MongoCollection {
  constructor(col) { this.col = col; }
  async insertOne(doc) { await this.col.insertOne({ ...doc }); return doc; }
  async findOne(filter) { return this.col.findOne(filter, { projection: { _mongo: 0 } }); }
  async find(filter = {}, { sort, limit } = {}) {
    let cur = this.col.find(filter);
    if (sort) cur = cur.sort(sort);
    if (limit) cur = cur.limit(limit);
    return cur.toArray();
  }
  async countDocuments(filter = {}) { return this.col.countDocuments(filter); }
  async updateOne(filter, set) { return this.col.updateOne(filter, { $set: set }); }
  async deleteMany(filter) { return this.col.deleteMany(filter); }
}

class MongoStore {
  constructor(client, db) { this.client = client; this.db = db; this.kind = 'mongodb'; }
  collection(name) { return new MongoCollection(this.db.collection(name)); }
  async close() { await this.client.close(); }
}

let store;

export async function connect() {
  if (store) return store;
  if (config.mongoUri) {
    const { MongoClient } = await import('mongodb');
    const client = new MongoClient(config.mongoUri);
    await client.connect();
    const db = client.db(config.mongoDb);
    await db.collection('users').createIndex({ email: 1 }, { unique: true });
    await db.collection('children').createIndex({ caregiver_id: 1 });
    await db.collection('sessions').createIndex({ child_id: 1, recorded_at: -1 });
    store = new MongoStore(client, db);
  } else {
    store = new FileStore(config.dataDir);
  }
  return store;
}

export const db = (name) => {
  if (!store) throw new Error('database not connected');
  return store.collection(name);
};

export const storeKind = () => store?.kind;
export const closeDb = async () => { if (store) await store.close(); store = undefined; };
