/**
 * Даты и расчёт стоимости. Модуль не обращается к DOM и сети:
 * одни и те же функции используют форма, отправка заявки и её расшифровка.
 * Даты из API приходят без часового пояса и трактуются как локальные.
 */

export const OPTION_KEYS = [
    'supplementary', 'personalized', 'excursions', 'assessment', 'interactive',
];

const HOLIDAYS = new Set([
    '01-01', '01-02', '01-03', '01-04', '01-05', '01-06', '01-07', '01-08',
    '02-23', '03-08', '05-01', '05-09', '06-12', '11-04',
]);

const LOCAL_DATE_TIME = new RegExp(
    '^(\\d{4})-(\\d{2})-(\\d{2})' +
    '(?:[T ](\\d{2}):(\\d{2})(?::(\\d{2})(?:\\.\\d+)?)?)?$'
);
const CLOCK_TIME = /^(\d{1,2}):(\d{2})(?::\d{2})?$/;

// добавляю ноль в начало, чтобы получилось 05 вместо 5
function pad(value) {
    return String(value).padStart(2, '0');
}

// собираю дату в виде ГГГГ-ММ-ДД
function isoFromParts(year, month, day) {
    return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
}

// проверяю, что такая дата вообще есть в календаре, 30 февраля не пройдёт
function isValidDateParts(year, month, day) {
    if (month < 1 || month > 12 || day < 1) {
        return false;
    }
    // проверяю через UTC, чтобы часовой пояс не сдвигал дату
    const check = new Date(Date.UTC(year, month - 1, day));
    return check.getUTCFullYear() === year
    && check.getUTCMonth() === month - 1
    && check.getUTCDate() === day;
}

// это должно быть число не меньше min, а если надо — ещё и целое
function assertFiniteNumber(value, label, { min = 0, integer = false } = {}) {
    const invalid = typeof value !== 'number' ||
        !Number.isFinite(value) || value < min ||
        (integer && !Number.isInteger(value));
    if (invalid) {
        const kind = integer ? 'целым числом' : 'числом';
        throw new RangeError(`${label}: ожидается ${kind}, не меньше ${min}.`);
    }
    return value;
}

// разбираю дату из апи как локальную, без всяких часовых поясов
export function parseLocalDateTime(value) {
    if (typeof value !== 'string') {
        throw new TypeError(
            'Дата и время должны быть строкой вида ' +
            'ГГГГ-ММ-ДД или ГГГГ-ММ-ДДTЧЧ:ММ.'
        );
    }
    const match = LOCAL_DATE_TIME.exec(value.trim());
    if (!match) {
        throw new TypeError('Некорректный формат даты и времени.');
    }
    const [, yr, mo, dy, hr, mi, sec] = match;
    const year = Number(yr);
    const month = Number(mo);
    const day = Number(dy);
    if (!isValidDateParts(year, month, day)) {
        throw new RangeError('Такой календарной даты не существует.');
    }
    const hasTime = hr !== undefined;
    const hour = hasTime ? Number(hr) : null;
    const minute = hasTime ? Number(mi) : null;
    const badTime = hour > 23 || minute > 59 ||
        (sec !== undefined && Number(sec) > 59);
    if (hasTime && badTime) {
        throw new RangeError('Некорректное время суток.');
    }
    return { year, month, day, hour, minute, hasTime };
}

// превращаю дату в строку ГГГГ-ММ-ДД
export function toIsoDate(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
        throw new TypeError('Ожидается корректный объект Date.');
    }
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    return isoFromParts(year, month, date.getDate());
}

// превращаю строку в Date, ставлю полдень, чтобы день не съехал
export function parseIsoDate(value) {
    const { year, month, day } = parseLocalDateTime(value);
    return new Date(year, month - 1, day, 12, 0, 0, 0);
}

// сегодняшняя дата строкой
export function getTodayIso(now = new Date()) {
    return toIsoDate(now);
}

// показываю дату как ДД.ММ.ГГГГ
export function formatDate(value) {
    const { year, month, day } = parseLocalDateTime(value);
    return `${pad(day)}.${pad(month)}.${String(year).padStart(4, '0')}`;
}

// перевожу время в минуты от начала дня
function clockMinutes(value) {
    if (typeof value !== 'string') {
        throw new TypeError('Время должно быть строкой вида ЧЧ:ММ.');
    }
    const short = CLOCK_TIME.exec(value.trim());
    if (short) {
        const hour = Number(short[1]);
        const minute = Number(short[2]);
        if (hour > 23 || minute > 59) {
            throw new RangeError('Некорректное время суток.');
        }
        return hour * 60 + minute;
    }
    const { hour, minute, hasTime } = parseLocalDateTime(value);
    if (!hasTime) {
        throw new TypeError('В строке не указано время.');
    }
    return hour * 60 + minute;
}

// показываю время как ЧЧ:ММ
export function formatTime(value) {
    const total = clockMinutes(value);
    return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

// вывожу цену с рублями, например 10 780 ₽
export function formatPrice(amount) {
    assertFiniteNumber(amount, 'Стоимость');
    return new Intl.NumberFormat('ru-RU', {
        style: 'currency',
        currency: 'RUB',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(amount);
}

// считаю конец занятия, даже если оно уходит за полночь
export function getLessonEndTime(startTime, hours) {
    const start = clockMinutes(startTime);
    assertFiniteNumber(hours, 'Продолжительность занятия', {
        min: Number.EPSILON,
    });
    const total = start + Math.round(hours * 60);
    return {
        time: `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`,
        daysLater: Math.floor(total / 1440),
    };
}

// последнее занятие курса: старт плюс (недели − 1) × 7 дней
export function getLastLessonDate(startDateTime, totalLength) {
    const { year, month, day } = parseLocalDateTime(startDateTime);
    assertFiniteNumber(totalLength, 'Продолжительность курса', {
        min: 1, integer: true,
    });
    const date = new Date(year, month - 1, day, 12, 0, 0, 0);
    date.setDate(date.getDate() + (totalLength - 1) * 7);
    return toIsoDate(date);
}

// беру год, месяц и день из Date или из строки
function dateParts(value) {
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) {
            throw new TypeError('Ожидается корректная дата.');
        }
        return {
            year: value.getFullYear(),
            month: value.getMonth() + 1,
            day: value.getDate(),
        };
    }
    return parseLocalDateTime(value);
}

// прибавляю месяцы, а если такого дня в месяце нет — беру последний
export function addCalendarMonth(value, months = 1) {
    if (!Number.isInteger(months)) {
        throw new RangeError('Количество месяцев должно быть целым числом.');
    }
    const { year, month, day } = dateParts(value);
    const monthIndex = year * 12 + (month - 1) + months;
    const targetYear = Math.floor(monthIndex / 12);
    const targetMonth = ((monthIndex % 12) + 12) % 12 + 1;
    const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
    return isoFromParts(targetYear, targetMonth, Math.min(day, lastDay));
}

// смотрю, это праздник, выходной или обычный день
export function getDayKind(value) {
    const { year, month, day } = parseLocalDateTime(value);
    if (HOLIDAYS.has(`${pad(month)}-${pad(day)}`)) {
        return 'holiday';
    }
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    return weekday === 0 || weekday === 6 ? 'weekend' : 'weekday';
}

// собираю пять галочек, всё что не отмечено — false
function readOptions(options = {}) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
        throw new TypeError('Дополнительные опции должны быть объектом.');
    }
    return Object.fromEntries(OPTION_KEYS.map((key) => {
        const value = options[key] ?? false;
        if (typeof value !== 'boolean') {
            const message = `Опция ${key} должна быть ` +
                'логическим значением.';
            throw new TypeError(message);
        }
        return [key, value];
    }));
}

// проверяю условия: ранняя запись, группа от 5 человек или интенсив
export function getApplicableCourseRules(
    course, startDateTime, students, registrationDate = new Date()
) {
    if (!course || typeof course !== 'object') {
        throw new TypeError('Не передан курс для расчёта.');
    }
    const start = parseLocalDateTime(startDateTime);
    assertFiniteNumber(students, 'Количество студентов', {
        min: 1, integer: true,
    });
    if (students > 20) {
        throw new RangeError('Количество студентов должно быть от 1 до 20.');
    }
    const startIso = isoFromParts(start.year, start.month, start.day);
    const early = startIso >= addCalendarMonth(registrationDate, 1);
    const weekly = assertFiniteNumber(course.week_length, 'Часов в неделю');
    return {
        early_registration: early,
        group_enrollment: students >= 5,
        intensive_course: weekly >= 5,
    };
}

// считаю цену курса: база, проценты и доплаты, округляю в конце
export function calculateCoursePrice(
    course, selection, registrationDate = new Date()
) {
    if (!course || typeof course !== 'object' ||
        !selection || typeof selection !== 'object') {
        throw new TypeError('Для расчёта нужны курс и выбранные параметры.');
    }
    const rate = assertFiniteNumber(course.course_fee_per_hour, 'Ставка');
    const weeks = assertFiniteNumber(course.total_length, 'Число недель', {
        min: 1, integer: true,
    });
    const hoursPerWeek = assertFiniteNumber(
        course.week_length, 'Часов в неделю', { min: Number.EPSILON }
    );
    const students = assertFiniteNumber(selection.students, 'Студентов', {
        min: 1, integer: true,
    });
    if (students > 20) {
        throw new RangeError('Количество студентов должно быть от 1 до 20.');
    }
    const start = parseLocalDateTime(selection.startDateTime);
    if (!start.hasTime) {
        throw new TypeError('Для расчёта нужно указать время начала занятия.');
    }

    const options = readOptions(selection.options);
    const rules = getApplicableCourseRules(
        course, selection.startDateTime, students, registrationDate
    );
    const startMinutes = start.hour * 60 + start.minute;
    const dayKind = getDayKind(selection.startDateTime);
    const dayFactor = dayKind === 'weekday' ? 1 : 1.5;
    const isMorning = startMinutes >= 9 * 60 && startMinutes < 12 * 60;
    const morning = isMorning ? 400 : 0;
    const isEvening = startMinutes >= 18 * 60 && startMinutes <= 20 * 60;
    const evening = isEvening ? 1000 : 0;

    const base = (rate * weeks * hoursPerWeek * dayFactor +
        morning + evening) * students;
    const percentageFactor = (rules.intensive_course ? 1.2 : 1)
    * (rules.early_registration ? 0.9 : 1)
    * (rules.group_enrollment ? 0.85 : 1)
    * (options.excursions ? 1.25 : 1)
    * (options.interactive ? 1.5 : 1);
    const afterPercentages = base * percentageFactor;
    const fixedAddons = {
        supplementary: options.supplementary ? 2000 * students : 0,
        personalized: options.personalized ? 1500 * weeks : 0,
        assessment: options.assessment ? 300 : 0,
    };
    const fixedTotal = fixedAddons.supplementary +
        fixedAddons.personalized + fixedAddons.assessment;
    const total = Math.round(afterPercentages + fixedTotal);

    return {
        total,
        rules,
        options,
        breakdown: {
            dayKind,
            dayFactor,
            morning,
            evening,
            base,
            percentageFactor,
            afterPercentages,
            fixedAddons,
            fixedTotal,
        },
    };
}

// цена репетитора: ставка × часы × количество учеников
export function calculateTutorPrice(tutor, duration, students) {
    if (!tutor || typeof tutor !== 'object') {
        throw new TypeError('Не передан репетитор для расчёта.');
    }
    const rate = assertFiniteNumber(tutor.price_per_hour, 'Ставка репетитора');
    assertFiniteNumber(duration, 'Продолжительность занятия', {
        min: 1, integer: true,
    });
    if (duration > 40) {
        throw new RangeError('Занятие должно длиться от 1 до 40 часов.');
    }
    assertFiniteNumber(students, 'Количество учеников', {
        min: 1, integer: true,
    });
    if (students > 20) {
        throw new RangeError('Количество учеников должно быть от 1 до 20.');
    }
    return rate * duration * students;
}
