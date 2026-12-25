import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCalendarMonth,
  calculateCoursePrice,
  calculateTutorPrice,
  formatPrice,
  getDayKind,
  getLastLessonDate,
  getLessonEndTime,
} from '../js/pricing.js';

const simpleCourse = { course_fee_per_hour: 100, total_length: 2, week_length: 1 };
const noDiscounts = '2027-02-01';
const weekdayNoon = '2027-02-02T12:00:00';

test('стоимость курса: контрольный пример и формат цены', () => {
  const course = { course_fee_per_hour: 200, total_length: 8, week_length: 2 };
  const result = calculateCoursePrice(course, {
    startDateTime: '2027-02-01T09:00:00',
    students: 2,
    options: { supplementary: true, assessment: true },
  }, '2026-12-25T12:00:00');
  assert.equal(result.total, 10780);
  assert.equal(result.breakdown.base, 7200);
  assert.equal(result.rules.early_registration, true);
  assert.equal(formatPrice(result.total).replace(/\s+/g, ' '), '10 780 ₽');
});

test('выходные, праздники, утренние и вечерние доплаты', () => {
  const priceAt = (startDateTime, registration = noDiscounts) => calculateCoursePrice(simpleCourse, {
    startDateTime, students: 1,
  }, registration).total;
  assert.equal(getDayKind('2027-02-02T09:00:00'), 'weekday');
  assert.equal(getDayKind('2027-02-06T09:00:00'), 'weekend');
  for (const date of ['2027-01-01', '2027-01-07', '2027-02-23', '2027-03-08', '2027-05-01', '2027-05-09', '2027-06-12', '2027-11-04']) {
    assert.equal(getDayKind(`${date}T12:00:00`), 'holiday', date);
  }
  assert.equal(priceAt('2027-02-02T08:59:00'), 200);
  assert.equal(priceAt('2027-02-02T09:00:00'), 600);
  assert.equal(priceAt('2027-02-02T11:59:00'), 600);
  assert.equal(priceAt('2027-02-02T12:00:00'), 200);
  assert.equal(priceAt('2027-02-02T17:59:00'), 200);
  assert.equal(priceAt('2027-02-02T18:00:00'), 1200);
  assert.equal(priceAt('2027-02-02T20:00:00'), 1200);
  assert.equal(priceAt('2027-02-02T20:01:00'), 200);
  assert.equal(priceAt('2027-02-06T09:00:00'), 700);
});

test('скидки, доплаты и округление итоговой суммы', () => {
  const allOptions = { supplementary: true, personalized: true, excursions: true, assessment: true, interactive: true };
  const course = { course_fee_per_hour: 100, total_length: 2, week_length: 5 };
  const all = calculateCoursePrice(course, {
    startDateTime: weekdayNoon, students: 5, options: allOptions,
  }, '2027-01-02T12:00:00');
  assert.deepEqual(all.rules, { early_registration: true, group_enrollment: true, intensive_course: true });
  assert.equal(all.breakdown.base, 5000);
  assert.equal(all.breakdown.afterPercentages, 8606.25);
  assert.equal(all.breakdown.fixedTotal, 13300);
  assert.equal(all.total, 21906);

  const separately = { supplementary: 2200, personalized: 3200, excursions: 250, assessment: 500, interactive: 300 };
  for (const [key, total] of Object.entries(separately)) {
    const result = calculateCoursePrice(simpleCourse, {
      startDateTime: weekdayNoon, students: 1, options: { [key]: true },
    }, noDiscounts);
    assert.equal(result.total, total, key);
  }
  const price = (item, students) => calculateCoursePrice(item, {
    startDateTime: weekdayNoon, students,
  }, noDiscounts).total;
  assert.equal(price(simpleCourse, 4), 800);
  assert.equal(price(simpleCourse, 5), 850);
  assert.equal(price({ ...simpleCourse, week_length: 4 }, 1), 800);
  assert.equal(price({ ...simpleCourse, week_length: 5 }, 1), 1200);
});

test('даты занятий, конец месяца и ранняя регистрация', () => {
  assert.equal(getLastLessonDate('2025-01-15T09:00:00', 10), '2025-03-19');
  assert.equal(getLastLessonDate('2024-02-28T09:00:00', 2), '2024-03-06');
  assert.deepEqual(getLessonEndTime('18:00', 10), { time: '04:00', daysLater: 1 });
  assert.deepEqual(getLessonEndTime('23:30', 1), { time: '00:30', daysLater: 1 });
  assert.equal(addCalendarMonth('2024-01-31'), '2024-02-29');
  assert.equal(addCalendarMonth('2027-01-31'), '2027-02-28');
  const early = (registrationDate) => calculateCoursePrice(simpleCourse, {
    startDateTime: '2027-02-28T12:00:00', students: 1,
  }, registrationDate).rules.early_registration;
  assert.equal(early('2027-01-31T12:00:00'), true);
  assert.equal(early('2027-02-01T12:00:00'), false);
  assert.equal(early('2027-01-01T12:00:00'), true);
});

test('репетитор и проверка неверных значений', () => {
  assert.equal(calculateTutorPrice({ price_per_hour: 500 }, 2, 3), 3000);
  assert.equal(calculateTutorPrice({ price_per_hour: 700 }, 1, 1), 700);
  assert.throws(() => calculateTutorPrice({ price_per_hour: 500 }, 0, 1), RangeError);
  assert.throws(() => calculateTutorPrice({ price_per_hour: 500 }, 41, 1), RangeError);
  assert.throws(() => calculateTutorPrice({ price_per_hour: 500 }, 1, 21), RangeError);
  assert.throws(() => calculateCoursePrice(simpleCourse, { startDateTime: weekdayNoon, students: 0 }, noDiscounts), RangeError);
  assert.throws(() => calculateCoursePrice(simpleCourse, { startDateTime: weekdayNoon, students: 2.5 }, noDiscounts), RangeError);
  assert.throws(() => calculateCoursePrice(simpleCourse, { startDateTime: '2027-02-30T12:00:00', students: 1 }, noDiscounts), RangeError);
  assert.throws(() => getLastLessonDate('2025-01-15T09:00:00', 0), RangeError);
  assert.throws(() => getLessonEndTime('24:00', 1), RangeError);
});
