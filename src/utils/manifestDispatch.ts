import {assertLegacyCompatible} from './histovivaLegacyGate';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const GITHUB_DISPATCH_JSON_LIMIT = 60000;

export interface SerializedDispatchJson {
  payload: string;
  finalLength: number;
  exceedsLimit: boolean;
}

/**
 * Чистая минифицированная JSON-сериализация рабочего манифеста для GitHub Actions workflow_dispatch:
 * - JSON.stringify(compactManifest) строго без пробелов и отступов;
 * - без кодирования в Base64 / gzip;
 * - проверка лимита 60 000 байт UTF-8 перед отправкой.
 */
export function serializeCompactDispatchJson(
  compactManifest: unknown,
  limit: number = GITHUB_DISPATCH_JSON_LIMIT
): SerializedDispatchJson {
  assertLegacyCompatible(compactManifest);
  const payload = JSON.stringify(compactManifest);
  if (typeof payload !== 'string') throw new Error('Invalid dispatch payload');
  const bytes = new TextEncoder().encode(payload).length;
  return {
    payload,
    finalLength: bytes,
    exceedsLimit: bytes > limit
  };
}
