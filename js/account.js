// личный кабинет: список своих заявок, подробности, изменение и удаление
import { deleteOrder, getCourses, getOrders, getTutors } from './api.js';
import { formatDate, formatPrice, formatTime } from './pricing.js';
import { openOrderForm } from './order-form.js';
import { renderPagination, showNotification } from './ui.js';

const PAGE_SIZE = 5;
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
    loading: document.getElementById('ordersLoading'),
    error: document.getElementById('ordersError'),
    errorMessage: document.getElementById('ordersErrorMessage'),
    retry: document.getElementById('ordersRetry'),
    content: document.getElementById('ordersContent'),
    count: document.getElementById('ordersCount'),
    tableWrap: document.getElementById('ordersTableWrap'),
    body: document.getElementById('ordersBody'),
    empty: document.getElementById('ordersEmpty'),
    pagination: document.getElementById('ordersPagination'),

    detailsModalEl: document.getElementById('orderDetailsModal'),
    detailsNumber: document.getElementById('detailsOrderNumber'),
    detailsTitle: document.getElementById('detailsTitle'),
    detailsDescription: document.getElementById('detailsDescription'),
    detailsParams: document.getElementById('detailsParams'),
    detailsExtras: document.getElementById('detailsExtras'),
    detailsTotal: document.getElementById('detailsTotal'),

    deleteModalEl: document.getElementById('deleteOrderModal'),
    confirmDelete: document.getElementById('confirmDelete'),
};

const state = {
    orders: [],
    courses: [],
    tutors: [],
    page: 1,
    loading: false,
    deleting: false,
    deleteTargetId: null,
    detailsModal: null,
    deleteModal: null,
};

// нахожу курс по id из заявки
function findCourse(id) {
    return state.courses.find((course) => course.id === id) || null;
}

// нахожу репетитора по id из заявки
function findTutor(id) {
    return state.tutors.find((tutor) => tutor.id === id) || null;
}

// понимаю, заявка это на курс или к репетитору
function getOrderKind(order) {
    if (Number(order.tutor_id) > 0) {
        return 'tutor';
    }
    if (Number(order.course_id) > 0) {
        return 'course';
    }
    return 'unknown';
}

// беру название курса или имя репетитора, а если их нет — просто id
function getOrderTitle(order) {
    const kind = getOrderKind(order);
    if (kind === 'tutor') {
        const tutor = findTutor(order.tutor_id);
        return { kind, title: tutor?.name || `Репетитор #${order.tutor_id}` };
    }
    if (kind === 'course') {
        const course = findCourse(order.course_id);
        return { kind, title: course?.name || `Курс #${order.course_id}` };
    }
    return { kind, title: `Заявка #${order.id ?? '—'}` };
}

// показываю дату красиво, а если она битая — как пришла
function safeDate(value) {
    try {
        return formatDate(value);
    } catch {
        return value ? String(value) : '—';
    }
}

// время из апи может быть с секундами, показываю ЧЧ:ММ
function safeTime(value) {
    try {
        return formatTime(value);
    } catch {
        return value ? String(value) : '—';
    }
}

// перевожу уровень репетитора на русский
function levelLabel(level) {
    return LEVEL_NAMES[level] || level || 'Не указан';
}

// пишу опыт репетитора с нормальным окончанием: год, года или лет
function experienceLabel(years) {
    if (typeof years !== 'number' || !Number.isFinite(years) || years < 0) {
        return 'опыт не указан';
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

// собираю разговорные языки репетитора в строку
function languagesLabel(languages) {
    if (!Array.isArray(languages) || languages.length === 0) {
        return 'не указаны';
    }
    const names = languages.map((language) => {
        return LANGUAGE_NAMES[language] || String(language);
    });
    return names.join(', ');
}

// показываю цену из заявки, ничего не пересчитывая
function savedPrice(price) {
    const valid = typeof price === 'number' &&
        Number.isFinite(price) && price >= 0;
    return valid ? formatPrice(price) : 'Не указана';
}

// делаю простую ячейку таблицы
function makeCell(text, className = '') {
    const cell = document.createElement('td');
    cell.textContent = text;
    if (className) {
        cell.className = className;
    }
    return cell;
}

// делаю кнопку действия в строке заявки
function makeActionButton(text, action, id, className) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `btn btn-sm ${className}`;
    button.textContent = text;
    button.dataset.action = action;
    button.dataset.orderId = String(id);
    return button;
}

// создаю одну строку таблицы заявок
function createOrderRow(order) {
    const id = order.id ?? '';
    const row = document.createElement('tr');
    row.dataset.orderId = String(id);
    row.append(makeCell(String(id || '—')));

    const titleCell = document.createElement('td');
    const info = getOrderTitle(order);
    const title = document.createElement('span');
    title.className = 'd-block fw-semibold';
    title.textContent = info.title;
    const kind = document.createElement('span');
    kind.className = 'd-block small text-body-secondary';
    let kindText = 'Заявка';
    if (info.kind === 'tutor') {
        kindText = 'Занятие с репетитором';
    } else if (info.kind === 'course') {
        kindText = 'Курс';
    }
    kind.textContent = kindText;
    titleCell.append(title, kind);
    row.append(titleCell);

    const when = `${safeDate(order.date_start)}, ` +
        `${safeTime(order.time_start)}`;
    row.append(makeCell(when, 'text-nowrap'));
    row.append(makeCell(savedPrice(order.price), 'text-nowrap fw-semibold'));

    const actionsCell = document.createElement('td');
    const group = document.createElement('div');
    group.className = 'd-flex flex-wrap gap-1';
    group.append(
        makeActionButton('Подробнее', 'details', id, 'btn-outline-primary'),
        makeActionButton('Изменить', 'edit', id, 'btn-outline-secondary'),
        makeActionButton('Удалить', 'delete', id, 'btn-outline-danger'),
    );
    actionsCell.append(group);
    row.append(actionsCell);
    return row;
}

// показываю либо таблицу заявок с пагинацией, либо пустое состояние
function renderOrders() {
    if (state.orders.length === 0) {
        els.body.replaceChildren();
        els.tableWrap.hidden = true;
        els.empty.hidden = false;
        els.count.textContent = '';
        els.count.hidden = true;
        renderPagination(els.pagination, 0, 1);
        return;
    }

    const totalPages = Math.max(1, Math.ceil(state.orders.length / PAGE_SIZE));
    state.page = Math.min(Math.max(state.page, 1), totalPages);
    els.count.textContent = `Всего заявок: ${state.orders.length}`;
    els.count.hidden = false;
    els.empty.hidden = true;
    els.tableWrap.hidden = false;

    const start = (state.page - 1) * PAGE_SIZE;
    const visible = state.orders.slice(start, start + PAGE_SIZE);
    els.body.replaceChildren(...visible.map(createOrderRow));
    renderPagination(els.pagination, totalPages, state.page);
}

// загружаю заявки и справочники для названий
async function loadOrders() {
    if (state.loading) {
        return;
    }
    state.loading = true;
    els.loading.hidden = false;
    els.error.hidden = true;
    els.content.hidden = true;

    try {
        const [ordersData, coursesData, tutorsData] = await Promise.all([
            getOrders(),
            getCourses().catch(() => []),
            getTutors().catch(() => []),
        ]);
        if (!Array.isArray(ordersData)) {
            throw new Error(
                'Сервер вернул данные в неожиданном формате. ' +
                'Попробуйте ещё раз.'
            );
        }
        state.orders = ordersData.filter(
            (order) => order && typeof order === 'object'
        );
        state.courses = Array.isArray(coursesData) ? coursesData : [];
        state.tutors = Array.isArray(tutorsData) ? tutorsData : [];
        state.page = 1;
        els.loading.hidden = true;
        els.content.hidden = false;
        renderOrders();
    } catch (error) {
        els.loading.hidden = true;
        els.content.hidden = true;
        els.error.hidden = false;
        const fallback = 'Не удалось загрузить заявки. ' +
            'Попробуйте ещё раз.';
        els.errorMessage.textContent = error?.message || fallback;
    } finally {
        state.loading = false;
    }
}

// добавляю строчку в список параметров заявки в подробностях
function addDetail(label, value) {
    const dt = document.createElement('dt');
    dt.className = 'col-sm-4';
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.className = 'col-sm-8';
    dd.textContent = value;
    els.detailsParams.append(dt, dd);
}

// собираю только те скидки и надбавки, которые реально отмечены в заявке
function getAppliedExtras(order, kind, course) {
    const items = [];
    if (kind === 'course') {
        if (order.early_registration) {
            items.push(['Ранняя регистрация', '−10%']);
        }
        if (order.group_enrollment) {
            items.push(['Группа от 5 человек', '−15%']);
        }
        if (order.intensive_course) {
            items.push(['Интенсивный курс', '+20%']);
        }
        if (order.supplementary) {
            const students = Number.isFinite(order.persons)
                ? order.persons
                : 0;
            const amount = 2000 * students;
            items.push([
                'Дополнительные учебные материалы',
                `+ ${formatPrice(amount)}`,
            ]);
        }
        if (order.personalized) {
            const weeks = course && Number.isFinite(course.total_length)
                ? course.total_length
                : null;
            const price = weeks
                ? `+ ${formatPrice(1500 * weeks)}`
                : '+ 1 500 ₽ за неделю';
            items.push(['Индивидуальные занятия', price]);
        }
        if (order.excursions) {
            items.push(['Культурные экскурсии', '+25%']);
        }
        if (order.assessment) {
            items.push(['Оценка уровня владения языком', '+ 300 ₽']);
        }
        if (order.interactive) {
            items.push(['Интерактивная онлайн-платформа', '+50%']);
        }
    } else if (kind === 'tutor') {
        const tutor = findTutor(order.tutor_id);
        if (tutor && Number.isFinite(tutor.price_per_hour)) {
            const hourly = formatPrice(tutor.price_per_hour);
            const text = `${hourly}/час × ${order.duration} ч × ` +
                `${order.persons} уч.`;
            items.push(['Расчёт', text]);
        }
    }
    return items;
}

// открываю окно «Подробнее» про одну заявку
function openDetails(order) {
    const info = getOrderTitle(order);
    const kind = info.kind;
    const course = kind === 'course' ? findCourse(order.course_id) : null;
    const tutor = kind === 'tutor' ? findTutor(order.tutor_id) : null;

    els.detailsNumber.textContent = `Заявка № ${order.id ?? '—'}`;
    els.detailsTitle.textContent = info.title;

    if (kind === 'course') {
        els.detailsDescription.textContent = course?.description ||
            'Описание курса сейчас недоступно.';
    } else if (kind === 'tutor' && tutor) {
        const exp = experienceLabel(tutor.work_experience);
        const level = levelLabel(tutor.language_level);
        const langs = languagesLabel(tutor.languages_spoken);
        els.detailsDescription.textContent = `Опыт работы: ${exp}. ` +
            `Уровень языка: ${level}. Говорит на языках: ${langs}.`;
    } else {
        const text = 'Репетитор из этой заявки сейчас не найден ' +
            'в списке.';
        els.detailsDescription.textContent = text;
    }

    els.detailsParams.replaceChildren();
    addDetail('Дата занятия', safeDate(order.date_start));
    addDetail('Время начала', safeTime(order.time_start));
    addDetail('Продолжительность', `${order.duration ?? '—'} ч`);
    const personsLabel = kind === 'tutor'
        ? 'Количество учеников'
        : 'Количество студентов';
    addDetail(personsLabel, String(order.persons ?? '—'));
    if (kind === 'course' && course) {
        addDetail('Преподаватель', course.teacher || 'Не указан');
    }
    if (kind === 'tutor' && tutor) {
        addDetail('Ставка за час', `${formatPrice(tutor.price_per_hour)}/час`);
    }

    els.detailsExtras.replaceChildren();
    const extras = getAppliedExtras(order, kind, course);
    if (extras.length === 0) {
        const li = document.createElement('li');
        li.className = 'list-group-item px-0 text-body-secondary';
        const emptyText = kind === 'course'
            ? 'Скидки и надбавки не применялись.'
            : 'Дополнительные опции не применялись.';
        li.textContent = emptyText;
        els.detailsExtras.append(li);
    } else {
        extras.forEach(([label, value]) => {
            const li = document.createElement('li');
            li.className = 'list-group-item d-flex ' +
                'justify-content-between align-items-start gap-3 px-0';
            const labelSpan = document.createElement('span');
            labelSpan.textContent = label;
            const valueSpan = document.createElement('strong');
            valueSpan.className = 'text-nowrap';
            valueSpan.textContent = value;
            li.append(labelSpan, valueSpan);
            els.detailsExtras.append(li);
        });
    }

    els.detailsTotal.textContent = savedPrice(order.price);
    if (!state.detailsModal) {
        const modal = bootstrap.Modal.getOrCreateInstance(els.detailsModalEl);
        state.detailsModal = modal;
    }
    state.detailsModal.show();
}

// после успешного PUT заменяю заявку в таблице без перезагрузки
function handleOrderSaved(saved, orderId) {
    const updatedOrder = saved && typeof saved === 'object'
        ? (saved.item || saved)
        : null;
    const index = state.orders.findIndex((order) => order.id === orderId);
    if (index !== -1 && updatedOrder && typeof updatedOrder === 'object') {
        state.orders[index] = {
            ...state.orders[index],
            ...updatedOrder,
            id: updatedOrder.id ?? orderId,
        };
        renderOrders();
    } else {
        loadOrders();
    }
}

// открываю редактирование заявки в общей форме с главной
function openEdit(order) {
    const kind = getOrderKind(order);
    if (kind === 'tutor') {
        const tutor = findTutor(order.tutor_id);
        if (!tutor) {
            const text = 'Не удалось открыть форму: репетитор из заявки ' +
                'не найден.';
            showNotification(text, 'danger');
            return;
        }
        openOrderForm({
            kind: 'tutor',
            tutor,
            order,
            mode: 'edit',
            onSaved: (saved) => handleOrderSaved(saved, order.id),
        });
        return;
    }
    if (kind === 'course') {
        const course = findCourse(order.course_id);
        if (!course) {
            const text = 'Не удалось открыть форму: курс из заявки ' +
                'не найден.';
            showNotification(text, 'danger');
            return;
        }
        openOrderForm({
            kind: 'course',
            course,
            order,
            mode: 'edit',
            onSaved: (saved) => handleOrderSaved(saved, order.id),
        });
        return;
    }
    const text = 'Не удалось определить, к какому курсу или ' +
        'репетитору относится заявка.';
    showNotification(text, 'danger');
}

// запоминаю заявку на удаление и открываю подтверждение
function openDelete(order) {
    state.deleteTargetId = order.id;
    if (!state.deleteModal) {
        const modal = bootstrap.Modal.getOrCreateInstance(els.deleteModalEl);
        state.deleteModal = modal;
    }
    state.deleteModal.show();
}

// удаляю заявку только после нажатия «Да»
async function handleDeleteConfirm() {
    if (state.deleting || state.deleteTargetId === null) {
        return;
    }
    const id = state.deleteTargetId;
    state.deleting = true;
    els.confirmDelete.disabled = true;
    els.confirmDelete.textContent = 'Удаляем…';
    try {
        await deleteOrder(id);
        state.orders = state.orders.filter((order) => order.id !== id);
        state.deleteTargetId = null;
        state.deleteModal.hide();
        renderOrders();
        showNotification('Заявка успешно удалена.', 'success');
    } catch (error) {
        state.deleteModal.hide();
        const fallback = 'Не удалось удалить заявку. Попробуйте ещё раз.';
        showNotification(error?.message || fallback, 'danger');
    } finally {
        state.deleting = false;
        els.confirmDelete.disabled = false;
        els.confirmDelete.textContent = 'Да';
    }
}

if (els.loading && els.body) {
    els.retry.addEventListener('click', loadOrders);
    els.confirmDelete.addEventListener('click', handleDeleteConfirm);

    els.body.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-action]');
        if (!button) {
            return;
        }
        const orderId = button.dataset.orderId;
        const order = state.orders.find(
            (item) => String(item.id) === orderId
        );
        if (!order) {
            return;
        }
        if (button.dataset.action === 'details') {
            openDetails(order);
        } else if (button.dataset.action === 'edit') {
            openEdit(order);
        } else if (button.dataset.action === 'delete') {
            openDelete(order);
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
        renderOrders();
        const active = els.pagination.querySelector(
            '.page-item.active .page-link'
        );
        if (active) {
            active.focus();
        }
    });

    loadOrders();
}
