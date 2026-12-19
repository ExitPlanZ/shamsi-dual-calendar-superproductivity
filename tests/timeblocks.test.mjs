import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TIME_BLOCK_COLORS,
  getBlocksForDay,
  getSatFirstDayIndex,
  layoutDayBlocks,
  minutesToTime,
  normalizeTimeBlock,
  parseTimeToMinutes,
  sanitizeTimeBlocks,
} from '../plugins/shamsi-dual-calendar/timeblocks.js';

test('parseTimeToMinutes and minutesToTime handle valid and invalid inputs', () => {
  assert.equal(parseTimeToMinutes('00:00'), 0);
  assert.equal(parseTimeToMinutes('09:30'), 570);
  assert.equal(parseTimeToMinutes('23:59'), 1439);
  assert.equal(parseTimeToMinutes('24:00'), 1440);
  assert.equal(parseTimeToMinutes('24:01'), null);
  assert.equal(parseTimeToMinutes('25:00'), null);
  assert.equal(parseTimeToMinutes('12:60'), null);
  assert.equal(parseTimeToMinutes('invalid'), null);
  assert.equal(parseTimeToMinutes(''), null);
  assert.equal(parseTimeToMinutes(null), null);

  assert.equal(minutesToTime(0), '00:00');
  assert.equal(minutesToTime(570), '09:30');
  assert.equal(minutesToTime(1440), '24:00');
  assert.equal(minutesToTime(-10), '00:00');
  assert.equal(minutesToTime(1500), '24:00');
});

test('getSatFirstDayIndex returns fixed Sat=0..Fri=6 indices across a full week', () => {
  // 2026-12-12 is Saturday
  assert.equal(getSatFirstDayIndex('2026-12-12'), 0); // Sat
  assert.equal(getSatFirstDayIndex('2026-12-13'), 1); // Sun
  assert.equal(getSatFirstDayIndex('2026-12-14'), 2); // Mon
  assert.equal(getSatFirstDayIndex('2026-12-15'), 3); // Tue
  assert.equal(getSatFirstDayIndex('2026-12-16'), 4); // Wed
  assert.equal(getSatFirstDayIndex('2026-12-17'), 5); // Thu
  assert.equal(getSatFirstDayIndex('2026-12-18'), 6); // Fri

  assert.throws(() => getSatFirstDayIndex('not-a-date'), RangeError);
  assert.throws(() => getSatFirstDayIndex('2025-02-29'), RangeError);
});

test('normalizeTimeBlock and sanitizeTimeBlocks validate, deduplicate, and sort days', () => {
  const valid = normalizeTimeBlock({
    title: '  Deep Work  ',
    days: [4, 0, 2, 0, 9, -1, 'invalid'],
    startMin: 540,
    endMin: 660,
    color: '#5B8DEF',
    note: '  Focus session  ',
  });

  assert.ok(valid);
  assert.equal(valid.title, 'Deep Work');
  assert.deepEqual(valid.days, [0, 2, 4]);
  assert.equal(valid.startMin, 540);
  assert.equal(valid.endMin, 660);
  assert.equal(valid.color, '#5b8def');
  assert.equal(valid.note, 'Focus session');
  assert.ok(valid.id.length > 0);

  // Default color when invalid
  const defaultColor = normalizeTimeBlock({
    id: 'b1',
    title: 'Gym',
    days: [6],
    startMin: 1080,
    endMin: 1140,
    color: 'not-a-hex',
  });
  assert.equal(defaultColor.color, TIME_BLOCK_COLORS[0]);

  // Rejected cases
  assert.equal(normalizeTimeBlock({ title: '   ', days: [0], startMin: 60, endMin: 120 }), null);
  assert.equal(normalizeTimeBlock({ title: 'X', days: [], startMin: 60, endMin: 120 }), null);
  assert.equal(normalizeTimeBlock({ title: 'X', days: [7], startMin: 60, endMin: 120 }), null);
  assert.equal(normalizeTimeBlock({ title: 'X', days: [0], startMin: 120, endMin: 120 }), null);
  assert.equal(normalizeTimeBlock({ title: 'X', days: [0], startMin: 180, endMin: 120 }), null);
  assert.equal(normalizeTimeBlock({ title: 'X', days: [0], startMin: -5, endMin: 60 }), null);
  assert.equal(normalizeTimeBlock({ title: 'X', days: [0], startMin: 60, endMin: 1441 }), null);

  const sanitized = sanitizeTimeBlocks([valid, null, { title: '', days: [0], startMin: 0, endMin: 60 }, defaultColor]);
  assert.equal(sanitized.length, 2);
  assert.deepEqual(sanitizeTimeBlocks('not-an-array'), []);
});

test('getBlocksForDay filters by day index and sorts by start, end, title', () => {
  const blocks = [
    { id: 'c', title: 'Lunch', days: [0, 1], startMin: 720, endMin: 780 },
    { id: 'a', title: 'Beta', days: [0], startMin: 540, endMin: 660 },
    { id: 'b', title: 'Alpha', days: [0], startMin: 540, endMin: 600 },
    { id: 'd', title: 'Only Tue', days: [3], startMin: 600, endMin: 660 },
  ];

  const satBlocks = getBlocksForDay(blocks, 0);
  assert.deepEqual(
    satBlocks.map((b) => b.id),
    ['b', 'a', 'c']
  );

  assert.deepEqual(
    getBlocksForDay(blocks, 3).map((b) => b.id),
    ['d']
  );
  assert.deepEqual(getBlocksForDay(blocks, 6), []);
});

test('layoutDayBlocks computes non-overlapping lanes for clusters', () => {
  // Non-overlapping
  const single = layoutDayBlocks([
    { id: '1', title: 'A', startMin: 540, endMin: 600 },
    { id: '2', title: 'B', startMin: 600, endMin: 660 },
  ]);
  assert.equal(single.length, 2);
  assert.equal(single[0].lane, 0);
  assert.equal(single[0].totalLanes, 1);
  assert.equal(single[1].lane, 0);
  assert.equal(single[1].totalLanes, 1);

  // 2-way overlap
  const twoWay = layoutDayBlocks([
    { id: '1', title: 'A', startMin: 540, endMin: 660 },
    { id: '2', title: 'B', startMin: 600, endMin: 720 },
  ]);
  assert.equal(twoWay.length, 2);
  assert.deepEqual(
    twoWay.map((x) => ({ id: x.block.id, lane: x.lane, total: x.totalLanes })),
    [
      { id: '1', lane: 0, total: 2 },
      { id: '2', lane: 1, total: 2 },
    ]
  );

  // 3-way overlap cluster + separate later block
  const threeWay = layoutDayBlocks([
    { id: '1', title: 'A', startMin: 540, endMin: 720 },
    { id: '2', title: 'B', startMin: 570, endMin: 630 },
    { id: '3', title: 'C', startMin: 600, endMin: 690 },
    { id: '4', title: 'D', startMin: 800, endMin: 860 },
  ]);
  assert.equal(threeWay.length, 4);
  const byId = new Map(threeWay.map((x) => [x.block.id, x]));
  assert.equal(byId.get('1').totalLanes, 3);
  assert.equal(byId.get('2').totalLanes, 3);
  assert.equal(byId.get('3').totalLanes, 3);
  assert.equal(byId.get('1').lane, 0);
  assert.equal(byId.get('2').lane, 1);
  assert.equal(byId.get('3').lane, 2);
  assert.equal(byId.get('4').lane, 0);
  assert.equal(byId.get('4').totalLanes, 1);
});
