import test from 'node:test';
import assert from 'node:assert/strict';
import { API_BASE_URL, API_KEY } from '../js/config.js';
import {
  ApiError,
  createOrder,
  deleteOrder,
  getCourse,
  getCourses,
  getOrder,
  getOrders,
  getTutor,
  getTutors,
  request,
  updateOrder,
} from '../js/api.js';

const originalFetch = globalThis.fetch;
const originalConsoleError = console.error;

async function withMock(responder, callback) {
  const calls = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ url: new URL(String(input)), init });
    return responder(calls.length, init);
  };
  try {
    await callback(calls);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function assertNoSecret(text) {
  assert.ok(!String(text).includes(API_KEY), 'текст ошибки или результат не должен содержать ключ');
  assert.ok(!String(text).includes('api_key='), 'текст ошибки не должен содержать URL с ключом');
}

test('GET-функции обращаются к нужным путям и возвращают JSON', async () => {
  const data = { id: 1, name: 'Пример' };
  await withMock(() => jsonResponse(data), async (calls) => {
    assert.deepEqual(await getCourses(), data);
    await getTutors();
    await getOrders();
    await getCourse(1);
    await getTutor(6);
    await getOrder(12);
    assert.deepEqual(calls.map(({ url }) => url.pathname), [
      '/exam/api/courses',
      '/exam/api/tutors',
      '/exam/api/orders',
      '/exam/api/courses/1',
      '/exam/api/tutors/6',
      '/exam/api/orders/12',
    ]);
    for (const { url, init } of calls) {
      assert.equal(url.searchParams.get('api_key'), API_KEY);
      assert.equal(init.method, 'GET');
      assert.equal(init.body, undefined);
      assert.equal(init.headers.Accept, 'application/json');
      assert.equal(init.headers['Content-Type'], undefined);
    }
  });
  assert.equal(new URL(API_BASE_URL + '/courses').pathname, '/exam/api/courses');
});

test('POST, PUT и DELETE: методы, JSON-body и заголовок Content-Type', async () => {
  const payload = { course_id: 1, tutor_id: 0, price: 10780, supplementary: true };
  await withMock((number) => jsonResponse(number === 3 ? null : { id: 42 }), async (calls) => {
    assert.deepEqual(await createOrder(payload), { id: 42 });
    assert.deepEqual(await updateOrder(42, payload), { id: 42 });
    assert.equal(await deleteOrder(42), null);
    assert.equal(calls.length, 3);
    assert.deepEqual(calls.map(({ url }) => url.pathname), [
      '/exam/api/orders',
      '/exam/api/orders/42',
      '/exam/api/orders/42',
    ]);
    assert.deepEqual(calls.map(({ init }) => init.method), ['POST', 'PUT', 'DELETE']);
    for (const call of calls.slice(0, 2)) {
      assert.equal(call.init.headers['Content-Type'], 'application/json');
      assert.equal(call.init.headers.Accept, 'application/json');
      assert.equal(call.init.body, JSON.stringify(payload));
      assert.equal(call.url.searchParams.get('api_key'), API_KEY);
    }
    assert.equal(calls[2].init.body, undefined);
    assert.equal(calls[2].url.searchParams.get('api_key'), API_KEY);
    assert.deepEqual(payload, { course_id: 1, tutor_id: 0, price: 10780, supplementary: true });
  });
});

test('DELETE с пустым телом и ответ 204 не считаются ошибкой JSON', async () => {
  await withMock(() => new Response(null, { status: 204 }), async () => {
    assert.equal(await deleteOrder(7), null);
  });
  await withMock(() => new Response('', { status: 200 }), async () => {
    assert.equal(await deleteOrder(7), null);
  });
});

test('сетевая ошибка превращается в понятный ApiError без ключа', async () => {
  await withMock(() => {
    throw new TypeError(`fetch failed for ${API_KEY}`);
  }, async () => {
    await assert.rejects(getCourses(), (error) => {
      assert.ok(error instanceof ApiError);
      assert.ok(error instanceof Error);
      assert.equal(error.name, 'ApiError');
      assert.equal(error.status, 0);
      assert.match(error.message, /связаться с сервером/i);
      assertNoSecret(error.message);
      assertNoSecret(JSON.stringify(error));
      return true;
    });
  });
});

test('отмена запроса пробрасывается как AbortError, а не как сбой сети', async () => {
  const abort = new Error('Запрос отменён');
  abort.name = 'AbortError';
  await withMock(() => {
    throw abort;
  }, async () => {
    await assert.rejects(getCourses(), (error) => error === abort);
  });
});

test('ошибки HTTP: 401/403, 404, 429, 500 и битый JSON', async () => {
  const cases = [
    [401, /подтвердить доступ/i, null],
    [403, /доступ/i, null],
    [404, /не найдена/i, null],
    [429, /позже/i, null],
    [500, /недоступен/i, null],
    [503, /недоступен/i, null],
  ];
  for (const [status, pattern] of cases) {
    await withMock(() => jsonResponse({ message: `Сервер: секрет ${API_KEY}` }, status), async () => {
      await assert.rejects(getCourse(999), (error) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, status);
        assert.match(error.message, pattern);
        assertNoSecret(error.message);
        assertNoSecret(String(error.stack));
        return true;
      });
    });
  }
  await withMock(() => new Response('<html>Ошибка</html>', { status: 502 }), async () => {
    await assert.rejects(getOrders(), (error) => {
      assert.equal(error.status, 502);
      assert.match(error.message, /недоступен/i);
      assertNoSecret(error.message);
      return true;
    });
  });
  await withMock(() => new Response('<html>Не JSON</html>', { status: 200 }), async () => {
    await assert.rejects(getCourses(), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 200);
      assert.match(error.message, /неожиданном формате/i);
      assertNoSecret(error.message);
      return true;
    });
  });
  await withMock(() => new Response('{bad json', { status: 400 }), async () => {
    await assert.rejects(createOrder({}), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 400);
      assert.match(error.message, /отклонил запрос/i);
      return true;
    });
  });
});

test('сообщение сервера для ошибки валидации используется как текст', async () => {
  const serverText = 'Поле price обязательно';
  await withMock(() => jsonResponse({ message: serverText }, 400), async () => {
    await assert.rejects(updateOrder(3, { price: null }), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 400);
      assert.equal(error.message, serverText);
      assert.deepEqual(error.details, { message: serverText });
      return true;
    });
  });
  await withMock(() => jsonResponse({ detail: 'Некорректный идентификатор' }, 422), async () => {
    await assert.rejects(createOrder({}), (error) => error.message === 'Некорректный идентификатор');
  });
});

test('некорректные id отклоняются до сетевого запроса', async () => {
  await withMock(() => {
    throw new Error('fetch не должен вызываться');
  }, async (calls) => {
    for (const bad of [0, -1, 1.5, '1', null, undefined, Number.NaN]) {
      await assert.rejects(getCourse(bad), RangeError);
      await assert.rejects(getTutor(bad), RangeError);
      await assert.rejects(getOrder(bad), RangeError);
      await assert.rejects(updateOrder(bad, {}), RangeError);
      await assert.rejects(deleteOrder(bad), RangeError);
    }
    assert.equal(calls.length, 0);
  });
});

test('request не печатает ключ и поддерживает сигнал отмены', async () => {
  const messages = [];
  console.error = (...args) => messages.push(args.join(' '));
  try {
    const controller = new AbortController();
    await withMock((_number, init) => {
      assert.equal(init.signal, controller.signal);
      return jsonResponse({ ok: true }, 201);
    }, async (calls) => {
      assert.deepEqual(await request('orders', { method: 'POST', body: {}, signal: controller.signal }), { ok: true });
      assert.equal(calls.length, 1);
    });
    await getCourses();
    assert.deepEqual(messages, []);
  } finally {
    console.error = originalConsoleError;
  }
});
