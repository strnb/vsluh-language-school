// одно модальное окно для заявок: и на курс, и на репетитора, и создание, и изменение
import { createOrder, updateOrder } from './api.js';
import {
  calculateCoursePrice,
  calculateTutorPrice,
  formatDate,
  formatPrice,
  formatTime,
  getLastLessonDate,
  getLessonEndTime,
  getTodayIso,
  parseLocalDateTime,
} from './pricing.js';
import { showNotification } from './ui.js';

const els = {
  modal: document.getElementById('orderModal'),
  title: document.getElementById('orderModalTitle'),
  form: document.getElementById('orderForm'),
  error: document.getElementById('orderFormError'),
  submit: document.getElementById('orderSubmit'),

  courseFields: document.getElementById('courseOrderFields'),
  courseName: document.getElementById('orderCourseName'),
  courseTeacher: document.getElementById('orderCourseTeacher'),
  date: document.getElementById('orderDate'),
  time: document.getElementById('orderTime'),
  courseDuration: document.getElementById('orderCourseDuration'),
  students: document.getElementById('orderStudents'),
  rules: document.getElementById('orderRules'),
  supplementary: document.getElementById('extraSupplementary'),
  personalized: document.getElementById('extraPersonalized'),
  excursions: document.getElementById('extraExcursions'),
  assessment: document.getElementById('extraAssessment'),
  interactive: document.getElementById('extraInteractive'),

  tutorFields: document.getElementById('tutorOrderFields'),
  tutorName: document.getElementById('orderTutorName'),
  tutorRate: document.getElementById('orderTutorRate'),
  tutorDate: document.getElementById('orderTutorDate'),
  tutorTime: document.getElementById('orderTutorTime'),
  tutorHours: document.getElementById('orderTutorHours'),
  tutorPersons: document.getElementById('orderTutorPersons'),

  priceLabel: document.getElementById('orderPriceLabel'),
  price: document.getElementById('orderPrice'),
  priceHint: document.getElementById('orderPriceHint'),
};

const state = {
  modal: null,
  mode: 'create',
  kind: 'course',
  course: null,
  tutor: null,
  order: null,
  schedule: new Map(),
  registrationDate: new Date(),
  onSaved: null,
  busy: false,
};

// добавляю ноль в начало, чтобы было 05, а не 5
function pad(value) {
  return String(value).padStart(2, '0');
}

// достаю из строки число в нужных границах, если там мусор — возвращаю null
function readInteger(raw, min, max) {
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) {
    return null;
  }
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    return null;
  }
  return value;
}

// дата из заявки может прийти с временем, мне нужна только часть ГГГГ-ММ-ДД
function normalizeDate(value) {
  try {
    const p = parseLocalDateTime(value);
    return `${String(p.year).padStart(4, '0')}-${pad(p.month)}-${pad(p.day)}`;
  } catch {
    return '';
  }
}

// время из заявки привожу к виду ЧЧ:ММ
function normalizeTime(value) {
  try {
    return formatTime(value);
  } catch {
    return '';
  }
}

// для изменения заявки раннюю регистрацию считаю от даты её создания
function getRegistrationDate(order) {
  if (order && typeof order.created_at === 'string' && order.created_at.trim()) {
    try {
      parseLocalDateTime(order.created_at);
      return order.created_at;
    } catch {
      const parsed = new Date(order.created_at);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    }
  }
  return new Date();
}

// собираю даты курса из апи, вверх по календарю, только ещё не наступившие
function collectSchedule(course, original) {
  const schedule = new Map();
  const today = getTodayIso();

  // добавляю один вариант времени в нужную дату
  const addTime = (date, time) => {
    if (!schedule.has(date)) {
      schedule.set(date, new Set());
    }
    schedule.get(date).add(time);
  };

  for (const raw of Array.isArray(course.start_dates) ? course.start_dates : []) {
    if (typeof raw !== 'string') {
      continue;
    }
    try {
      const p = parseLocalDateTime(raw);
      if (!p.hasTime) {
        continue;
      }
      const date = `${String(p.year).padStart(4, '0')}-${pad(p.month)}-${pad(p.day)}`;
      if (date < today) {
        continue;
      }
      addTime(date, `${pad(p.hour)}:${pad(p.minute)}`);
    } catch {
      // битую дату из апи просто пропускаю
    }
  }

  // при редактировании старую дату можно оставить, даже если она уже прошла
  if (original) {
    const oldDate = normalizeDate(original.date_start);
    const oldTime = normalizeTime(original.time_start);
    if (oldDate && oldTime) {
      addTime(oldDate, oldTime);
    }
  }

  const sorted = [...schedule.entries()].sort(([a], [b]) => a.localeCompare(b));
  return new Map(sorted.map(([date, times]) => [date, [...times].sort()]));
}

// показываю время занятия вместе с концом, например 09:00–11:00
function lessonTimeLabel(start, hours) {
  try {
    const end = getLessonEndTime(start, hours);
    if (end.daysLater > 0) {
      return `${start}–${end.time} (+${end.daysLater} д.)`;
    }
    return `${start}–${end.time}`;
  } catch {
    return start;
  }
}

// убираю красные поля и старую ошибку формы
function clearErrors() {
  els.form.querySelectorAll('.is-invalid').forEach((input) => input.classList.remove('is-invalid'));
  els.form.querySelectorAll('[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
  els.error.hidden = true;
  els.error.textContent = '';
}

// показываю ошибку формы и красню поле, если оно известно
function showError(message, field = null) {
  els.error.textContent = message;
  els.error.hidden = false;
  if (field) {
    field.classList.add('is-invalid');
    field.setAttribute('aria-invalid', 'true');
    if (!field.disabled) {
      field.focus();
    }
  }
}

// когда человек исправляет поле, убираю с него красную рамку
function clearFieldError(event) {
  const field = event.target;
  if (field.classList && field.classList.contains('is-invalid')) {
    field.classList.remove('is-invalid');
    field.removeAttribute('aria-invalid');
  }
  if (!els.error.hidden) {
    els.error.hidden = true;
    els.error.textContent = '';
  }
}

// заново заполняю выпадающий список дат и выбираю старую дату при редактировании
function fillDateOptions(selectedDate = '') {
  els.date.replaceChildren();
  if (state.schedule.size === 0) {
    els.date.append(new Option('Нет доступных дат', ''));
    els.date.disabled = true;
    return;
  }
  els.date.disabled = false;
  els.date.append(new Option('Выберите дату', ''));
  for (const date of state.schedule.keys()) {
    els.date.append(new Option(formatDate(date), date));
  }
  els.date.value = selectedDate && state.schedule.has(selectedDate) ? selectedDate : '';
}

// показываю только время выбранной даты, а без даты список выключен
function fillTimeOptions(selectedTime = '') {
  const date = els.date.value;
  els.time.replaceChildren();
  if (!date || !state.schedule.has(date)) {
    els.time.append(new Option('Сначала выберите дату', ''));
    els.time.disabled = true;
    return;
  }
  els.time.disabled = false;
  els.time.append(new Option('Выберите время', ''));
  const times = state.schedule.get(date);
  for (const time of times) {
    els.time.append(new Option(lessonTimeLabel(time, state.course.week_length), time));
  }
  els.time.value = selectedTime && times.includes(selectedTime) ? selectedTime : '';
}

// обновляю readonly-продолжительность курса и дату последнего занятия
function updateCourseDuration() {
  const weeks = state.course?.total_length;
  if (weeks === null || weeks === undefined) {
    els.courseDuration.value = '—';
    return;
  }
  const date = els.date.value;
  if (!date) {
    els.courseDuration.value = `${weeks} нед. · сначала выберите дату`;
    return;
  }
  try {
    els.courseDuration.value = `${weeks} нед. · последнее занятие ${formatDate(getLastLessonDate(date, weeks))}`;
  } catch {
    els.courseDuration.value = `${weeks} нед.`;
  }
}

// смотрю, какие галочки дополнительных опций сейчас стоят
function readExtraOptions() {
  return {
    supplementary: els.supplementary.checked,
    personalized: els.personalized.checked,
    excursions: els.excursions.checked,
    assessment: els.assessment.checked,
    interactive: els.interactive.checked,
  };
}

// показываю плашки только для тех условий, которые реально сработали
function showRules(rules) {
  els.rules.replaceChildren();
  if (!rules) {
    els.rules.hidden = true;
    return;
  }
  const items = [];
  if (rules.early_registration) {
    items.push({ text: 'Ранняя регистрация: −10%', cls: 'text-bg-success' });
  }
  if (rules.group_enrollment) {
    items.push({ text: 'Группа от 5 человек: −15%', cls: 'text-bg-success' });
  }
  if (rules.intensive_course) {
    items.push({ text: 'Интенсивный курс: +20%', cls: 'text-bg-warning' });
  }
  if (items.length === 0) {
    els.rules.hidden = true;
    return;
  }
  items.forEach(({ text, cls }) => {
    const badge = document.createElement('span');
    badge.className = `badge rounded-pill ${cls} fw-normal py-2 px-3`;
    badge.textContent = text;
    els.rules.append(badge);
  });
  els.rules.hidden = false;
}

// пересчитываю итоговую стоимость при каждом изменении полей
function updatePrice() {
  if (state.kind === 'course' && state.course) {
    updateCourseDuration();
    const date = els.date.value;
    const time = els.time.value;
    const students = readInteger(els.students.value, 1, 20);
    let result = null;
    if (date && time && students !== null) {
      try {
        result = calculateCoursePrice(state.course, {
          startDateTime: `${date}T${time}:00`,
          students,
          options: readExtraOptions(),
        }, state.registrationDate);
      } catch {
        result = null;
      }
    }
    showRules(result ? result.rules : null);
    els.priceLabel.textContent = 'Стоимость курса';
    if (result) {
      els.price.textContent = formatPrice(result.total);
      els.priceHint.textContent = 'Цена пересчитывается автоматически при изменении даты, времени, числа студентов и опций.';
    } else {
      els.price.textContent = '—';
      els.priceHint.textContent = 'Выберите дату, время и количество студентов — стоимость посчитается автоматически.';
    }
  } else if (state.kind === 'tutor' && state.tutor) {
    const hours = readInteger(els.tutorHours.value, 1, 40);
    const persons = readInteger(els.tutorPersons.value, 1, 20);
    let total = null;
    if (hours !== null && persons !== null) {
      try {
        total = calculateTutorPrice(state.tutor, hours, persons);
      } catch {
        total = null;
      }
    }
    els.priceLabel.textContent = 'Стоимость занятия';
    if (total !== null) {
      els.price.textContent = formatPrice(total);
      els.priceHint.textContent = `${formatPrice(state.tutor.price_per_hour)}/час × ${hours} ч × ${persons} уч.`;
    } else {
      els.price.textContent = '—';
      els.priceHint.textContent = 'Укажите продолжительность и количество учеников — стоимость посчитается автоматически.';
    }
  }
}

// заполняю форму заявки на курс
function fillCourseForm() {
  const order = state.order;
  const original = state.mode === 'edit' && order
    ? { date_start: order.date_start, time_start: order.time_start }
    : null;

  els.courseFields.hidden = false;
  els.tutorFields.hidden = true;
  els.courseName.value = state.course.name || '';
  els.courseTeacher.value = state.course.teacher || 'Не указан';

  state.registrationDate = state.mode === 'edit' ? getRegistrationDate(order) : new Date();
  state.schedule = collectSchedule(state.course, original);

  fillDateOptions(original ? normalizeDate(original.date_start) : '');
  fillTimeOptions(original ? normalizeTime(original.time_start) : '');
  els.students.value = state.mode === 'edit' && order.persons !== null && order.persons !== undefined ? String(order.persons) : '1';

  els.supplementary.checked = Boolean(order?.supplementary);
  els.personalized.checked = Boolean(order?.personalized);
  els.excursions.checked = Boolean(order?.excursions);
  els.assessment.checked = Boolean(order?.assessment);
  els.interactive.checked = Boolean(order?.interactive);
  updatePrice();
}

// заполняю форму заявки к репетитору
function fillTutorForm() {
  const order = state.order;
  els.courseFields.hidden = true;
  els.tutorFields.hidden = false;
  els.tutorName.value = state.tutor.name || '';
  const rate = state.tutor.price_per_hour;
  els.tutorRate.value = typeof rate === 'number' && Number.isFinite(rate) && rate >= 0
    ? `${formatPrice(rate)}/час`
    : 'Не указана';

  if (state.mode === 'edit') {
    els.tutorDate.removeAttribute('min');
    els.tutorDate.value = normalizeDate(order?.date_start);
    els.tutorTime.value = normalizeTime(order?.time_start);
    els.tutorHours.value = order?.duration !== null && order?.duration !== undefined ? String(order.duration) : '';
    els.tutorPersons.value = order?.persons !== null && order?.persons !== undefined ? String(order.persons) : '';
  } else {
    els.tutorDate.setAttribute('min', getTodayIso());
    els.tutorDate.value = '';
    els.tutorTime.value = '';
    els.tutorHours.value = '1';
    els.tutorPersons.value = '1';
  }
  updatePrice();
}

// открываю общее окно заявки для создания или изменения
export function openOrderForm(options = {}) {
  if (!els.form || !els.modal || state.busy) {
    return;
  }
  const order = options.order || null;
  const mode = options.mode || (order ? 'edit' : 'create');
  const kind = options.kind || (order && Number(order.tutor_id) > 0 ? 'tutor' : 'course');

  if (kind === 'course' && !options.course) {
    showNotification('Не удалось открыть форму: курс не выбран.', 'danger');
    return;
  }
  if (kind === 'tutor' && !options.tutor) {
    showNotification('Не удалось открыть форму: репетитор не выбран.', 'danger');
    return;
  }

  state.mode = mode;
  state.kind = kind;
  state.course = options.course || null;
  state.tutor = options.tutor || null;
  state.order = order;
  state.onSaved = typeof options.onSaved === 'function' ? options.onSaved : null;

  els.form.reset();
  clearErrors();
  els.title.textContent = mode === 'edit' ? 'Редактирование заявки' : 'Оформление заявки';
  els.submit.textContent = mode === 'edit' ? 'Сохранить' : 'Отправить';

  if (kind === 'tutor') {
    fillTutorForm();
  } else {
    fillCourseForm();
  }

  if (!state.modal) {
    state.modal = bootstrap.Modal.getOrCreateInstance(els.modal);
  }
  state.modal.show();
}

// собираю данные для POST/PUT заявки на курс, если что-то не так — возвращаю ошибку
function buildCoursePayload() {
  if (state.schedule.size === 0) {
    return { error: 'Для этого курса нет доступных дат начала занятий.', field: els.date };
  }
  const date = els.date.value;
  if (!date || !state.schedule.has(date)) {
    return { error: 'Выберите дату начала курса.', field: els.date };
  }
  const time = els.time.value;
  if (!time || !state.schedule.get(date).includes(time)) {
    return { error: 'Выберите время занятия.', field: els.time };
  }
  const students = readInteger(els.students.value, 1, 20);
  if (students === null) {
    return { error: 'Количество студентов должно быть целым числом от 1 до 20.', field: els.students };
  }

  let result;
  try {
    result = calculateCoursePrice(state.course, {
      startDateTime: `${date}T${time}:00`,
      students,
      options: readExtraOptions(),
    }, state.registrationDate);
  } catch (error) {
    return { error: error?.message || 'Не удалось рассчитать стоимость курса.', field: els.students };
  }

  return {
    payload: {
      course_id: state.course.id,
      tutor_id: 0,
      date_start: date,
      time_start: time,
      duration: state.course.total_length * state.course.week_length,
      persons: students,
      price: result.total,
      early_registration: result.rules.early_registration,
      group_enrollment: result.rules.group_enrollment,
      intensive_course: result.rules.intensive_course,
      supplementary: result.options.supplementary,
      personalized: result.options.personalized,
      excursions: result.options.excursions,
      assessment: result.options.assessment,
      interactive: result.options.interactive,
    },
  };
}

// собираю данные для POST/PUT заявки к репетитору
function buildTutorPayload() {
  const dateValue = els.tutorDate.value.trim();
  if (!dateValue) {
    return { error: 'Выберите дату занятия.', field: els.tutorDate };
  }
  let date;
  try {
    const p = parseLocalDateTime(dateValue);
    date = `${String(p.year).padStart(4, '0')}-${pad(p.month)}-${pad(p.day)}`;
  } catch {
    return { error: 'Дата занятия указана неверно.', field: els.tutorDate };
  }
  if (state.mode !== 'edit' && date < getTodayIso()) {
    return { error: 'Дата занятия не может быть в прошлом.', field: els.tutorDate };
  }

  const timeValue = els.tutorTime.value.trim();
  if (!timeValue) {
    return { error: 'Выберите время занятия.', field: els.tutorTime };
  }
  let time;
  try {
    time = formatTime(timeValue);
  } catch {
    return { error: 'Время занятия указано неверно.', field: els.tutorTime };
  }

  const hours = readInteger(els.tutorHours.value, 1, 40);
  if (hours === null) {
    return { error: 'Продолжительность занятия — целое число часов от 1 до 40.', field: els.tutorHours };
  }
  const persons = readInteger(els.tutorPersons.value, 1, 20);
  if (persons === null) {
    return { error: 'Количество учеников — целое число от 1 до 20.', field: els.tutorPersons };
  }

  let price;
  try {
    price = calculateTutorPrice(state.tutor, hours, persons);
  } catch (error) {
    return { error: error?.message || 'Не удалось рассчитать стоимость занятия.', field: els.tutorHours };
  }

  return {
    payload: {
      tutor_id: state.tutor.id,
      course_id: 0,
      date_start: date,
      time_start: time,
      duration: hours,
      persons,
      price,
      early_registration: false,
      group_enrollment: false,
      intensive_course: false,
      supplementary: false,
      personalized: false,
      excursions: false,
      assessment: false,
      interactive: false,
    },
  };
}

// очищаю форму после успешной отправки
function resetForm() {
  els.form.reset();
  clearErrors();
  els.date.replaceChildren();
  els.date.disabled = false;
  els.time.replaceChildren();
  els.time.disabled = true;
  els.price.textContent = '—';
  els.priceHint.textContent = '';
  els.rules.replaceChildren();
  els.rules.hidden = true;
}

// пока запрос летит, кнопку не нажимаем второй раз
function setBusy(busy) {
  els.submit.disabled = busy;
  els.submit.textContent = busy
    ? (state.mode === 'edit' ? 'Сохраняем…' : 'Отправляем…')
    : (state.mode === 'edit' ? 'Сохранить' : 'Отправить');
  els.form.setAttribute('aria-busy', busy ? 'true' : 'false');
}

// отправляю форму: новая заявка через POST, изменённая через PUT
async function handleSubmit(event) {
  event.preventDefault();
  if (state.busy) {
    return;
  }
  clearErrors();
  const built = state.kind === 'tutor' ? buildTutorPayload() : buildCoursePayload();
  if (built.error) {
    showError(built.error, built.field || null);
    return;
  }

  const mode = state.mode;
  const order = state.order;
  const callback = state.onSaved;
  let saved;
  state.busy = true;
  setBusy(true);
  try {
    saved = mode === 'edit' ? await updateOrder(order.id, built.payload) : await createOrder(built.payload);
  } catch (error) {
    const message = error?.message || (mode === 'edit' ? 'Не удалось сохранить изменения. Попробуйте ещё раз.' : 'Не удалось отправить заявку. Попробуйте ещё раз.');
    els.error.textContent = message;
    els.error.hidden = false;
    showNotification(message, 'danger');
    return;
  } finally {
    state.busy = false;
    setBusy(false);
  }

  state.modal.hide();
  resetForm();
  showNotification(mode === 'edit' ? 'Заявка успешно изменена.' : 'Заявка успешно отправлена.', 'success');
  if (callback) {
    callback(saved, mode);
  }
}

if (els.form && els.modal) {
  els.form.addEventListener('submit', handleSubmit);
  els.form.addEventListener('input', clearFieldError);
  els.form.addEventListener('change', clearFieldError);

  els.date.addEventListener('change', () => {
    fillTimeOptions();
    updatePrice();
  });
  els.time.addEventListener('change', updatePrice);
  els.students.addEventListener('input', updatePrice);
  [els.supplementary, els.personalized, els.excursions, els.assessment, els.interactive].forEach((checkbox) => {
    checkbox.addEventListener('change', updatePrice);
  });
  [els.tutorHours, els.tutorPersons].forEach((input) => {
    input.addEventListener('input', updatePrice);
  });
}
