// Query builder berbahasa sama dengan supabase-js (from/select/eq/insert/...),
// tetapi langsung ke Postgres lewat `pg`. Tujuannya: seluruh kode halaman &
// server action yang sudah ada tetap jalan TANPA ditulis ulang.
//
// Yang didukung (sesuai pemakaian di aplikasi ini):
//  - select dengan relasi bersarang: 'a, rooms(room_number, room_types(name))',
//    alias 'profiles:received_by(full_name)', hint FK 'profiles!nama_constraint(...)', '!inner'
//  - filter: eq neq gt gte lt lte like ilike is in not or filter (+ kolom relasi 'rel.kolom' untuk !inner)
//  - order, limit, range, single, maybeSingle, count exact (+ head)
//  - insert, update, delete, upsert (+ .select() setelahnya)
import { getPool } from './pool';

export type DbResult = {
  data: any;
  error: { message: string; code?: string; details?: string | null; hint?: string | null } | null;
  count: number | null;
  status: number;
  statusText: string;
};

type Fk = { constraint: string; table: string; column: string; refTable: string; refColumn: string };
let fkCache: Fk[] | null = null;

async function loadFks(): Promise<Fk[]> {
  if (fkCache) return fkCache;
  const { rows } = await getPool().query(`
    select tc.constraint_name as constraint, tc.table_name as "table", kcu.column_name as "column",
           ccu.table_name as ref_table, ccu.column_name as ref_column
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu
      on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
    join information_schema.constraint_column_usage ccu
      on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
    where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'
  `);
  fkCache = rows.map((r: any) => ({
    constraint: r.constraint, table: r.table, column: r.column, refTable: r.ref_table, refColumn: r.ref_column
  }));
  return fkCache!;
}

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
function ident(s: string): string {
  if (!IDENT.test(s)) throw new Error(`Nama kolom/tabel tidak valid: "${s}"`);
  return `"${s}"`;
}

// ---------- parser select ----------
type Col = { col: string; alias: string };
type SelectNode = { star: boolean; cols: Col[]; embeds: EmbedNode[] };
type EmbedNode = { key: string; table: string; hint?: string; inner: boolean; node: SelectNode };

function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

function parseSelect(s: string): SelectNode {
  const node: SelectNode = { star: false, cols: [], embeds: [] };
  for (const item of splitTop(s || '*')) {
    if (item === '*') { node.star = true; continue; }
    const m = /^(?:(\w+):)?(\w+)((?:![\w]+)*)(?:\(([\s\S]*)\))?$/.exec(item);
    if (!m) throw new Error(`Format select tidak dikenali: "${item}"`);
    const [, alias, name, hints, inner] = m;
    if (inner !== undefined) {
      const hintParts = hints.split('!').filter(Boolean);
      const isInner = hintParts.includes('inner');
      const hint = hintParts.find((h) => h !== 'inner' && h !== 'left');
      node.embeds.push({ key: alias || name, table: name, hint, inner: isInner, node: parseSelect(inner) });
    } else {
      node.cols.push({ col: name, alias: alias || name });
    }
  }
  return node;
}

function relation(fks: Fk[], from: string, to: string, hint?: string): { many: boolean; fk: Fk; table: string } {
  // 'received_by(...)' = nama kolom FK sebagai nama relasi (gaya PostgREST)
  const byCol = fks.find((f) => f.table === from && f.column === to);
  if (byCol) return { many: false, fk: byCol, table: byCol.refTable };
  const match = (f: Fk) => !hint || f.column === hint || f.constraint === hint;
  const m2o = fks.filter((f) => f.table === from && f.refTable === to && match(f));
  if (m2o.length) return { many: false, fk: m2o[0], table: to };
  const o2m = fks.filter((f) => f.table === to && f.refTable === from && match(f));
  if (o2m.length) return { many: true, fk: o2m[0], table: to };
  throw new Error(`Relasi antara tabel "${from}" dan "${to}" tidak ditemukan${hint ? ` (hint: ${hint})` : ''}.`);
}

function jsonExpr(node: SelectNode, a: string, table: string, fks: Fk[], depth: number): string {
  let base: string;
  if (node.star) base = `to_jsonb(${a})`;
  else {
    const pairs = node.cols.map((c) => `'${ident(c.alias).slice(1, -1)}', ${a}.${ident(c.col)}`);
    base = pairs.length ? `jsonb_build_object(${pairs.join(', ')})` : `'{}'::jsonb`;
  }
  if (node.embeds.length) {
    const pairs = node.embeds.map((e) => `'${ident(e.key).slice(1, -1)}', ${embedSql(e, a, table, fks, depth + 1)}`);
    base += ` || jsonb_build_object(${pairs.join(', ')})`;
  }
  return base;
}

function embedCond(e: EmbedNode, a: string, parentAlias: string, parentTable: string, fks: Fk[]) {
  const rel = relation(fks, parentTable, e.table, e.hint);
  const cond = rel.many
    ? `${a}.${ident(rel.fk.column)} = ${parentAlias}.${ident(rel.fk.refColumn)}`
    : `${a}.${ident(rel.fk.refColumn)} = ${parentAlias}.${ident(rel.fk.column)}`;
  return { rel, cond, table: rel.table };
}

function embedSql(e: EmbedNode, parentAlias: string, parentTable: string, fks: Fk[], depth: number): string {
  const a = `e${depth}`;
  const { rel, cond, table } = embedCond(e, a, parentAlias, parentTable, fks);
  const j = jsonExpr(e.node, a, table, fks, depth);
  return rel.many
    ? `coalesce((select jsonb_agg(${j}) from ${ident(table)} ${a} where ${cond}), '[]'::jsonb)`
    : `(select ${j} from ${ident(table)} ${a} where ${cond} limit 1)`;
}

// ---------- builder ----------
type Op = 'select' | 'insert' | 'update' | 'delete' | 'upsert';
type Cond = { col: string; make: (colExpr: string) => string };

export class QueryBuilder implements PromiseLike<DbResult> {
  private op: Op = 'select';
  private selectStr = '*';
  private returning = false;
  private countMode = false;
  private head = false;
  private conds: Cond[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private limitN: number | null = null;
  private offsetN: number | null = null;
  private mode: 'many' | 'single' | 'maybe' = 'many';
  private params: any[] = [];
  private rowsIn: Record<string, any>[] = [];
  private setValues: Record<string, any> = {};
  private conflictCols: string[] = ['id'];
  private ignoreDup = false;

  constructor(private table: string) {}

  private p(v: any): string {
    this.params.push(v);
    return `$${this.params.length}`;
  }

  // --- operasi ---
  select(cols = '*', opts?: { count?: string; head?: boolean }) {
    if (this.op === 'select') {
      this.selectStr = cols;
      if (opts?.count) this.countMode = true;
      if (opts?.head) this.head = true;
    } else {
      this.returning = true;
      this.selectStr = cols;
    }
    return this;
  }
  insert(values: any) {
    this.op = 'insert';
    this.rowsIn = Array.isArray(values) ? values : [values];
    return this;
  }
  upsert(values: any, opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = 'upsert';
    this.rowsIn = Array.isArray(values) ? values : [values];
    if (opts?.onConflict) this.conflictCols = opts.onConflict.split(',').map((s) => s.trim());
    this.ignoreDup = !!opts?.ignoreDuplicates;
    return this;
  }
  update(values: Record<string, any>) {
    this.op = 'update';
    this.setValues = values;
    return this;
  }
  delete() {
    this.op = 'delete';
    return this;
  }

  // --- filter ---
  private add(col: string, make: (c: string) => string) { this.conds.push({ col, make }); return this; }
  eq(col: string, v: any) { return v === null ? this.add(col, (c) => `${c} is null`) : this.add(col, (c) => `${c} = ${this.p(v)}`); }
  neq(col: string, v: any) { return this.add(col, (c) => `${c} <> ${this.p(v)}`); }
  gt(col: string, v: any) { return this.add(col, (c) => `${c} > ${this.p(v)}`); }
  gte(col: string, v: any) { return this.add(col, (c) => `${c} >= ${this.p(v)}`); }
  lt(col: string, v: any) { return this.add(col, (c) => `${c} < ${this.p(v)}`); }
  lte(col: string, v: any) { return this.add(col, (c) => `${c} <= ${this.p(v)}`); }
  like(col: string, v: any) { return this.add(col, (c) => `${c} like ${this.p(v)}`); }
  ilike(col: string, v: any) { return this.add(col, (c) => `${c} ilike ${this.p(v)}`); }
  is(col: string, v: null | boolean) {
    return this.add(col, (c) => `${c} is ${v === null ? 'null' : v ? 'true' : 'false'}`);
  }
  in(col: string, arr: any[]) { return this.add(col, (c) => `${c} = any(${this.p(arr)})`); }

  private opSql(c: string, op: string, v: any): string {
    switch (op) {
      case 'eq': return v === null ? `${c} is null` : `${c} = ${this.p(v)}`;
      case 'neq': return `${c} <> ${this.p(v)}`;
      case 'gt': return `${c} > ${this.p(v)}`;
      case 'gte': return `${c} >= ${this.p(v)}`;
      case 'lt': return `${c} < ${this.p(v)}`;
      case 'lte': return `${c} <= ${this.p(v)}`;
      case 'like': return `${c} like ${this.p(v)}`;
      case 'ilike': return `${c} ilike ${this.p(v)}`;
      case 'is': return `${c} is ${v === null || v === 'null' ? 'null' : String(v) === 'true' ? 'true' : 'false'}`;
      case 'in': return `${c} = any(${this.p(Array.isArray(v) ? v : String(v).replace(/^\(|\)$/g, '').split(','))})`;
      default: throw new Error(`Operator filter tidak didukung: ${op}`);
    }
  }
  filter(col: string, op: string, v: any) { return this.add(col, (c) => this.opSql(c, op, v)); }
  not(col: string, op: string, v: any) { return this.add(col, (c) => `not (${this.opSql(c, op, v)})`); }
  or(expr: string) {
    // format PostgREST: 'kolom.op.nilai,kolom.op.nilai'
    return this.add('', () => {
      const parts = splitTop(expr).map((part) => {
        const i1 = part.indexOf('.');
        const i2 = part.indexOf('.', i1 + 1);
        if (i1 < 0 || i2 < 0) throw new Error(`Format or() tidak valid: "${part}"`);
        const col = part.slice(0, i1), op = part.slice(i1 + 1, i2), val = part.slice(i2 + 1);
        return this.opSql(`t0.${ident(col)}`, op, val);
      });
      return `(${parts.join(' or ')})`;
    });
  }

  // --- pengurutan / batas ---
  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, asc: opts?.ascending !== false });
    return this;
  }
  limit(n: number) { this.limitN = n; return this; }
  range(from: number, to: number) { this.offsetN = from; this.limitN = to - from + 1; return this; }
  single() { this.mode = 'single'; return this; }
  maybeSingle() { this.mode = 'maybe'; return this; }

  // --- eksekusi ---
  private whereSql(root: SelectNode, fks: Fk[]): string {
    if (!this.conds.length) return '';
    const parts = this.conds.map((c) => {
      if (!c.col) return c.make('');
      if (c.col.includes('.')) {
        const [embKey, colName] = c.col.split('.');
        const emb = root.embeds.find((e) => e.key === embKey || e.table === embKey);
        if (!emb) throw new Error(`Filter pada relasi "${embKey}" butuh relasi itu ada di select().`);
        const { cond, table: embTable } = embedCond(emb, 'ef', 't0', this.table, fks);
        return `exists (select 1 from ${ident(embTable)} ef where ${cond} and ${c.make(`ef.${ident(colName)}`)})`;
      }
      return c.make(`t0.${ident(c.col)}`);
    });
    return `where ${parts.join(' and ')}`;
  }

  private orderSql(): string {
    if (!this.orders.length) return '';
    return 'order by ' + this.orders.map((o) => `t0.${ident(o.col)} ${o.asc ? 'asc' : 'desc'}`).join(', ');
  }

  private limitSql(): string {
    let s = '';
    if (this.limitN !== null) s += ` limit ${Math.max(0, Math.floor(Number(this.limitN)))}`;
    if (this.offsetN !== null) s += ` offset ${Math.max(0, Math.floor(Number(this.offsetN)))}`;
    return s;
  }

  private mutationSql(): string {
    const T = ident(this.table);
    if (this.op === 'insert' || this.op === 'upsert') {
      const cols: string[] = [];
      for (const r of this.rowsIn) for (const k of Object.keys(r)) if (r[k] !== undefined && !cols.includes(k)) cols.push(k);
      if (cols.length === 0) return `insert into ${T} default values`;
      const valuesSql = this.rowsIn
        .map((r) => `(${cols.map((c) => (r[c] === undefined ? 'default' : this.p(this.val(r[c])))).join(', ')})`)
        .join(', ');
      let sql = `insert into ${T} (${cols.map(ident).join(', ')}) values ${valuesSql}`;
      if (this.op === 'upsert') {
        const updCols = cols.filter((c) => !this.conflictCols.includes(c));
        const target = this.conflictCols.map(ident).join(', ');
        sql += updCols.length && !this.ignoreDup
          ? ` on conflict (${target}) do update set ${updCols.map((c) => `${ident(c)} = excluded.${ident(c)}`).join(', ')}`
          : ` on conflict (${target}) do nothing`;
      }
      return sql;
    }
    if (this.op === 'update') {
      const keys = Object.keys(this.setValues).filter((k) => this.setValues[k] !== undefined);
      if (!keys.length) throw new Error('update() tanpa kolom yang diubah.');
      return `update ${T} as t0 set ${keys.map((k) => `${ident(k)} = ${this.p(this.val(this.setValues[k]))}`).join(', ')}`;
    }
    return `delete from ${T} as t0`;
  }

  private val(v: any) {
    // array JS -> JSON (kolom jsonb); objek biasa sudah di-JSON-kan oleh driver pg
    return Array.isArray(v) ? JSON.stringify(v) : v;
  }

  private async execute(): Promise<DbResult> {
    try {
      this.params = []; // semua parameter dibangun saat eksekusi
      const root = parseSelect(this.selectStr);
      const needsFks = root.embeds.length > 0 || this.conds.some((c) => c.col.includes('.'));
      const fks = needsFks ? await loadFks() : [];
      const pool = getPool();
      const json = jsonExpr(root, 't0', this.table, fks, 1);
      let rows: any[] = [];
      let count: number | null = null;

      if (this.op === 'select') {
        // pembuatan mutation/param harus sebelum where agar urutan $n konsisten: select tidak punya mutation
        const where = this.whereSql(root, fks);
        const inner = root.embeds.filter((e) => e.inner);
        let innerSql = '';
        if (inner.length) {
          innerSql = inner
            .map((e) => {
              const ec = embedCond(e, 'ei', 't0', this.table, fks);
              return `exists (select 1 from ${ident(ec.table)} ei where ${ec.cond})`;
            })
            .join(' and ');
          innerSql = where ? ` and ${innerSql}` : `where ${innerSql}`;
        }
        const whereFull = where + innerSql;
        if (this.countMode) {
          const c = await pool.query(`select count(*)::int as c from ${ident(this.table)} t0 ${whereFull}`, this.params);
          count = c.rows[0].c;
        }
        if (!this.head) {
          const sql = `select ${json} as row from ${ident(this.table)} t0 ${whereFull} ${this.orderSql()}${this.limitSql()}`;
          rows = (await pool.query(sql, this.params)).rows.map((r: any) => r.row);
        }
        if (this.head) return { data: null, error: null, count, status: 200, statusText: 'OK' };
      } else {
        const mutation = this.mutationSql();
        const where = this.op === 'insert' || this.op === 'upsert' ? '' : this.whereSql(root, fks);
        if (this.returning) {
          const sql = `with m as (${mutation} ${where} returning *) select ${json} as row from m t0 ${this.orderSql()}`;
          rows = (await pool.query(sql, this.params)).rows.map((r: any) => r.row);
        } else {
          await pool.query(`${mutation} ${where}`, this.params);
          return { data: null, error: null, count: null, status: 204, statusText: 'No Content' };
        }
      }

      if (this.mode === 'single') {
        if (rows.length !== 1) {
          return {
            data: null,
            error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116', details: `Hasil mengandung ${rows.length} baris`, hint: null },
            count, status: 406, statusText: 'Not Acceptable'
          };
        }
        return { data: rows[0], error: null, count, status: 200, statusText: 'OK' };
      }
      if (this.mode === 'maybe') {
        if (rows.length > 1) {
          return {
            data: null,
            error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116', details: `Hasil mengandung ${rows.length} baris`, hint: null },
            count, status: 406, statusText: 'Not Acceptable'
          };
        }
        return { data: rows[0] ?? null, error: null, count, status: 200, statusText: 'OK' };
      }
      return { data: rows, error: null, count, status: 200, statusText: 'OK' };
    } catch (e: any) {
      return {
        data: null,
        error: { message: e?.message ?? String(e), code: e?.code, details: e?.detail ?? null, hint: e?.hint ?? null },
        count: null, status: 400, statusText: 'Bad Request'
      };
    }
  }

  then<R1 = DbResult, R2 = never>(
    onfulfilled?: ((value: DbResult) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: any) => R2 | PromiseLike<R2>) | null
  ): PromiseLike<R1 | R2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}
