import { API_BASE_URL, API_KEY } from './config.js';

export class ApiError extends Error {
  constructor(message, { status = 0, details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

function serverMessage(data) {
  if (typeof data === 'string') {
    return data.trim();
  }
  if (!data || typeof data !== 'object') {
    return '';
  }
  for (const key of ['message', 'error', 'detail', 'title']) {
    if (typeof data[key] === 'string' && data[key].trim()) {
      return data[key].trim();
    }
  }
  return '';
}

function httpErrorMessage(status, data) {
  if ([400, 409, 422].includes(status)) {
    const message = serverMessage(data);
    if (message) {
      return message;
    }
    return 'Сервер отклонил запрос. Проверьте введённые данные и попробуйте ещё раз.';
  }
  if (status === 401 || status === 403) {
    return 'Не удалось подтвердить доступ к данным. Проверьте ключ API.';
  }
  if (status === 404) {
    return 'Запись не найдена. Возможно, она уже удалена.';
  }
  if (status === 429) {
    return 'Слишком много запросов. Попробуйте немного позже.';
  }
  if (status >= 500) {
    return 'Сервис временно недоступен. Попробуйте ещё раз чуть позже.';
  }
  return `Не удалось выполнить запрос (код ${status}). Попробуйте ещё раз.`;
}

function requireId(id) {
  if (!Number.isInteger(id) || id <= 0) {
    throw new RangeError('Идентификатор должен быть положительным целым числом.');
  }
  return id;
}

/**
 * Единая точка запросов к API. Ключ добавляется только к URL запроса
 * и не попадает в тексты ошибок.
 */
export async function request(path, { method = 'GET', body, signal } = {}) {
  const base = API_BASE_URL.replace(/\/+$/, '') + '/';
  const url = new URL(String(path).replace(/^\/+/, ''), base);
  url.searchParams.set('api_key', API_KEY);

  const options = {
    method,
    signal,
    headers: { Accept: 'application/json' },
  };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw error;
    }
    throw new ApiError('Не удалось связаться с сервером. Проверьте подключение к интернету и попробуйте снова.');
  }

  const text = await response.text();
  let data = null;
  if (text.trim()) {
    try {
      data = JSON.parse(text);
    } catch {
      if (response.ok) {
        throw new ApiError('Сервер вернул ответ в неожиданном формате. Попробуйте ещё раз.', {
          status: response.status,
        });
      }
    }
  }

  if (!response.ok) {
    throw new ApiError(httpErrorMessage(response.status, data), {
      status: response.status,
      details: data ?? (text.trim() || null),
    });
  }
  return data;
}

export const getCourses = ({ signal } = {}) => request('courses', { signal });

export const getTutors = ({ signal } = {}) => request('tutors', { signal });

export const getOrders = ({ signal } = {}) => request('orders', { signal });

export async function getCourse(id, { signal } = {}) {
  return request(`courses/${requireId(id)}`, { signal });
}

export async function getTutor(id, { signal } = {}) {
  return request(`tutors/${requireId(id)}`, { signal });
}

export async function getOrder(id, { signal } = {}) {
  return request(`orders/${requireId(id)}`, { signal });
}

export async function createOrder(payload, { signal } = {}) {
  return request('orders', { method: 'POST', body: payload, signal });
}

export async function updateOrder(id, payload, { signal } = {}) {
  return request(`orders/${requireId(id)}`, { method: 'PUT', body: payload, signal });
}

export async function deleteOrder(id, { signal } = {}) {
  return request(`orders/${requireId(id)}`, { method: 'DELETE', signal });
}
