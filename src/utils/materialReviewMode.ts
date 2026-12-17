/**
 * Scoped frontend view-mode tracker for Section 02《资料协同排查》.
 *
 * - Strictly scoped by `(entitlementScopeSig, taskId)` so tasks across enterprises NEVER collide.
 * - NEVER guesses mode from task titles and NEVER renames or modifies legacy inspection tasks!
 */

const S02_MODE_KEY_PREFIX = 'anxun_zhicha_s02_mode_tasks_v1::';

function readTaskIdSet(scopeSig: string): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(`${S02_MODE_KEY_PREFIX}${scopeSig}`);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    /* ignore */
  }
  return [];
}

export function markTaskAsMaterialReview(scopeSig: string, taskId: string): void {
  if (!taskId) return;
  try {
    const list = readTaskIdSet(scopeSig);
    if (!list.includes(taskId)) {
      list.unshift(taskId);
      globalThis.localStorage?.setItem(
        `${S02_MODE_KEY_PREFIX}${scopeSig}`,
        JSON.stringify(list.slice(0, 100)),
      );
    }
  } catch {
    /* ignore */
  }
}

export function isTaskMaterialReviewMode(scopeSig: string, taskId: string | null | undefined): boolean {
  if (!taskId) return false;
  return readTaskIdSet(scopeSig).includes(taskId);
}
