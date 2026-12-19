/**
 * Zero-dependency helpers for opt-in Weekly Recurring Time Blocks.
 * Blocks are stored strictly inside plugin data (never as Super Productivity tasks)
 * and rendered in fixed Saturday-to-Friday order (0=Sat .. 6=Fri).
 */

export const TIME_BLOCK_COLORS = [
  '#8e8e93', // Slate
  '#5b8def', // Steel Blue
  '#52b788', // Sage
  '#d99b43', // Amber
  '#d96b6b', // Coral
  '#9b7ede', // Lavender
  '#45a29e', // Teal
];

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const TIME_RE = /^(\d{1,2}):(\d{2})$/;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Return fixed Saturday-first day index (0=Sat, 1=Sun, 2=Mon, 3=Tue, 4=Wed, 5=Thu, 6=Fri)
 * for a Gregorian ISO date string (YYYY-MM-DD).
 */
export function getSatFirstDayIndex(isoStr) {
  if (typeof isoStr !== 'string') {
    throw new RangeError(`Invalid ISO date: "${isoStr}"`);
  }
  const match = ISO_RE.exec(isoStr.trim());
  if (!match) {
    throw new RangeError(`Invalid ISO date: "${isoStr}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid ISO date: "${isoStr}"`);
  }
  return (dt.getUTCDay() + 1) % 7;
}

/**
 * Parse "HH:MM" (00:00 through 24:00) into integer minutes 0..1440.
 * Returns null if invalid.
 */
export function parseTimeToMinutes(hhmm) {
  if (typeof hhmm !== 'string') return null;
  const match = TIME_RE.exec(hhmm.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m)) return null;
  if (m < 0 || m > 59) return null;
  if (h < 0 || h > 24) return null;
  if (h === 24 && m !== 0) return null;
  return h * 60 + m;
}

/**
 * Format integer minutes (0..1440) as "HH:MM".
 */
export function minutesToTime(min) {
  const n = Math.round(Number(min));
  if (!Number.isFinite(n)) return '00:00';
  const clamped = Math.max(0, Math.min(1440, n));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function generateTimeBlockId() {
  return `tb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Validate and normalize a single recurring time block.
 * Returns normalized object or null if invalid.
 */
export function normalizeTimeBlock(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title) return null;

  if (!Array.isArray(raw.days)) return null;
  const daySet = new Set();
  for (const d of raw.days) {
    const n = Number(d);
    if (Number.isInteger(n) && n >= 0 && n <= 6) {
      daySet.add(n);
    }
  }
  const days = Array.from(daySet).sort((a, b) => a - b);
  if (days.length === 0) return null;

  const startMin = Number(raw.startMin);
  const endMin = Number(raw.endMin);
  if (!Number.isInteger(startMin) || !Number.isInteger(endMin)) return null;
  if (startMin < 0 || startMin >= 1440 || endMin <= 0 || endMin > 1440) return null;
  if (endMin <= startMin) return null;

  const rawColor = typeof raw.color === 'string' ? raw.color.trim() : '';
  const color = HEX_COLOR_RE.test(rawColor) ? rawColor.toLowerCase() : TIME_BLOCK_COLORS[0];

  const note = typeof raw.note === 'string' ? raw.note.trim() : '';
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateTimeBlockId();

  return {
    id,
    title,
    days,
    startMin,
    endMin,
    color,
    note,
  };
}

/**
 * Sanitize an unknown list of time blocks into a validated array.
 */
export function sanitizeTimeBlocks(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    const normalized = normalizeTimeBlock(item);
    if (normalized) out.push(normalized);
  }
  return out;
}

/**
 * Return blocks scheduled for dayIndex (0=Sat .. 6=Fri), sorted by startMin, endMin, title.
 */
export function getBlocksForDay(blocks, dayIndex) {
  if (!Array.isArray(blocks) || !Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > 6) {
    return [];
  }
  return blocks
    .filter((b) => b && Array.isArray(b.days) && b.days.includes(dayIndex))
    .slice()
    .sort((a, b) => {
      if (a.startMin !== b.startMin) return a.startMin - b.startMin;
      if (a.endMin !== b.endMin) return a.endMin - b.endMin;
      return String(a.title || '').localeCompare(String(b.title || ''));
    });
}

/**
 * Compute non-overlapping side-by-side lanes for a single day's time blocks
 * using connected overlap clusters.
 * Returns [{ block, lane, totalLanes }].
 */
export function layoutDayBlocks(dayBlocks) {
  if (!Array.isArray(dayBlocks) || dayBlocks.length === 0) return [];

  const sorted = dayBlocks.slice().sort((a, b) => {
    if (a.startMin !== b.startMin) return a.startMin - b.startMin;
    if (a.endMin !== b.endMin) return a.endMin - b.endMin;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });

  const clusters = [];
  let currentCluster = [];
  let clusterEnd = -1;

  for (const block of sorted) {
    if (currentCluster.length === 0) {
      currentCluster.push(block);
      clusterEnd = block.endMin;
    } else if (block.startMin < clusterEnd) {
      currentCluster.push(block);
      if (block.endMin > clusterEnd) clusterEnd = block.endMin;
    } else {
      clusters.push(currentCluster);
      currentCluster = [block];
      clusterEnd = block.endMin;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const results = [];
  for (const cluster of clusters) {
    const laneEnds = [];
    const assignments = [];

    for (const block of cluster) {
      let assignedLane = -1;
      for (let i = 0; i < laneEnds.length; i++) {
        if (laneEnds[i] <= block.startMin) {
          assignedLane = i;
          laneEnds[i] = block.endMin;
          break;
        }
      }
      if (assignedLane === -1) {
        assignedLane = laneEnds.length;
        laneEnds.push(block.endMin);
      }
      assignments.push({ block, lane: assignedLane });
    }

    const totalLanes = laneEnds.length;
    for (const item of assignments) {
      results.push({ block: item.block, lane: item.lane, totalLanes });
    }
  }

  return results;
}
