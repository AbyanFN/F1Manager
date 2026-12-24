/**
 * Dual Naming Layer (TASK-01).
 *
 * Development / internal builds use REAL names. To ship a parody build, flip
 * ACTIVE_NAMING_MODE to 'PARODY' — every driver, engineer and sponsor entry
 * already carries its parody identity.
 */
export type NamingMode = 'REAL' | 'PARODY';

/** Dev pakai nama asli; siap rilis tinggal ubah 1 konstanta ini ke 'PARODY'. */
export const ACTIVE_NAMING_MODE: NamingMode = 'REAL';

/** VIP hook: customNameOverrides map disimpan di CareerStateV2 (belum ada UI editor). */
export type CustomNameOverrideMap = Record<string, string>;

export type NameOverrideKind =
  | 'driver'
  | 'driver_surname'
  | 'driver_code'
  | 'car_engineer'
  | 'race_engineer'
  | 'race_engineer_callsign'
  | 'sponsor'
  | 'sponsor_livery';

/** Key namespaced, mis. 'driver:max_verstappen' atau 'sponsor:apex_tech'. */
export function nameOverrideKey(kind: NameOverrideKind, id: string): string {
  return `${kind}:${id}`;
}

function cleanName(value: string | null | undefined): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Pilih PARODY jika mode aktif dan nama parody tersedia; selain itu REAL. */
export function resolveParodyAware(realName: string, parodyName?: string | null): string {
  if (ACTIVE_NAMING_MODE === 'PARODY') {
    const parody = cleanName(parodyName);
    if (parody) return parody;
  }
  return realName;
}

/**
 * Prioritas: customNameOverrides (VIP) → PARODY (jika ACTIVE_NAMING_MODE='PARODY')
 * → REAL.
 *
 * @param realName Nama asli (REAL).
 * @param parodyName Nama plesetan/fiktif (PARODY).
 * @param customNameOverrides Map override dari CareerStateV2.customNameOverrides.
 * @param overrideKey Key namespaced hasil `nameOverrideKey(kind, id)`.
 */
export function resolveDisplayName(
  realName: string,
  parodyName?: string | null,
  customNameOverrides?: CustomNameOverrideMap | null,
  overrideKey?: string | null,
): string {
  const key = cleanName(overrideKey ?? undefined);
  if (key && customNameOverrides) {
    const exact = cleanName(customNameOverrides[key]);
    if (exact) return exact;
    const lower = cleanName(customNameOverrides[key.toLowerCase()]);
    if (lower) return lower;
  }
  return resolveParodyAware(realName, parodyName);
}

/** Cek apakah override VIP tersedia untuk entity tertentu (dipakai UI/debug). */
export function hasCustomNameOverride(
  customNameOverrides: CustomNameOverrideMap | null | undefined,
  kind: NameOverrideKind,
  id: string,
): boolean {
  if (!customNameOverrides) return false;
  const key = nameOverrideKey(kind, id);
  return Boolean(cleanName(customNameOverrides[key]) ?? cleanName(customNameOverrides[key.toLowerCase()]));
}
