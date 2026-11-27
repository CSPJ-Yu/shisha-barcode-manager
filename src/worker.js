const actions = new Set(['list', 'lookup', 'register', 'systemCheck']);

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

function failure(error, status, headers) {
  return json({ ok: false, error }, status, headers);
}

export async function handleApi(request, env) {
  const { pathname } = new URL(request.url);
  if (pathname === '/api/scandit-license') {
    if (request.method !== 'GET') {
      return failure('GET を使用してください', 405, { Allow: 'GET' });
    }
    // This Web SDK license must be delivered to the browser.
    const licenseKey = env.SCANDIT_LICENSE_KEY?.trim();
    return licenseKey
      ? json({ ok: true, data: { licenseKey } })
      : failure('Scandit の Web SDK ライセンスキーが設定されていません', 503);
  }
  if (pathname !== '/api/barcodes') {
    return failure('API が見つかりません', 404);
  }
  if (request.method !== 'POST') {
    return failure('POST を使用してください', 405, { Allow: 'POST' });
  }
  if (env.DATABASE_ENABLED !== 'true') {
    return failure('DB 連携は停止中です', 503);
  }

  const input = await request.json().catch(() => null);
  if (!actions.has(input?.action)) {
    return failure('有効なアクションを JSON で指定してください', 400);
  }

  const secret = env.API_SHARED_SECRET || env.GAS_SHARED_SECRET;
  const target = URL.parse(env.GAS_URL || '');
  if (!secret || target?.origin !== 'https://script.google.com' ||
      !/^\/(?:macros|a\/[^/]+\/macros)\/s\/[^/]+\/exec$/.test(target.pathname)) {
    return failure('GAS_URL と API_SHARED_SECRET の設定を確認してください', 500);
  }

  try {
    let upstream = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: input.action,
        barcode: input.barcode,
        flavorId: input.flavorId,
        secret
      }),
      redirect: 'manual'
    });

    // ContentService provides the POST result at a separate, one-time URL.
    if ([301, 302, 303].includes(upstream.status)) {
      const location = URL.parse(upstream.headers.get('Location') || '', target);
      if (location?.origin !== 'https://script.googleusercontent.com' ||
          location.pathname !== '/macros/echo') {
        return failure('GAS のウェブアプリの公開設定と実行 URL を確認してください', 502);
      }
      upstream = await fetch(location, { method: 'GET', redirect: 'manual' });
    }

    if (!upstream.ok) {
      return failure('GAS との通信に失敗しました (HTTP ' + upstream.status + ')', 502);
    }

    const result = await upstream.json().catch(() => null);
    if (result?.ok === true && Object.hasOwn(result, 'data')) {
      return json({ ok: true, data: result.data });
    }
    if (result?.ok === false && typeof result.error === 'string' && result.error) {
      if (result.error === 'Unauthorized') {
        return failure('Workers と GAS の API_SHARED_SECRET が一致しているか確認してください', 502);
      }
      return failure(result.error, 400);
    }
    return failure('GAS が有効な JSON を返しませんでした。実行 URL と公開設定を確認してください', 502);
  } catch {
    return failure('GAS との通信に失敗しました', 502);
  }
}

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return handleApi(request, env);
    }
    return env.ASSETS.fetch(request);
  }
};
