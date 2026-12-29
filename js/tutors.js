import { getTutors } from './api.js';
import { formatPrice } from './pricing.js';
import { openOrderForm } from './order-form.js';

const LEVEL_NAMES = {
    Beginner: 'Начальный',
    Intermediate: 'Средний',
    Advanced: 'Продвинутый',
};

const LANGUAGE_NAMES = {
    English: 'английский',
    Russian: 'русский',
    Spanish: 'испанский',
    French: 'французский',
    German: 'немецкий',
    Italian: 'итальянский',
    Japanese: 'японский',
    Chinese: 'китайский',
};

const els = {
    loading: document.getElementById('tutorsLoading'),
    error: document.getElementById('tutorsError'),
    errorMessage: document.getElementById('tutorsErrorMessage'),
    retry: document.getElementById('tutorsRetry'),
    content: document.getElementById('tutorsContent'),
    filters: document.getElementById('tutorsFilters'),
    languageSelect: document.getElementById('tutorsLanguage'),
    levelSelect: document.getElementById('tutorsLevel'),
    experienceInput: document.getElementById('tutorsExperience'),
    count: document.getElementById('tutorsCount'),
    tableWrap: document.getElementById('tutorsTableWrap'),
    body: document.getElementById('tutorsBody'),
    empty: document.getElementById('tutorsEmpty'),
    emptyMessage: document.getElementById('tutorsEmptyMessage'),
    reset: document.getElementById('tutorsReset'),
    apply: document.getElementById('tutorApply'),
};

const state = {
    tutors: [],
    language: '',
    level: '',
    minExperience: null,
    selectedId: null,
    loading: false,
};

// перевожу уровень на русский
function levelName(level) {
    return LEVEL_NAMES[level] || level || 'Не указан';
}

// собираю языки в одну строку по-русски
function languagesLabel(languages) {
    if (!Array.isArray(languages) || languages.length === 0) {
        return 'Не указаны';
    }
    const names = languages.map((language) => {
        return LANGUAGE_NAMES[language] || String(language);
    });
    const text = names.join(', ');
    return text.charAt(0).toUpperCase() + text.slice(1);
}

// пишу, сколько лет опыта, с правильным окончанием
function experienceLabel(years) {
    if (typeof years !== 'number' || !Number.isFinite(years) || years < 0) {
        return 'Не указан';
    }
    const mod10 = years % 10;
    const mod100 = years % 100;
    let word = 'лет';
    if (mod10 === 1 && mod100 !== 11) {
        word = 'год';
    } else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
        word = 'года';
    }
    return `${years} ${word}`;
}

// вывожу ставку за час или пишу, что её нет
function hourlyRate(rate) {
    return typeof rate === 'number' && Number.isFinite(rate) && rate >= 0
        ? `${formatPrice(rate)}/час`
        : 'Не указана';
}

// смотрю, что ввели в опыт: пустое поле значит без ограничения,
// а всякий мусор — ошибка
function parseMinExperience(raw) {
    const value = String(raw).trim();
    if (!value) {
        return { valid: true, value: null };
    }
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
        return { valid: false, value: null };
    }
    return { valid: true, value: Number(value) };
}

// оставляю репетиторов, которые подходят под фильтры
function getFilteredTutors() {
    return state.tutors.filter((tutor) => {
        // смотрю на языки, которые репетитор готов преподавать
        const offered = Array.isArray(tutor.languages_offered)
            ? tutor.languages_offered
            : [];
        const language = state.language;
        const level = state.level;
        const matchesLanguage = !language || offered.includes(language);
        const matchesLevel = !level || tutor.language_level === level;
        const exp = tutor.work_experience;
        const matchesExperience = state.minExperience === null ||
            (typeof exp === 'number' && exp >= state.minExperience);
        return matchesLanguage && matchesLevel && matchesExperience;
    });
}

// делаю ячейку таблицы с текстом
function makeCell(text, className = '') {
    const cell = document.createElement('td');
    cell.textContent = text;
    if (className) {
        cell.className = className;
    }
    return cell;
}

// подпись у кнопки зависит от того, выбран ли репетитор
function buttonText(selected) {
    return selected ? 'Выбран' : 'Выбрать';
}

// делаю строку таблицы для одного репетитора
function createTutorRow(tutor) {
    const selected = tutor.id === state.selectedId;
    const name = tutor.name || 'Имя не указано';
    const row = document.createElement('tr');
    row.className = `tutor-row${selected ? ' is-selected' : ''}`;
    row.dataset.tutorId = String(tutor.id);

    const nameCell = document.createElement('td');
    nameCell.className = 'fw-semibold tutor-name';
    nameCell.textContent = name;
    row.append(nameCell);
    row.append(makeCell(levelName(tutor.language_level)));
    row.append(makeCell(languagesLabel(tutor.languages_spoken)));
    row.append(makeCell(experienceLabel(tutor.work_experience), 'text-nowrap'));
    row.append(makeCell(hourlyRate(tutor.price_per_hour), 'text-nowrap'));

    const photoCell = document.createElement('td');
    const photo = document.createElement('img');
    photo.src = 'img/tutor-placeholder.svg';
    photo.alt = '';
    photo.width = 44;
    photo.height = 44;
    photo.className = 'tutor-photo';
    photoCell.append(photo);
    row.append(photoCell);

    const actionCell = document.createElement('td');
    const button = document.createElement('button');
    button.type = 'button';
    const style = selected ? 'btn-primary' : 'btn-outline-primary';
    button.className = `btn btn-sm ${style} tutor-select text-nowrap`;
    button.dataset.tutorId = String(tutor.id);
    button.dataset.tutorName = name;
    button.textContent = buttonText(selected);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    button.setAttribute('aria-label', `${buttonText(selected)} — ${name}`);
    actionCell.append(button);
    row.append(actionCell);
    return row;
}

// возвращаю выбранного репетитора, а если выбранного нет — null
function getSelectedTutor() {
    return state.tutors.find((tutor) => tutor.id === state.selectedId) || null;
}

// кнопку заявки включаю, только когда реально кто-то выбран
function updateApplyButton() {
    if (els.apply) {
        els.apply.disabled = !getSelectedTutor();
    }
}

// показываю репетиторов по фильтрам или пишу, что никого не нашлось
function renderTutors() {
    const filtered = getFilteredTutors();
    const selectedGone = state.selectedId !== null &&
        !filtered.some((tutor) => tutor.id === state.selectedId);
    if (selectedGone) {
        state.selectedId = null;
    }
    updateApplyButton();

    const hasFilters = Boolean(
        state.language || state.level || state.minExperience !== null
    );
    els.count.textContent = hasFilters
        ? `Найдено репетиторов: ${filtered.length} из ${state.tutors.length}`
        : `Всего репетиторов: ${filtered.length}`;

    if (filtered.length === 0) {
        els.body.replaceChildren();
        els.tableWrap.hidden = true;
        els.empty.hidden = false;
        if (state.tutors.length === 0) {
            els.emptyMessage.textContent = 'Список репетиторов пока пуст.';
        } else if (state.language === 'Chinese') {
            const text = 'Репетиторов по китайскому языку пока нет. ' +
                'Сбросьте фильтры или выберите другой язык.';
            els.emptyMessage.textContent = text;
        } else {
            const text = 'По выбранным критериям репетиторы не найдены. ' +
                'Измените фильтры или сбросьте их.';
            els.emptyMessage.textContent = text;
        }
        els.reset.hidden = state.tutors.length === 0;
        return;
    }

    els.body.replaceChildren(...filtered.map(createTutorRow));
    els.tableWrap.hidden = false;
    els.empty.hidden = true;
}

// включаю или убираю ошибку под полем опыта
function showExperienceError(invalid) {
    els.experienceInput.classList.toggle('is-invalid', invalid);
    if (invalid) {
        els.experienceInput.setAttribute('aria-invalid', 'true');
    } else {
        els.experienceInput.removeAttribute('aria-invalid');
    }
}

// читаю фильтры и сразу обновляю таблицу
function updateFilters() {
    state.language = els.languageSelect.value;
    state.level = els.levelSelect.value;
    const experience = parseMinExperience(els.experienceInput.value);
    showExperienceError(!experience.valid);
    state.minExperience = experience.value;
    renderTutors();
}

// очищаю фильтры репетиторов
function resetFilters() {
    els.languageSelect.value = '';
    els.levelSelect.value = '';
    els.experienceInput.value = '';
    showExperienceError(false);
    state.language = '';
    state.level = '';
    state.minExperience = null;
    renderTutors();
    els.languageSelect.focus();
}

// выбираю репетитора и подсвечиваю его строку
function selectTutor(id) {
    if (!state.tutors.some((tutor) => tutor.id === id)) {
        return;
    }
    state.selectedId = id;

    els.body.querySelectorAll('.tutor-row').forEach((row) => {
        const selected = Number(row.dataset.tutorId) === id;
        row.classList.toggle('is-selected', selected);
        const button = row.querySelector('.tutor-select');
        button.classList.toggle('btn-primary', selected);
        button.classList.toggle('btn-outline-primary', !selected);
        button.textContent = buttonText(selected);
        button.setAttribute('aria-pressed', selected ? 'true' : 'false');
        const label = `${buttonText(selected)} — ` +
            `${button.dataset.tutorName}`;
        button.setAttribute('aria-label', label);
    });
    updateApplyButton();
}

// вызывается при выборе курса, пустая строка значит все языки
export function setTutorLanguage(language) {
    const nextLanguage = typeof language === 'string' ? language : '';
    const options = Array.from(els.languageSelect.options);
    const exists = options.some((option) => option.value === nextLanguage);
    state.language = exists ? nextLanguage : '';
    els.languageSelect.value = state.language;
    renderTutors();
}

// загружаю репетиторов с сервера
async function loadTutors() {
    if (state.loading) {
        return;
    }
    state.loading = true;
    els.loading.hidden = false;
    els.error.hidden = true;
    els.content.hidden = true;

    try {
        const data = await getTutors();
        if (!Array.isArray(data)) {
            throw new Error(
                'Сервер вернул данные в неожиданном формате. ' +
                'Попробуйте ещё раз.'
            );
        }
        state.tutors = data.filter(
            (tutor) => tutor && typeof tutor === 'object'
        );
        if (!state.tutors.some((tutor) => tutor.id === state.selectedId)) {
            state.selectedId = null;
        }
        els.loading.hidden = true;
        els.content.hidden = false;
        renderTutors();
    } catch (error) {
        els.loading.hidden = true;
        els.content.hidden = true;
        els.error.hidden = false;
        const fallback = 'Не удалось загрузить список репетиторов. ' +
            'Попробуйте ещё раз.';
        els.errorMessage.textContent = error?.message || fallback;
    } finally {
        state.loading = false;
    }
}

if (els.body && els.loading) {
    els.filters.addEventListener('submit', (event) => event.preventDefault());
    els.languageSelect.addEventListener('change', updateFilters);
    els.levelSelect.addEventListener('change', updateFilters);
    els.experienceInput.addEventListener('input', updateFilters);
    els.retry.addEventListener('click', loadTutors);
    els.reset.addEventListener('click', resetFilters);

    els.apply.addEventListener('click', () => {
        const tutor = getSelectedTutor();
        if (tutor) {
            openOrderForm({ kind: 'tutor', tutor });
        }
    });

    els.body.addEventListener('click', (event) => {
        const button = event.target.closest('.tutor-select');
        if (button) {
            selectTutor(Number(button.dataset.tutorId));
        }
    });

    loadTutors();
}
