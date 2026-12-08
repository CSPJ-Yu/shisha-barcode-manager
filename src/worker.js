// OakBar フレーバー在庫 API (Cloudflare Workers + D1)
//
// GET  /api/items                 在庫一覧
// GET  /api/logs?limit=50         入出庫の履歴(新しい順)
// POST /api/items                 新規登録 {jan, brand, name, stock, type}
// POST /api/items/:id/move        使用・入荷 {kind: "in"|"out", qty}
// POST /api/items/:id/edit        在庫数の直接修正・種類変更・JAN紐付け {stock?, type?, jan?}

const TYPES = {
  '1':  { category: 'shisha', kind: 'nic', order: 900 },
  '0':  { category: 'shisha', kind: 'non', order: 1900 },
  dark: { category: 'shisha', kind: 'dark', order: 1500 },
  sup:  { category: 'supply', kind: 'sup', order: 2900 }
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}
const ok = data => json({ ok: true, data });
const fail = (error, status = 400) => json({ ok: false, error }, status);

const normJan = s => String(s ?? '').replace(/[^0-9]/g, '');
const toInt = v => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? n : NaN; };
const clean = (s, max = 120) => String(s ?? '').trim().slice(0, max);

function rowToItem(r) {
  return {
    id: r.id, store: r.store, category: r.category, kind: r.kind, jan: r.jan,
    brand: r.brand, name: r.name, stock: r.stock, order: r.sort_order, updatedAt: r.updated_at
  };
}

async function readBody(request) {
  const body = await request.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
}

async function getItem(env, id) {
  return env.DB.prepare('SELECT * FROM items WHERE id = ?').bind(id).first();
}

async function listItems(env) {
  const { results } = await env.DB.prepare('SELECT * FROM items ORDER BY sort_order, brand, name').all();
  return ok(results.map(rowToItem));
}

async function listLogs(env, url) {
  const limit = Math.min(Math.max(toInt(url.searchParams.get('limit')) || 50, 1), 200);
  const { results } = await env.DB.prepare(
    'SELECT * FROM logs ORDER BY at DESC, id DESC LIMIT ?'
  ).bind(limit).all();
  return ok(results.map(r => ({
    id: r.id, itemId: r.item_id, jan: r.jan, brand: r.brand, name: r.name,
    kind: r.kind, delta: r.delta, stockAfter: r.stock_after, at: r.at
  })));
}

async function createItem(env, body) {
  const jan = normJan(body.jan);
  const name = clean(body.name);
  const stock = toInt(body.stock ?? 0);
  const type = TYPES[body.type] ? body.type : '1';
  if (!/^\d{8,14}$/.test(jan)) return fail('JANコードは8〜14桁の数字です');
  if (!name) return fail('商品名を入力してください');
  if (!(stock >= 0)) return fail('在庫数は0以上の数字です');
  const dup = await env.DB.prepare('SELECT id, brand, name FROM items WHERE jan = ? OR id = ?').bind(jan, jan).first();
  if (dup) return fail('このJANは登録済みです(' + [dup.brand, dup.name].filter(Boolean).join(' ') + ')', 409);
  const t = TYPES[type], now = Date.now();
  await env.DB.prepare(
    'INSERT INTO items (id, store, category, kind, jan, brand, name, stock, sort_order, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(jan, 'OakBar', t.category, t.kind, jan, clean(body.brand), name, stock, t.order, now).run();
  return ok(rowToItem(await getItem(env, jan)));
}

async function moveStock(env, id, body) {
  const qty = toInt(body.qty);
  const kind = body.kind;
  if (kind !== 'in' && kind !== 'out') return fail('kind は in か out です');
  if (!(qty > 0) || qty > 999) return fail('1以上の個数を入力してください');
  const delta = kind === 'out' ? -qty : qty;
  const now = Date.now();
  // 在庫がマイナスにならないときだけ更新する(同時に押されても数がずれない)
  const updated = await env.DB.prepare(
    'UPDATE items SET stock = stock + ?1, updated_at = ?2 WHERE id = ?3 AND stock + ?1 >= 0 RETURNING *'
  ).bind(delta, now, id).first();
  if (!updated) {
    const cur = await getItem(env, id);
    if (!cur) return fail('商品が見つかりません', 404);
    return fail('在庫が足りません(今 ' + cur.stock + ' 個)', 409);
  }
  await env.DB.prepare(
    'INSERT INTO logs (item_id, jan, brand, name, store, kind, delta, stock_after, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(id, updated.jan, updated.brand, updated.name, updated.store, kind, delta, updated.stock, now).run();
  return ok(rowToItem(updated));
}

async function editItem(env, id, body) {
  const cur = await getItem(env, id);
  if (!cur) return fail('商品が見つかりません', 404);
  const sets = [], binds = [];
  let stockAfter = cur.stock;
  if (body.stock !== undefined) {
    const s = toInt(body.stock);
    if (!(s >= 0)) return fail('在庫数は0以上の数字です');
    sets.push('stock = ?'); binds.push(s); stockAfter = s;
  }
  if (body.type !== undefined) {
    const t = TYPES[body.type];
    if (!t) return fail('種類が正しくありません');
    sets.push('category = ?', 'kind = ?'); binds.push(t.category, t.kind);
  }
  if (body.jan !== undefined) {
    const jan = normJan(body.jan);
    if (!/^\d{8,14}$/.test(jan)) return fail('JANコードは8〜14桁の数字です');
    const dup = await env.DB.prepare('SELECT id FROM items WHERE (jan = ? OR id = ?) AND id != ?').bind(jan, jan, id).first();
    if (dup) return fail('このJANは別の商品に登録済みです', 409);
    sets.push('jan = ?'); binds.push(jan);
  }
  if (!sets.length) return ok(rowToItem(cur));
  const now = Date.now();
  sets.push('updated_at = ?'); binds.push(now);
  const updated = await env.DB.prepare('UPDATE items SET ' + sets.join(', ') + ' WHERE id = ? RETURNING *')
    .bind(...binds, id).first();
  const delta = stockAfter - cur.stock;
  if (delta !== 0) {
    await env.DB.prepare(
      'INSERT INTO logs (item_id, jan, brand, name, store, kind, delta, stock_after, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(id, updated.jan, updated.brand, updated.name, updated.store, 'adjust', delta, updated.stock, now).run();
  }
  return ok(rowToItem(updated));
}

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  try {
    if (parts[0] === 'items' && parts.length === 1) {
      if (request.method === 'GET') return listItems(env);
      if (request.method === 'POST') {
        const body = await readBody(request);
        return body ? createItem(env, body) : fail('JSON を送ってください');
      }
      return fail('使えないメソッドです', 405);
    }
    if (parts[0] === 'items' && parts.length === 3 && request.method === 'POST') {
      const body = await readBody(request);
      if (!body) return fail('JSON を送ってください');
      if (parts[2] === 'move') return moveStock(env, parts[1], body);
      if (parts[2] === 'edit') return editItem(env, parts[1], body);
    }
    if (parts[0] === 'logs' && parts.length === 1 && request.method === 'GET') return listLogs(env, url);
    return fail('API が見つかりません', 404);
  } catch (err) {
    console.error(err);
    return fail('サーバーでエラーが起きました', 500);
  }
}

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) return handleApi(request, env);
    return env.ASSETS.fetch(request);
  }
};
