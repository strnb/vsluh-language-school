import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OPTION_KEYS,
  addCalendarMonth,
  calculateCoursePrice,
  calculateTutorPrice,
  formatDate,
  formatPrice,
  formatTime,
  getApplicableCourseRules,
  getDayKind,
  getLastLessonDate,
  getLessonEndTime,
  getTodayIso,
  parseIsoDate,
  parseLocalDateTime,
  toIsoDate,
} from '../js/pricing.js';

const plain = (text) => text.replace(/\s+/g, ' ');
const course = { course_fee_per_hour: 200, total_length: 8, week_length: 2 };
const equalCourse = { course_fee_per_hour: 100, total_length: 2, week_length: 1 };
const reg = '2026-12-25T12:00:00';

function price(c, selection, registrationDate = reg) {
  return calculateCoursePrice(c, selection, registrationDate);
}

test('контрольный пример из плана: 10 780 ₽', () => {
  const result = price(course, {
    startDateTime: '2027-02-01T09:00:00',
    students: 2,
    options: { supplementary: true, assessment: true },
  });
  assert.equal(result.total, 10780);
  assert.equal(result.breakdown.base, 7200);
  assert.equal(result.breakdown.morning, 400);
  assert.equal(result.breakdown.evening, 0);
  assert.equal(result.breakdown.dayFactor, 1);
  assert.deepEqual(result.rules, {
    early_registration: true,
    group_enrollment: false,
    intensive_course: false,
  });
  assert.deepEqual(result.options, {
    supplementary: true,
    personalized: false,
    excursions: false,
    assessment: true,
    interactive: false,
  });
  assert.deepEqual(result.breakdown.fixedAddons, {
    supplementary: 4000,
    personalized: 0,
    assessment: 300,
  });
  assert.equal(result.breakdown.afterPercentages, 6480);
  assert.equal(result.breakdown.fixedTotal, 4300);
});

test('будний день, утро 09:00 — ранняя доплата; граница 12:00 не утро', async (t) => {
  await t.test('вторник 09:00', () => {
    const result = price(course, { startDateTime: '2027-02-02T09:00:00', students: 1 });
    assert.equal(result.breakdown.dayKind, 'weekday');
    assert.equal(result.breakdown.morning, 400);
    assert.equal(result.breakdown.base, 3600);
    assert.equal(result.total, 3240);
  });
  await t.test('11:59 ещё утро', () => {
    const result = price(course, { startDateTime: '2027-02-02T11:59:59', students: 1 });
    assert.equal(result.breakdown.morning, 400);
    assert.equal(result.breakdown.evening, 0);
  });
  await t.test('12:00 уже не утро', () => {
    const result = price(course, { startDateTime: '2027-02-02T12:00:00', students: 1 });
    assert.equal(result.breakdown.morning, 0);
    assert.equal(result.breakdown.evening, 0);
    assert.equal(result.breakdown.base, 3200);
  });
  await t.test('08:59 ещё не утро', () => {
    const result = price(course, { startDateTime: '2027-02-02T08:59:00', students: 1 });
    assert.equal(result.breakdown.morning, 0);
    assert.equal(result.breakdown.base, 3200);
  });
});

test('вечерние доплаты: 18:00–20:00 включительно, иначе 0', async (t) => {
  const cases = [
    ['17:59', 0, 2880],
    ['18:00', 1000, 3780],
    ['20:00', 1000, 3780],
    ['20:01', 0, 2880],
  ];
  for (const [time, evening, total] of cases) {
    await t.test(time, () => {
      const result = price(course, { startDateTime: `2027-02-02T${time}:00`, students: 1 });
      assert.equal(result.breakdown.morning, 0);
      assert.equal(result.breakdown.evening, evening);
      assert.equal(result.total, total);
      if (evening) {
        assert.equal(result.breakdown.base, 4200);
      }
    });
  }
});

test('выходные и праздники: коэффициент 1.5, доплата за утро прибавляется до умножения', () => {
  const saturday = price(course, { startDateTime: '2027-02-06T12:00:00', students: 1 });
  assert.equal(saturday.breakdown.dayKind, 'weekend');
  assert.equal(saturday.breakdown.dayFactor, 1.5);
  assert.equal(saturday.breakdown.base, 4800);
  assert.equal(saturday.total, 4320);

  const sunday = price(course, { startDateTime: '2027-02-07T12:00:00', students: 1 });
  assert.equal(sunday.breakdown.dayKind, 'weekend');
  assert.equal(sunday.breakdown.base, 4800);

  const holiday = price(course, { startDateTime: '2027-02-23T12:00:00', students: 1 });
  assert.equal(holiday.breakdown.dayKind, 'holiday');
  assert.equal(holiday.breakdown.dayFactor, 1.5);
  assert.equal(holiday.total, 4320);

  const saturdayMorning = price(course, { startDateTime: '2027-02-06T09:00:00', students: 1 });
  assert.equal(saturdayMorning.breakdown.base, 5200);
  assert.equal(saturdayMorning.breakdown.morning, 400);
  assert.equal(saturdayMorning.total, 4680);
});

test('праздники не зависят от дня недели, переносы не учитываются', () => {
  const holidays = [
    '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04',
    '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08',
    '2027-02-23', '2027-03-08', '2027-05-01', '2027-05-09',
    '2027-06-12', '2027-11-04',
  ];
  for (const date of holidays) {
    assert.equal(getDayKind(`${date}T12:00:00`), 'holiday', date);
  }
  assert.equal(getDayKind('2027-01-09T12:00:00'), 'weekend');
  assert.equal(getDayKind('2027-01-10T12:00:00'), 'weekend');
  assert.equal(getDayKind('2027-02-24T12:00:00'), 'weekday');
  assert.equal(getDayKind('2027-05-10T12:00:00'), 'weekday');
  assert.equal(getDayKind('2027-11-05T12:00:00'), 'weekday');
  assert.equal(getDayKind('2027-02-01'), 'weekday');
});

test('ранняя регистрация: ровно месяц вперёд да, днём позже нет', () => {
  const make = (registrationDate) => getApplicableCourseRules(
    { week_length: 1 }, '2027-02-01T12:00:00', 1, registrationDate,
  ).early_registration;
  assert.equal(make('2027-01-01T23:59:59'), true);
  assert.equal(make('2027-01-01T00:00:00'), true);
  assert.equal(make('2027-01-02T00:00:00'), false);
  assert.equal(make('2027-02-01T09:00:00'), false);
  assert.equal(make(new Date(2027, 0, 1, 23, 30)), true);
  assert.equal(make('2026-12-31T23:59:59.123456'), true);
});

test('конец месяца и високосный год при прибавлении месяца', () => {
  assert.equal(addCalendarMonth('2027-01-31'), '2027-02-28');
  assert.equal(addCalendarMonth('2024-01-31'), '2024-02-29');
  assert.equal(addCalendarMonth('2024-02-29', 12), '2025-02-28');
  assert.equal(addCalendarMonth('2027-03-31', 1), '2027-04-30');
  assert.equal(addCalendarMonth('2027-12-15', 1), '2028-01-15');
  assert.equal(addCalendarMonth('2027-01-31T23:59:59'), '2027-02-28');
  assert.equal(addCalendarMonth(new Date(2027, 0, 31, 23, 30)), '2027-02-28');
  assert.equal(
    getApplicableCourseRules({ week_length: 1 }, '2027-02-28T10:00:00', 1, '2027-01-31T12:00:00').early_registration,
    true,
  );
  assert.equal(
    getApplicableCourseRules({ week_length: 1 }, '2027-02-27T10:00:00', 1, '2027-01-31T12:00:00').early_registration,
    false,
  );
  assert.throws(() => addCalendarMonth('2027-01-31', 1.5), RangeError);
});

test('порог группы: 4 студента нет скидки, 5 — есть, 20 допустимо', () => {
  const rules4 = getApplicableCourseRules({ week_length: 1 }, '2027-02-02T12:00:00', 4, '2027-02-01');
  const rules5 = getApplicableCourseRules({ week_length: 1 }, '2027-02-02T12:00:00', 5, '2027-02-01');
  assert.equal(rules4.group_enrollment, false);
  assert.equal(rules5.group_enrollment, true);
  assert.equal(price(equalCourse, { startDateTime: '2027-02-02T12:00:00', students: 4 }, '2027-02-01').total, 800);
  assert.equal(price(equalCourse, { startDateTime: '2027-02-02T12:00:00', students: 5 }, '2027-02-01').total, 850);
  assert.equal(price(equalCourse, { startDateTime: '2027-02-02T12:00:00', students: 20 }, '2027-02-01').total, 3400);
});

test('порог интенсивности: week_length 4 и 5', () => {
  const low = price({ ...equalCourse, week_length: 4 }, { startDateTime: '2027-02-02T12:00:00', students: 1 }, '2027-02-01');
  const high = price({ ...equalCourse, week_length: 5 }, { startDateTime: '2027-02-02T12:00:00', students: 1 }, '2027-02-01');
  assert.equal(low.rules.intensive_course, false);
  assert.equal(low.total, 800);
  assert.equal(high.rules.intensive_course, true);
  assert.equal(high.total, 1200);
});

test('каждая пользовательская опция по отдельности', () => {
  const baseSelection = { startDateTime: '2027-02-02T12:00:00', students: 1 };
  const expected = {
    supplementary: 2200,
    personalized: 3200,
    excursions: 250,
    assessment: 500,
    interactive: 300,
  };
  for (const key of OPTION_KEYS) {
    const result = price(equalCourse, { ...baseSelection, options: { [key]: true } }, '2027-02-01');
    assert.equal(result.total, expected[key], key);
    assert.equal(result.options[key], true);
    assert.equal(OPTION_KEYS.filter((other) => result.options[other]).length, 1);
  }
});

test('все скидки и надбавки перемножаются, доплаты считаются по базе', () => {
  const c = { course_fee_per_hour: 100, total_length: 2, week_length: 5 };
  const result = price(c, {
    startDateTime: '2027-02-02T12:00:00',
    students: 5,
    options: Object.fromEntries(OPTION_KEYS.map((key) => [key, true])),
  }, '2027-01-02T12:00:00');
  assert.deepEqual(result.rules, {
    early_registration: true,
    group_enrollment: true,
    intensive_course: true,
  });
  assert.equal(result.breakdown.base, 5000);
  assert.ok(Math.abs(result.breakdown.percentageFactor - 1.72125) < 1e-12);
  assert.ok(Math.abs(result.breakdown.afterPercentages - 8606.25) < 1e-9);
  assert.deepEqual(result.breakdown.fixedAddons, {
    supplementary: 10000,
    personalized: 3000,
    assessment: 300,
  });
  assert.equal(result.breakdown.fixedTotal, 13300);
  assert.equal(result.total, 21906);
});

test('проценты применяются к дробной базе, округление один раз в конце', () => {
  const oddRate = { course_fee_per_hour: 100.5, total_length: 1, week_length: 1 };
  const plainResult = price(oddRate, { startDateTime: '2027-02-02T12:00:00', students: 1 }, '2027-02-01');
  assert.equal(plainResult.breakdown.base, 100.5);
  assert.equal(plainResult.total, 101);
  const withEarly = price(oddRate, { startDateTime: '2027-02-02T12:00:00', students: 1 }, '2026-12-25');
  assert.ok(Math.abs(withEarly.breakdown.afterPercentages - 90.45) < 1e-9);
  assert.equal(withEarly.total, 90);
  const fractional = price({ ...oddRate, course_fee_per_hour: 100.45 }, {
    startDateTime: '2027-02-02T12:00:00', students: 1, options: { excursions: true },
  }, '2027-02-01');
  assert.equal(fractional.breakdown.afterPercentages, 125.5625);
  assert.equal(fractional.total, 126);
});

test('по умолчанию опции выключены, исходный курс не изменяется', () => {
  const original = { ...equalCourse };
  const result = price(original, { startDateTime: '2027-02-02T12:00:00', students: 1 }, '2027-02-01');
  assert.deepEqual(original, equalCourse);
  assert.equal(result.rules.intensive_course, false);
  assert.ok(OPTION_KEYS.every((key) => result.options[key] === false));
  assert.equal(result.total, 200);
});

test('проверка входных данных расчёта курса', () => {
  const selection = { startDateTime: '2027-02-02T12:00:00', students: 1 };
  assert.throws(() => price(course, { ...selection, students: 0 }, '2027-02-01'), RangeError);
  assert.throws(() => price(course, { ...selection, students: 21 }, '2027-02-01'), RangeError);
  assert.throws(() => price(course, { ...selection, students: 2.5 }, '2027-02-01'), RangeError);
  assert.throws(() => price(course, { ...selection, students: '2' }, '2027-02-01'), RangeError);
  assert.throws(() => price(course, { ...selection, startDateTime: '2027-02-02' }, '2027-02-01'), TypeError);
  assert.throws(() => price(course, { ...selection, startDateTime: '2027-02-30T12:00:00' }, '2027-02-01'), RangeError);
  assert.throws(() => price(course, { ...selection, options: { excursions: 'да' } }, '2027-02-01'), TypeError);
  assert.throws(() => price(course, { ...selection, options: [] }, '2027-02-01'), TypeError);
  assert.throws(() => price({ ...course, course_fee_per_hour: -1 }, selection, '2027-02-01'), RangeError);
  assert.throws(() => price({ ...course, total_length: 0 }, selection, '2027-02-01'), RangeError);
  assert.throws(() => price({ ...course, week_length: 0 }, selection, '2027-02-01'), RangeError);
  assert.throws(() => price({ ...course, week_length: '2' }, selection, '2027-02-01'), RangeError);
  assert.throws(() => price(null, selection, '2027-02-01'), TypeError);
  assert.throws(() => getApplicableCourseRules(course, '2027-02-02T12:00:00', 21, '2026-12-25'), RangeError);
});

test('дата последнего занятия и пример из рисунка 6', () => {
  assert.equal(getLastLessonDate('2025-01-15T09:00:00', 10), '2025-03-19');
  assert.equal(getLastLessonDate('2025-01-15', 10), '2025-03-19');
  assert.equal(getLastLessonDate('2025-01-15T09:00:00', 1), '2025-01-15');
  assert.equal(getLastLessonDate('2024-02-28T09:00:00', 2), '2024-03-06');
  assert.equal(getLastLessonDate('2026-12-28T09:00:00', 2), '2027-01-04');
  assert.throws(() => getLastLessonDate('2025-01-15T09:00:00', 1.5), RangeError);
  assert.throws(() => getLastLessonDate('2025-01-15T09:00:00', 0), RangeError);
});

test('конец занятия: те же сутки, через полночь и более суток', () => {
  assert.deepEqual(getLessonEndTime('09:00', 2), { time: '11:00', daysLater: 0 });
  assert.deepEqual(getLessonEndTime('18:00', 10), { time: '04:00', daysLater: 1 });
  assert.deepEqual(getLessonEndTime('23:30', 1), { time: '00:30', daysLater: 1 });
  assert.deepEqual(getLessonEndTime('23:00', 25), { time: '00:00', daysLater: 2 });
  assert.deepEqual(getLessonEndTime('09:00', 24), { time: '09:00', daysLater: 1 });
  assert.deepEqual(getLessonEndTime('10:00', 1.5), { time: '11:30', daysLater: 0 });
  assert.throws(() => getLessonEndTime('24:00', 1), RangeError);
  assert.throws(() => getLessonEndTime('09:00', 0), RangeError);
  assert.throws(() => getLessonEndTime('09:00', -2), RangeError);
  assert.throws(() => getLessonEndTime('09:00', Number.NaN), RangeError);
});

test('разбор и форматирование дат без UTC-сдвигов', () => {
  assert.deepEqual(parseLocalDateTime('2027-02-01T09:05:30'), {
    year: 2027, month: 2, day: 1, hour: 9, minute: 5, hasTime: true,
  });
  assert.deepEqual(parseLocalDateTime('2027-02-01'), {
    year: 2027, month: 2, day: 1, hour: null, minute: null, hasTime: false,
  });
  assert.equal(formatDate('2027-02-01T09:00:00'), '01.02.2027');
  assert.equal(formatDate('2027-12-31'), '31.12.2027');
  assert.equal(formatTime('09:05:00'), '09:05');
  assert.equal(formatTime('9:05'), '09:05');
  assert.equal(formatTime('2027-02-01T18:00:00'), '18:00');
  const date = parseIsoDate('2024-02-29T09:00:00');
  assert.equal(date.getHours(), 12);
  assert.equal(toIsoDate(date), '2024-02-29');
  assert.deepEqual(parseLocalDateTime(toIsoDate(new Date(2026, 0, 1, 0, 30))), {
    year: 2026, month: 1, day: 1, hour: null, minute: null, hasTime: false,
  });
  assert.equal(getTodayIso(new Date(2026, 11, 25, 23, 30)), '2026-12-25');
  assert.equal(getTodayIso(new Date(2027, 0, 1, 0, 5)), '2027-01-01');
  assert.equal(plain(formatPrice(10780)), '10 780 ₽');
  assert.equal(plain(formatPrice(0)), '0 ₽');
});

test('некорректные даты и время отклоняются', () => {
  for (const value of ['2027-02-30', '2027-13-01', '2027-00-10', '2027-02-01T24:00', '2027-02-01T09:60', 'next tuesday']) {
    assert.throws(() => parseLocalDateTime(value), /./, value);
  }
  for (const value of [null, undefined, 20270201, new Date()]) {
    assert.throws(() => parseLocalDateTime(value), TypeError);
  }
  assert.throws(() => formatTime('2027-02-01'), TypeError);
  assert.throws(() => parseIsoDate('2027-02-31'), RangeError);
  assert.throws(() => toIsoDate(new Date('invalid')), TypeError);
  assert.throws(() => getTodayIso(new Date('invalid')), TypeError);
  assert.throws(() => formatDate('не дата'), TypeError);
});

test('стоимость занятия с репетитором и проверки диапазонов', () => {
  assert.equal(calculateTutorPrice({ price_per_hour: 500 }, 1, 1), 500);
  assert.equal(calculateTutorPrice({ price_per_hour: 500 }, 2, 3), 3000);
  assert.equal(calculateTutorPrice({ price_per_hour: 500 }, 40, 20), 400000);
  for (const duration of [0, 41, 1.5, -1, '2', Number.NaN]) {
    assert.throws(() => calculateTutorPrice({ price_per_hour: 500 }, duration, 1), RangeError);
  }
  for (const persons of [0, 21, 1.5, -1, '2', Number.NaN]) {
    assert.throws(() => calculateTutorPrice({ price_per_hour: 500 }, 1, persons), RangeError);
  }
  assert.throws(() => calculateTutorPrice({ price_per_hour: -1 }, 1, 1), RangeError);
  assert.throws(() => calculateTutorPrice({ price_per_hour: '500' }, 1, 1), RangeError);
  assert.throws(() => calculateTutorPrice(null, 1, 1), TypeError);
});
