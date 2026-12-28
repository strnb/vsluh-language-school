# Вслух — сайт языковой школы

Учебный проект по основам веб-технологий: курсы, репетиторы, оформление заявок и личный кабинет.

**Демо:** <https://strnb.github.io/vsluh-language-school/>

![Главная страница](docs/screenshots/main.png)

![Личный кабинет](docs/screenshots/account.png)

*В кабинете на скриншоте две временные заявки — после съёмки они удалены.*

## О проекте

- HTML, Bootstrap 5.3.9 через CDN, собственный `css/style.css` с тёплой палитрой, нативные JavaScript-модули и `fetch`. Сборщика и backend нет.
- Данные приходят с учебного API. Названия курсов и описания — на английском, как в API; уровни интерфейса переведены. Вместо фото репетиторов — локальная заглушка.
- Личный кабинет показывает заявки, привязанные к ключу API. Бонусная карта и реальные платежи не подключались, контакты условные.

## Запуск

Понадобятся Node.js 22+ и Live Server в VS Code или Python 3.

1. Скопируйте `.env.example` в `.env` и укажите `API_KEY` из выданного API.
2. Выполните `npm run config` — создастся `js/config.js`. `npm install` не нужен.
3. Откройте папку проекта в VS Code и нажмите **Go Live** в строке состояния. Сайт откроется на <http://127.0.0.1:5500/>. Без VS Code — `npm run serve`.

`.env` и `js/config.js` в Git не хранятся. Не открывайте страницы через `file://` — модули работают только по HTTP.

## Структура

```text
index.html, account.html       главная и личный кабинет
css/, img/                     стили и локальная графика
js/                            api.js, pricing.js, home.js, tutors.js,
                               order-form.js, account.js, ui.js
scripts/generate-config.mjs    создаёт js/config.js из .env
tests/pricing.test.mjs         пять необязательных проверок — npm test
docs/screenshots/              скриншоты для README
.github/workflows/pages.yml    публикация на GitHub Pages
```

## Публикация

Сайт обновляется через GitHub Actions при каждом push в `main`: workflow собирает `js/config.js` из секрета `API_KEY`, затем выкладывает статические файлы на GitHub Pages. Секрет задаётся в **Settings → Secrets and variables → Actions**, источник Pages — **GitHub Actions**.

После публикации ключ виден посетителям в `js/config.js` — это ограничение выданного API, не используйте его в других проектах. В прежних коммитах GitHub оставался старый `js/config.js`.

Репозиторий: <https://github.com/strnb/vsluh-language-school>
