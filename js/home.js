import { getCourses } from './api.js';
import { formatPrice } from './pricing.js';
import { setTutorLanguage } from './tutors.js';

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
      if (!menu.classList.contains('show') || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      const href = link.getAttribute('href');
      menu.addEventListener('hidden.bs.collapse', () => {
        const target = document.getElementById(href.slice(1));
        if (target) {
          const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
          window.history.pushState(null, '', href);
          target.scrollIntoView({ behavior, block: 'start' });
        }
      }, { once: true });
      bootstrap.Collapse.getOrCreateInstance(menu, { toggle: false }).hide();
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
  item.className = `list-group-item list-group-item-action course-item${selected ? ' is-selected' : ''}`;
  item.dataset.courseId = String(course.id);
  item.setAttribute('aria-pressed', selected ? 'true' : 'false');

  const name = document.createElement('span');
  name.className = 'd-block fw-semibold course-name';
  name.textContent = course.name || 'Курс без названия';

  const details = [
    levelName(course.level),
    course.teacher || 'Преподаватель не указан',
    `${course.total_length != null ? course.total_length : '—'} нед.`,
    `${course.week_length != null ? course.week_length : '—'} ч в неделю`,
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
  els.detailsDescription.textContent = course.description || 'Описание курса не указано.';
  els.detailsTeacher.textContent = course.teacher || 'Не указан';
  els.detailsLevel.textContent = levelName(course.level);
  els.detailsDuration.textContent = course.total_length != null ? `${course.total_length} нед.` : 'Не указана';
  els.detailsWorkload.textContent = course.week_length != null ? `${course.week_length} ч в неделю` : 'Не указана';
  els.detailsRate.textContent = pricePerHour(course.course_fee_per_hour);
  els.details.hidden = false;
}

// рисую пагинацию, если страниц больше одной
function renderPagination(totalPages) {
  els.pagination.replaceChildren();
  if (totalPages <= 1) {
    els.pagination.hidden = true;
    return;
  }

  els.pagination.hidden = false;
  const list = document.createElement('ul');
  list.className = 'pagination mb-0';

  // делаю одну кнопку для страницы
  const addPage = (label, page, { active = false, disabled = false, ariaLabel = '' } = {}) => {
    const item = document.createElement('li');
    item.className = 'page-item';
    if (active) {
      item.classList.add('active');
    }
    if (disabled) {
      item.classList.add('disabled');
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'page-link';
    button.textContent = label;
    button.disabled = disabled;
    if (ariaLabel) {
      button.setAttribute('aria-label', ariaLabel);
    }
    if (active) {
      button.setAttribute('aria-current', 'page');
    }
    if (!active && !disabled) {
      button.dataset.page = String(page);
    }
    item.append(button);
    list.append(item);
  };

  addPage('Назад', state.page - 1, { disabled: state.page === 1, ariaLabel: 'Предыдущая страница' });
  for (let page = 1; page <= totalPages; page += 1) {
    addPage(String(page), page, { active: page === state.page, ariaLabel: `Страница ${page}` });
  }
  addPage('Вперёд', state.page + 1, { disabled: state.page === totalPages, ariaLabel: 'Следующая страница' });
  els.pagination.append(list);
}

// показываю курсы с учётом фильтров и страницы
function renderCourses() {
  const filtered = getFilteredCourses();
  if (state.selectedId !== null && !filtered.some((course) => course.id === state.selectedId)) {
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
    els.emptyMessage.textContent = state.courses.length === 0
      ? 'Список курсов пока пуст.'
      : 'По вашему запросу ничего не нашлось. Измените название или уровень.';
    els.reset.hidden = state.courses.length === 0;
    renderPagination(0);
    renderCourseDetails();
    return;
  }

  const start = (state.page - 1) * PAGE_SIZE;
  const visibleCourses = filtered.slice(start, start + PAGE_SIZE);
  els.list.replaceChildren(...visibleCourses.map(createCourseItem));
  els.list.hidden = false;
  els.empty.hidden = true;
  renderPagination(totalPages);
  renderCourseDetails();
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
      throw new Error('Сервер вернул данные в неожиданном формате. Попробуйте ещё раз.');
    }
    state.courses = data.filter((course) => course && typeof course === 'object');
    state.page = 1;
    if (state.selectedId !== null && !state.courses.some((course) => course.id === state.selectedId)) {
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
    els.errorMessage.textContent = error?.message || 'Не удалось загрузить список курсов. Попробуйте ещё раз.';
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
    const activePage = els.pagination.querySelector('.page-item.active .page-link');
    if (activePage) {
      activePage.focus();
    }
  });

  loadCourses();
}
