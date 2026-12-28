// делаю js/config.js из .env или переменных окружения, чтобы ключ не лежал в гите
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = resolve(root, '.env');

// читаю .env и превращаю строки в обычный объект
function readEnvFile(path) {
  if (!existsSync(path)) {
    return {};
  }
  const values = {};
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      return;
    }
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(trimmed);
    if (!match) {
      throw new Error(`Некорректная строка ${index + 1} в .env. Ожидается ИМЯ=значение.`);
    }
    let value = match[2].trim();
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  });
  return values;
}

// вывожу ошибку и останавливаю скрипт
function fail(message) {
  console.error(`Ошибка: ${message}`);
  process.exit(1);
}

try {
  const fileEnv = readEnvFile(envPath);
  // если ключ или адрес заданы в окружении, беру их, а не .env
  const baseUrl = (process.env.API_BASE_URL ?? fileEnv.API_BASE_URL ?? '').trim().replace(/\/+$/, '');
  const apiKey = (process.env.API_KEY ?? fileEnv.API_KEY ?? '').trim();

  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    fail('API_BASE_URL должен быть корректным адресом. Скопируйте .env.example в .env и заполните его.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    fail('API_BASE_URL должен начинаться с http:// или https://.');
  }
  if (!apiKey || apiKey === 'your_api_key_here' || /\s/.test(apiKey)) {
    fail('API_KEY не заполнен. Укажите ключ из api.txt в .env или переменной окружения API_KEY.');
  }

  const output = [
    '// создан командой npm run config, руками не правлю и в гит не добавляю',
    `export const API_BASE_URL = ${JSON.stringify(baseUrl)};`,
    `export const API_KEY = ${JSON.stringify(apiKey)};`,
    '',
  ].join('\n');

  writeFileSync(resolve(root, 'js', 'config.js'), output, 'utf8');
  console.log('js/config.js создан.');
} catch (error) {
  fail(error.message);
}
