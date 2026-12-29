import { getCourses } from './api.js';
import { formatPrice } from './pricing.js';
import { setTutorLanguage } from './tutors.js';
import { openOrderForm } from './order-form.js';
import { renderPagination } from './ui.js';

const PAGE_SIZE = 5;
const LEVEL_NAMES = {
    Beginner: 'Начальный',
    Intermediate: 'Средний',
    Advanced: 'Продвинутый',
};

// в апи нет связи курса с репетитором, поэтому сам подбираю язык по id курса
const COURSE_LANGUAGES = {
    1: 'Russian',
    2: 'Spanish',
    3: 'French',
    4: 'Japanese',
    5: 'Italian',
    6: 'German',
    7: 'English',
    8: 'Chinese',
    9: 'English',
};

// на телефоне сначала прячу меню, а потом листаю к нужному блоку
const menu = document.querySelector('#mainNav');
const header = document.querySelector('.site-header');

if (menu && header) {
    header.querySelectorAll('a[href^="#"]').forEach((link) => {
        link.addEventListener('click', (event) => {
            const modified = event.ctrlKey || event.metaKey ||
                event.shiftKey || event.altKey;
            if (event.button !== 0 || modified ||
                !menu.classList.contains('show')) {
                return;
            }
            event.preventDefault();
            const href = link.getAttribute('href');
            menu.addEventListener('hidden.bs.collapse', () => {
                const target = document.getElementById(href.slice(1));
                if (target) {
                    const reduce = '(prefers-reduced-motion: reduce)';
                    const behavior = matchMedia(reduce).matches
                        ? 'auto'
                        : 'smooth';
                    window.history.pushState(null, '', href);
                    target.scrollIntoView({ behavior, block: 'start' });
                }
            }, { once: true });
            const collapse = bootstrap.Collapse.getOrCreateInstance(
                menu, { toggle: false }
            );
            collapse.hide();
        });
    });
}

const els = {
    loading: document.getElementById('coursesLoading'),
    error: document.getElementById('coursesError'),
    errorMessage: document.getElementById('coursesErrorMessage'),
    retry: document.getElementById('coursesRetry'),
    content: document.getElementById('coursesContent'),
    filters: document.getElementById('coursesFilters'),
    queryInput: document.getElementById('coursesQuery'),
    levelSelect: document.getElementById('coursesLevel'),
    count: document.getElementById('coursesCount'),
    list: document.getElementById('coursesList'),
    empty: document.getElementById('coursesEmpty'),
    emptyMessage: document.getElementById('coursesEmptyMessage'),
    reset: document.getElementById('coursesReset'),
    pagination: document.getElementById('coursesPagination'),
    details: document.getElementById('courseDetails'),
    detailsTitle: document.getElementById('courseDetailsTitle'),
    detailsDescription: document.getElementById('courseDetailsDescription'),
    detailsTeacher: document.getElementById('courseDetailsTeacher'),
    detailsLevel: document.getElementById('courseDetailsLevel'),
    detailsDuration: document.getElementById('courseDetailsDuration'),
    detailsWorkload: document.getElementById('courseDetailsWorkload'),
    detailsRate: document.getElementById('courseDetailsRate'),
    apply: document.getElementById('courseApply'),
};

const state = {
    courses: [],
    query: '',
    level: '',
    page: 1,
    selectedId: null,
    loading: false,
};

// перевожу уровень на русский
function levelName(level) {
    return LEVEL_NAMES[level] || level || 'Не указан';
}

// вывожу ставку за час или пишу, что её нет
function pricePerHour(rate) {
    return typeof rate === 'number' && Number.isFinite(rate) && rate >= 0
        ? `${formatPrice(rate)}/час`
        : 'Не указана';
}

// оставляю курсы, которые подходят по названию и уровню
function getFilteredCourses() {
    const query = state.query.trim().toLowerCase();
    return state.courses.filter((course) => {
        const name = String(course.name ?? '').toLowerCase();
        const matchesName = !query || name.includes(query);
        const matchesLevel = !state.level || course.level === state.level;
        return matchesName && matchesLevel;
    });
}

// делаю одну строку курса для списка
function createCourseItem(course) {
    const selected = course.id === state.selectedId;
    const item = document.createElement('button');
    item.type = 'button';
    const itemClass = 'list-group-item list-group-item-action course-item';
    item.className = selected ? `${itemClass} is-selected` : itemClass;
    item.dataset.courseId = String(course.id);
    item.setAttribute('aria-pressed', selected ? 'true' : 'false');

    const name = document.createElement('span');
    name.className = 'd-block fw-semibold course-name';
    name.textContent = course.name || 'Курс без названия';

    const weeks = Number.isFinite(course.total_length)
        ? course.total_length
        : '—';
    const hours = Number.isFinite(course.week_length)
        ? course.week_length
        : '—';
    const details = [
        levelName(course.level),
        course.teacher || 'Преподаватель не указан',
        `${weeks} нед.`,
        `${hours} ч в неделю`,
    ];
    const meta = document.createElement('span');
    meta.className = 'd-block small text-body-secondary mt-1 course-meta';
    meta.textContent = details.join(' · ');

    item.append(name, meta);
    return item;
}

// показываю выбранный курс, если он есть
function renderCourseDetails() {
    const course = state.courses.find((item) => item.id === state.selectedId);
    if (!course) {
        els.details.hidden = true;
        return;
    }
    els.detailsTitle.textContent = course.name || 'Курс без названия';
    els.detailsDescription.textContent = course.description ||
        'Описание курса не указано.';
    els.detailsTeacher.textContent = course.teacher || 'Не указан';
    els.detailsLevel.textContent = levelName(course.level);
    const duration = Number.isFinite(course.total_length)
        ? `${course.total_length} нед.`
        : 'Не указана';
    els.detailsDuration.textContent = duration;
    const workload = Number.isFinite(course.week_length)
        ? `${course.week_length} ч в неделю`
        : 'Не указана';
    els.detailsWorkload.textContent = workload;
    els.detailsRate.textContent = pricePerHour(course.course_fee_per_hour);
    els.details.hidden = false;
}

// показываю курсы с учётом фильтров и страницы
function renderCourses() {
    const filtered = getFilteredCourses();
    const selectedGone = state.selectedId !== null &&
        !filtered.some((course) => course.id === state.selectedId);
    if (selectedGone) {
        state.selectedId = null;
        setTutorLanguage('');
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    state.page = Math.min(Math.max(state.page, 1), totalPages);

    const hasFilters = Boolean(state.query.trim() || state.level);
    els.count.textContent = hasFilters
        ? `Найдено курсов: ${filtered.length} из ${state.courses.length}`
        : `Всего курсов: ${filtered.length}`;

    if (filtered.length === 0) {
        els.list.replaceChildren();
        els.list.hidden = true;
        els.empty.hidden = false;
        const notFound = 'По запросу ничего не нашлось. ' +
            'Измените название или уровень.';
        els.emptyMessage.textContent = state.courses.length === 0
            ? 'Список курсов пока пуст.'
            : notFound;
        els.reset.hidden = state.courses.length === 0;
        renderPagination(els.pagination, 0, state.page);
        renderCourseDetails();
        return;
    }

    const start = (state.page - 1) * PAGE_SIZE;
    const visibleCourses = filtered.slice(start, start + PAGE_SIZE);
    els.list.replaceChildren(...visibleCourses.map(createCourseItem));
    els.list.hidden = false;
    els.empty.hidden = true;
    renderPagination(els.pagination, totalPages, state.page);
    renderCourseDetails();
}

// возвращаю выбранный курс или null, если ничего не выбрано
function getSelectedCourse() {
    const course = state.courses.find((item) => item.id === state.selectedId);
    return course || null;
}

// читаю фильтры и возвращаюсь на первую страницу
function updateFilters() {
    state.query = els.queryInput.value;
    state.level = els.levelSelect.value;
    state.page = 1;
    renderCourses();
}

// сбрасываю фильтры курсов
function resetFilters() {
    els.queryInput.value = '';
    els.levelSelect.value = '';
    state.query = '';
    state.level = '';
    state.page = 1;
    renderCourses();
    els.queryInput.focus();
}

// выбираю курс и подбираю под него язык репетиторов
function selectCourse(id) {
    const course = state.courses.find((item) => item.id === id);
    if (!course) {
        return;
    }
    state.selectedId = id;
    setTutorLanguage(COURSE_LANGUAGES[id] || '');
    els.list.querySelectorAll('.course-item').forEach((item) => {
        const selected = Number(item.dataset.courseId) === id;
        item.classList.toggle('is-selected', selected);
        item.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    renderCourseDetails();
}

// загружаю курсы с сервера и показываю загрузку или ошибку
async function loadCourses() {
    if (state.loading) {
        return;
    }
    state.loading = true;
    els.loading.hidden = false;
    els.error.hidden = true;
    els.content.hidden = true;

    try {
        const data = await getCourses();
        if (!Array.isArray(data)) {
            throw new Error(
                'Сервер вернул данные в неожиданном формате. ' +
                'Попробуйте ещё раз.'
            );
        }
        state.courses = data.filter(
            (course) => course && typeof course === 'object'
        );
        state.page = 1;
        const missing = state.selectedId !== null &&
            !state.courses.some((course) => course.id === state.selectedId);
        if (missing) {
            state.selectedId = null;
            setTutorLanguage('');
        }
        els.loading.hidden = true;
        els.content.hidden = false;
        renderCourses();
    } catch (error) {
        els.loading.hidden = true;
        els.content.hidden = true;
        els.error.hidden = false;
        const fallback = 'Не удалось загрузить список курсов. ' +
            'Попробуйте ещё раз.';
        els.errorMessage.textContent = error?.message || fallback;
    } finally {
        state.loading = false;
    }
}

if (els.list && els.loading) {
    els.filters.addEventListener('submit', (event) => event.preventDefault());
    els.queryInput.addEventListener('input', updateFilters);
    els.levelSelect.addEventListener('change', updateFilters);
    els.reset.addEventListener('click', resetFilters);
    els.retry.addEventListener('click', loadCourses);

    els.apply.addEventListener('click', () => {
        const course = getSelectedCourse();
        if (course) {
            openOrderForm({ kind: 'course', course });
        }
    });

    els.list.addEventListener('click', (event) => {
        const item = event.target.closest('.course-item');
        if (item) {
            selectCourse(Number(item.dataset.courseId));
        }
    });

    els.pagination.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-page]');
        if (!button) {
            return;
        }
        const page = Number(button.dataset.page);
        if (!Number.isInteger(page)) {
            return;
        }
        state.page = page;
        renderCourses();
        const activePage = els.pagination.querySelector(
            '.page-item.active .page-link'
        );
        if (activePage) {
            activePage.focus();
        }
    });

    loadCourses();
}
