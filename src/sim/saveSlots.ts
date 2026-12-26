import { DEFAULT_PLAYER_TEAM_SHORT, getTeamById } from '../data/teamsDatabase';
import type { CareerStateV2 } from './careerState';

export const SAVE_SLOTS_REGISTRY_KEY = 'f1manager2026.slots.v1';
export const SAVE_SLOT_IDS = ['slot-1', 'slot-2', 'slot-3', 'slot-4', 'slot-5'] as const;
export type SaveSlotId = (typeof SAVE_SLOT_IDS)[number];

export const SAVE_SLOT_BACKUP_SCHEMA = 'f1manager2026.slot.backup';
export const SAVE_SLOT_BACKUP_VERSION = 1;

export const LEGACY_CAREER_KEY_V2 = 'f1manager2026.career.v2';
export const LEGACY_CAREER_KEY_V1 = 'f1manager2026.career.v1';
export const LEGACY_TYRE_ALLOCATION_KEY = 'f1m_tyre_allocation_v1';
export const LEGACY_PRE_SEASON_TESTING_KEY = 'f1m_pre_season_testing_v1';

const MAX_BACKUP_JSON_BYTES = 5 * 1024 * 1024;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}/;
const MONTHS_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export interface SaveSlotMeta {
  slotId: SaveSlotId;
  label: string;
  occupied: boolean;
  teamId: string;
  teamName: string;
  teamColor: string;
  isCustomTeam: boolean;
  seasonYear: number;
  currentRound: number;
  currentDateIso: string;
  balanceUsd: number;
  updatedAtIso: string;
}

export interface SaveSlotsRegistry {
  version: 1;
  activeSlotId: SaveSlotId;
  slots: Record<SaveSlotId, SaveSlotMeta>;
}

export interface SaveSlotBackupBundle {
  schema: typeof SAVE_SLOT_BACKUP_SCHEMA;
  version: typeof SAVE_SLOT_BACKUP_VERSION;
  exportedAtIso: string;
  sourceSlotId: SaveSlotId;
  meta: SaveSlotMeta;
  career: Record<string, unknown>;
  tyreAllocation: Record<string, unknown> | null;
  preSeasonTesting: Record<string, unknown> | null;
}

export interface ValidateBackupResult {
  ok: boolean;
  error?: string;
  bundle?: SaveSlotBackupBundle;
}

export interface ExportSlotResult {
  ok: boolean;
  slotId: SaveSlotId;
  filename?: string;
  json?: string;
  bundle?: SaveSlotBackupBundle;
  error?: string;
}

export interface ImportSlotResult {
  ok: boolean;
  slotId: SaveSlotId;
  meta?: SaveSlotMeta;
  error?: string;
}

export interface DuplicateSlotResult {
  ok: boolean;
  sourceSlotId: SaveSlotId;
  targetSlotId?: SaveSlotId;
  meta?: SaveSlotMeta;
  error?: string;
}

export interface DeleteSlotResult {
  ok: boolean;
  slotId: SaveSlotId;
  deletedActive: boolean;
  nextActiveSlotId: SaveSlotId;
  error?: string;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function hasStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function isSaveSlotId(v: unknown): v is SaveSlotId {
  return typeof v === 'string' && (SAVE_SLOT_IDS as readonly string[]).includes(v);
}

export function slotNumberFromId(slotId: SaveSlotId): number {
  const idx = SAVE_SLOT_IDS.indexOf(slotId);
  return idx >= 0 ? idx + 1 : 1;
}

export function defaultSlotLabel(slotId: SaveSlotId): string {
  return `Slot ${slotNumberFromId(slotId)}`;
}

export function careerStorageKeyForSlot(slotId: SaveSlotId): string {
  return `f1manager2026.career.slot.${slotId}.v2`;
}

export function tyreAllocationStorageKeyForSlot(slotId: SaveSlotId): string {
  return `f1m_tyre_allocation_slot_${slotId}_v1`;
}

export function preSeasonTestingStorageKeyForSlot(slotId: SaveSlotId): string {
  return `f1m_pre_season_testing_slot_${slotId}_v1`;
}

export function createEmptySlotMeta(slotId: SaveSlotId): SaveSlotMeta {
  return {
    slotId,
    label: defaultSlotLabel(slotId),
    occupied: false,
    teamId: '',
    teamName: '',
    teamColor: '#475569',
    isCustomTeam: false,
    seasonYear: 2026,
    currentRound: 1,
    currentDateIso: '',
    balanceUsd: 0,
    updatedAtIso: '',
  };
}

function createEmptyRegistry(): SaveSlotsRegistry {
  return {
    version: 1,
    activeSlotId: 'slot-1',
    slots: {
      'slot-1': createEmptySlotMeta('slot-1'),
      'slot-2': createEmptySlotMeta('slot-2'),
      'slot-3': createEmptySlotMeta('slot-3'),
      'slot-4': createEmptySlotMeta('slot-4'),
      'slot-5': createEmptySlotMeta('slot-5'),
    },
  };
}

function safeParseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function resolveColor(candidate: unknown, fallback: string): string {
  return typeof candidate === 'string' && HEX_COLOR_RE.test(candidate) ? candidate : fallback;
}

function resolveTeamSummaryFromCareerRecord(data: Record<string, unknown>): {
  teamId: string;
  teamName: string;
  teamColor: string;
  isCustomTeam: boolean;
} {
  const customTeam = isPlainObject(data.customTeam) ? data.customTeam : null;
  if (customTeam && typeof customTeam.short === 'string' && customTeam.short.trim()) {
    const short = customTeam.short.trim();
    const name = typeof customTeam.name === 'string' && customTeam.name.trim() ? customTeam.name.trim() : short;
    const livery = isPlainObject(customTeam.livery) ? customTeam.livery : null;
    const color = resolveColor(livery?.primary, '#00d2ff');
    return { teamId: short, teamName: name, teamColor: color, isCustomTeam: true };
  }

  const rawTeamId = typeof data.playerTeamId === 'string' && data.playerTeamId.trim() ? data.playerTeamId.trim() : DEFAULT_PLAYER_TEAM_SHORT;
  const entry = getTeamById(rawTeamId);
  const overrides = isPlainObject(data.customNameOverrides) ? data.customNameOverrides : null;
  const overrideName = overrides ? overrides[`team:${entry.short}`] : undefined;
  const teamName = typeof overrideName === 'string' && overrideName.trim() ? overrideName.trim() : entry.name;
  let teamColor = entry.color;
  const rawLivery = overrides ? overrides[`team_livery:${entry.short}`] : undefined;
  if (typeof rawLivery === 'string') {
    const parsedLivery = safeParseJson(rawLivery);
    if (isPlainObject(parsedLivery)) {
      teamColor = resolveColor(parsedLivery.primary, entry.color);
    }
  }
  return { teamId: entry.short, teamName, teamColor, isCustomTeam: false };
}

function extractSlotMetaFromCareerRecord(
  slotId: SaveSlotId,
  data: Record<string, unknown>,
  label?: string,
  updatedAtIso?: string,
): SaveSlotMeta {
  if (data.version === 1) {
    const rawRound = Number(data.currentRound);
    const currentRound = Number.isFinite(rawRound) ? Math.min(24, Math.max(1, Math.round(rawRound))) : 4;
    const rawBalance = Number(data.balanceUsd ?? data.cashUsd);
    const balanceUsd = Number.isFinite(rawBalance) ? Math.round(rawBalance) : 0;
    const currentDateIso = typeof data.currentDateIso === 'string' ? data.currentDateIso.slice(0, 10) : '2026-04-06';
    return {
      slotId,
      label: label?.trim() || defaultSlotLabel(slotId),
      occupied: true,
      teamId: DEFAULT_PLAYER_TEAM_SHORT,
      teamName: 'Mercedes-AMG Petronas F1 Team',
      teamColor: '#00d2be',
      isCustomTeam: false,
      seasonYear: 2026,
      currentRound,
      currentDateIso,
      balanceUsd,
      updatedAtIso: updatedAtIso || new Date().toISOString(),
    };
  }

  const team = resolveTeamSummaryFromCareerRecord(data);
  const rawYear = Number(data.seasonYear);
  const seasonYear = Number.isInteger(rawYear) && rawYear >= 2026 && rawYear <= 2150 ? rawYear : 2026;
  const rawRound = Number(data.currentRound);
  const currentRound = Number.isFinite(rawRound) ? Math.min(24, Math.max(1, Math.round(rawRound))) : 1;
  const rawBalance = Number(data.balanceUsd);
  const balanceUsd = Number.isFinite(rawBalance) ? Math.round(rawBalance) : 0;
  const currentDateIso =
    typeof data.currentDateIso === 'string' && ISO_DATE_RE.test(data.currentDateIso)
      ? data.currentDateIso.slice(0, 10)
      : `${seasonYear}-01-01`;

  return {
    slotId,
    label: label?.trim() || defaultSlotLabel(slotId),
    occupied: true,
    teamId: team.teamId,
    teamName: team.teamName,
    teamColor: team.teamColor,
    isCustomTeam: team.isCustomTeam,
    seasonYear,
    currentRound,
    currentDateIso,
    balanceUsd,
    updatedAtIso: updatedAtIso || new Date().toISOString(),
  };
}

function normalizeSlotMeta(slotId: SaveSlotId, raw: unknown): SaveSlotMeta {
  const empty = createEmptySlotMeta(slotId);
  if (!isPlainObject(raw)) return empty;
  if (raw.occupied !== true) {
    return {
      ...empty,
      label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 32) : empty.label,
    };
  }
  const rawYear = Number(raw.seasonYear);
  const rawRound = Number(raw.currentRound);
  const rawBalance = Number(raw.balanceUsd);
  return {
    slotId,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 32) : empty.label,
    occupied: true,
    teamId: typeof raw.teamId === 'string' && raw.teamId.trim() ? (raw.teamId.trim().toUpperCase() === 'APX' ? DEFAULT_PLAYER_TEAM_SHORT : raw.teamId.trim().slice(0, 12)) : DEFAULT_PLAYER_TEAM_SHORT,
    teamName: typeof raw.teamName === 'string' && raw.teamName.trim() ? (raw.teamName.trim() === 'Apex GP Racing' ? 'Mercedes-AMG Petronas F1 Team' : raw.teamName.trim().slice(0, 64)) : 'Mercedes-AMG Petronas F1 Team',
    teamColor: resolveColor(raw.teamColor, '#00d2be'),
    isCustomTeam: raw.isCustomTeam === true,
    seasonYear: Number.isInteger(rawYear) && rawYear >= 2026 && rawYear <= 2150 ? rawYear : 2026,
    currentRound: Number.isFinite(rawRound) ? Math.min(24, Math.max(1, Math.round(rawRound))) : 1,
    currentDateIso:
      typeof raw.currentDateIso === 'string' && ISO_DATE_RE.test(raw.currentDateIso)
        ? raw.currentDateIso.slice(0, 10)
        : '',
    balanceUsd: Number.isFinite(rawBalance) ? Math.round(rawBalance) : 0,
    updatedAtIso: typeof raw.updatedAtIso === 'string' ? raw.updatedAtIso : '',
  };
}

function writeRegistry(registry: SaveSlotsRegistry): void {
  if (!hasStorage()) return;
  try {
    localStorage.setItem(SAVE_SLOTS_REGISTRY_KEY, JSON.stringify(registry));
  } catch {
    // Storage unavailable or full — callers keep operating in memory.
  }
}

// Commit metadata last. If storage fills up halfway, undo writes in reverse order
// while the original values still fit, including data in an occupied destination.
function commitSlot(id: SaveSlotId, career: string, tyres: string | null, testing: string | null, registry: SaveSlotsRegistry) {
  const keys = [careerStorageKeyForSlot(id), tyreAllocationStorageKeyForSlot(id),
    preSeasonTestingStorageKeyForSlot(id), SAVE_SLOTS_REGISTRY_KEY];
  const values = [career, tyres, testing, JSON.stringify(registry)];
  const previous = keys.map(key => localStorage.getItem(key));
  const put = (i: number, value: string | null) => {
    if (value === null) localStorage.removeItem(keys[i]);
    else localStorage.setItem(keys[i], value);
  };
  let i = 0;
  try {
    for (; i < keys.length; i++) put(i, values[i]);
  } catch (err) {
    while (i > 0) { i--; put(i, previous[i]); }
    throw err;
  }
}

function removeLegacyKeys(): void {
  if (!hasStorage()) return;
  try {
    localStorage.removeItem(LEGACY_CAREER_KEY_V2);
    localStorage.removeItem(LEGACY_CAREER_KEY_V1);
    localStorage.removeItem(LEGACY_TYRE_ALLOCATION_KEY);
    localStorage.removeItem(LEGACY_PRE_SEASON_TESTING_KEY);
  } catch {
    // ignore storage errors
  }
}

function migrateLegacyIntoSlot1(registry: SaveSlotsRegistry): boolean {
  if (!hasStorage()) return false;
  const rawV2 = localStorage.getItem(LEGACY_CAREER_KEY_V2);
  const parsedV2 = safeParseJson(rawV2);
  const rawV1 = rawV2 ? null : localStorage.getItem(LEGACY_CAREER_KEY_V1);
  const parsedV1 = rawV1 ? safeParseJson(rawV1) : null;

  let chosenRaw: string | null = null;
  let chosenObj: Record<string, unknown> | null = null;

  if (rawV2 && isPlainObject(parsedV2) && parsedV2.version === 2) {
    chosenRaw = rawV2;
    chosenObj = parsedV2;
  } else {
    const fallbackRawV1 = localStorage.getItem(LEGACY_CAREER_KEY_V1);
    const fallbackParsedV1 = parsedV1 ?? safeParseJson(fallbackRawV1);
    if (fallbackRawV1 && isPlainObject(fallbackParsedV1) && fallbackParsedV1.version === 1) {
      chosenRaw = fallbackRawV1;
      chosenObj = fallbackParsedV1;
    }
  }

  if (!chosenRaw || !chosenObj) return false;

  const targetSlot: SaveSlotId = 'slot-1';
  try {
    const meta = extractSlotMetaFromCareerRecord(targetSlot, chosenObj, defaultSlotLabel(targetSlot));
    const next = { ...registry, activeSlotId: targetSlot, slots: { ...registry.slots, [targetSlot]: meta } };
    commitSlot(targetSlot, chosenRaw, localStorage.getItem(LEGACY_TYRE_ALLOCATION_KEY),
      localStorage.getItem(LEGACY_PRE_SEASON_TESTING_KEY), next);
    Object.assign(registry, next);
    removeLegacyKeys();
    return true;
  } catch {
    return false;
  }
}

export function ensureSaveSlotsInitialized(): SaveSlotsRegistry {
  const empty = createEmptyRegistry();
  if (!hasStorage()) return empty;

  const rawRegistry = localStorage.getItem(SAVE_SLOTS_REGISTRY_KEY);
  const parsed = safeParseJson(rawRegistry);
  if (isPlainObject(parsed) && parsed.version === 1 && isPlainObject(parsed.slots)) {
    let changed = false;
    const activeSlotId: SaveSlotId = isSaveSlotId(parsed.activeSlotId) ? parsed.activeSlotId : 'slot-1';
    if (activeSlotId !== parsed.activeSlotId) changed = true;

    const registry: SaveSlotsRegistry = {
      version: 1,
      activeSlotId,
      slots: {
        'slot-1': normalizeSlotMeta('slot-1', parsed.slots['slot-1']),
        'slot-2': normalizeSlotMeta('slot-2', parsed.slots['slot-2']),
        'slot-3': normalizeSlotMeta('slot-3', parsed.slots['slot-3']),
        'slot-4': normalizeSlotMeta('slot-4', parsed.slots['slot-4']),
        'slot-5': normalizeSlotMeta('slot-5', parsed.slots['slot-5']),
      },
    };

    for (const id of SAVE_SLOT_IDS) {
      const hasData = localStorage.getItem(careerStorageKeyForSlot(id)) !== null;
      if (hasData && !registry.slots[id].occupied) {
        const slotParsed = safeParseJson(localStorage.getItem(careerStorageKeyForSlot(id)));
        if (isPlainObject(slotParsed) && (slotParsed.version === 2 || slotParsed.version === 1)) {
          registry.slots[id] = extractSlotMetaFromCareerRecord(id, slotParsed, registry.slots[id].label);
          changed = true;
        }
      } else if (!hasData && registry.slots[id].occupied) {
        registry.slots[id] = createEmptySlotMeta(id);
        changed = true;
      }
    }

    if (changed) writeRegistry(registry);
    return registry;
  }

  // No valid registry found: check for existing per-slot career keys first.
  const registry = createEmptyRegistry();
  let foundAnySlot = false;
  let firstOccupied: SaveSlotId | null = null;
  for (const id of SAVE_SLOT_IDS) {
    const raw = localStorage.getItem(careerStorageKeyForSlot(id));
    if (!raw) continue;
    const slotParsed = safeParseJson(raw);
    if (isPlainObject(slotParsed) && (slotParsed.version === 2 || slotParsed.version === 1)) {
      registry.slots[id] = extractSlotMetaFromCareerRecord(id, slotParsed, defaultSlotLabel(id));
      foundAnySlot = true;
      if (!firstOccupied) firstOccupied = id;
    }
  }

  if (foundAnySlot && firstOccupied) {
    registry.activeSlotId = firstOccupied;
  } else {
    if (migrateLegacyIntoSlot1(registry)) return registry;
    // Do not seal an empty registry on quota failure. Retry the complete migration later.
    if (localStorage.getItem(LEGACY_CAREER_KEY_V2) || localStorage.getItem(LEGACY_CAREER_KEY_V1)) return registry;
  }

  writeRegistry(registry);
  return registry;
}

export function getActiveSaveSlotId(): SaveSlotId {
  return ensureSaveSlotsInitialized().activeSlotId;
}

export function getActiveSaveSlotMeta(): SaveSlotMeta {
  const reg = ensureSaveSlotsInitialized();
  return { ...reg.slots[reg.activeSlotId] };
}

export function getSaveSlotMeta(slotId: SaveSlotId): SaveSlotMeta {
  const reg = ensureSaveSlotsInitialized();
  return { ...reg.slots[slotId] };
}

export function listSaveSlots(): SaveSlotMeta[] {
  const reg = ensureSaveSlotsInitialized();
  return SAVE_SLOT_IDS.map((id) => ({ ...reg.slots[id] }));
}

export function hasAnyOccupiedSaveSlot(): boolean {
  const reg = ensureSaveSlotsInitialized();
  return SAVE_SLOT_IDS.some((id) => reg.slots[id].occupied);
}

export function setActiveSaveSlotId(slotId: SaveSlotId): SaveSlotsRegistry {
  const reg = ensureSaveSlotsInitialized();
  if (!isSaveSlotId(slotId)) return reg;
  if (reg.activeSlotId !== slotId) {
    reg.activeSlotId = slotId;
    writeRegistry(reg);
  }
  return reg;
}

export function getActiveCareerStorageKey(): string {
  return careerStorageKeyForSlot(getActiveSaveSlotId());
}

export function getActiveTyreAllocationStorageKey(): string {
  return tyreAllocationStorageKeyForSlot(getActiveSaveSlotId());
}

export function getActivePreSeasonTestingStorageKey(): string {
  return preSeasonTestingStorageKeyForSlot(getActiveSaveSlotId());
}

export function syncSlotMetaFromCareer(
  slotId: SaveSlotId,
  career: CareerStateV2,
  label?: string,
): SaveSlotMeta {
  const reg = ensureSaveSlotsInitialized();
  const prevLabel = reg.slots[slotId]?.label;
  const meta = extractSlotMetaFromCareerRecord(
    slotId,
    career as unknown as Record<string, unknown>,
    label ?? prevLabel ?? defaultSlotLabel(slotId),
    new Date().toISOString(),
  );
  reg.slots[slotId] = meta;
  writeRegistry(reg);
  return { ...meta };
}

export function removeSlotIsolatedData(slotId: SaveSlotId): void {
  if (!hasStorage()) return;
  try {
    localStorage.removeItem(careerStorageKeyForSlot(slotId));
    localStorage.removeItem(tyreAllocationStorageKeyForSlot(slotId));
    localStorage.removeItem(preSeasonTestingStorageKeyForSlot(slotId));
  } catch {
    // ignore storage errors
  }
}

export function duplicateSlot(
  sourceSlotId: SaveSlotId,
  targetSlotId?: SaveSlotId,
): DuplicateSlotResult {
  if (!hasStorage()) {
    return { ok: false, sourceSlotId, error: 'Penyimpanan lokal tidak tersedia.' };
  }
  const reg = ensureSaveSlotsInitialized();
  const sourceMeta = reg.slots[sourceSlotId];
  const sourceCareerRaw = localStorage.getItem(careerStorageKeyForSlot(sourceSlotId));
  if (!sourceMeta?.occupied || !sourceCareerRaw) {
    return { ok: false, sourceSlotId, error: 'Slot sumber masih kosong.' };
  }

  let resolvedTarget = targetSlotId;
  if (!resolvedTarget) {
    resolvedTarget = SAVE_SLOT_IDS.find((id) => id !== sourceSlotId && !reg.slots[id].occupied);
  }
  if (!resolvedTarget) {
    return { ok: false, sourceSlotId, error: 'Semua 5 slot sudah terisi. Hapus salah satu slot dulu.' };
  }
  if (resolvedTarget === sourceSlotId) {
    return { ok: false, sourceSlotId, error: 'Slot tujuan harus berbeda dari slot sumber.' };
  }

  try {
    const tyreRaw = localStorage.getItem(tyreAllocationStorageKeyForSlot(sourceSlotId));
    const pstRaw = localStorage.getItem(preSeasonTestingStorageKeyForSlot(sourceSlotId));

    const clonedMeta: SaveSlotMeta = {
      ...sourceMeta,
      slotId: resolvedTarget,
      label: defaultSlotLabel(resolvedTarget),
      occupied: true,
      updatedAtIso: new Date().toISOString(),
    };
    reg.slots[resolvedTarget] = clonedMeta;
    commitSlot(resolvedTarget, sourceCareerRaw, tyreRaw, pstRaw, reg);
    return { ok: true, sourceSlotId, targetSlotId: resolvedTarget, meta: { ...clonedMeta } };
  } catch {
    return { ok: false, sourceSlotId, error: 'Gagal menyalin data (penyimpanan mungkin penuh).' };
  }
}

export function deleteSlot(slotId: SaveSlotId): DeleteSlotResult {
  const reg = ensureSaveSlotsInitialized();
  if (!hasStorage()) {
    return {
      ok: false,
      slotId,
      deletedActive: false,
      nextActiveSlotId: reg.activeSlotId,
      error: 'Penyimpanan lokal tidak tersedia.',
    };
  }
  removeSlotIsolatedData(slotId);
  reg.slots[slotId] = createEmptySlotMeta(slotId);
  const deletedActive = reg.activeSlotId === slotId;
  if (deletedActive) {
    const nextOccupied = SAVE_SLOT_IDS.find((id) => reg.slots[id].occupied);
    reg.activeSlotId = nextOccupied ?? 'slot-1';
  }
  writeRegistry(reg);
  return {
    ok: true,
    slotId,
    deletedActive,
    nextActiveSlotId: reg.activeSlotId,
  };
}

export function formatBackupFilename(slotId: SaveSlotId, teamId: string, seasonYear: number): string {
  const n = slotNumberFromId(slotId);
  const slug = (teamId || 'team')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 12) || 'team';
  const year = Number.isInteger(seasonYear) && seasonYear >= 2026 ? seasonYear : 2026;
  return `f1m-slot-${n}-${slug}-${year}.json`;
}

export function formatSlotUpdatedAt(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const day = d.getDate();
  const mon = MONTHS_SHORT_ID[d.getMonth()] ?? '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${mon} · ${hh}:${mm}`;
}

export function exportSlotJson(slotId: SaveSlotId): ExportSlotResult {
  if (!hasStorage()) {
    return { ok: false, slotId, error: 'Penyimpanan lokal tidak tersedia.' };
  }
  const reg = ensureSaveSlotsInitialized();
  const meta = reg.slots[slotId];
  const rawCareer = localStorage.getItem(careerStorageKeyForSlot(slotId));
  if (!meta?.occupied || !rawCareer) {
    return { ok: false, slotId, error: 'Slot kosong tidak dapat diekspor.' };
  }
  const career = safeParseJson(rawCareer);
  if (!isPlainObject(career) || career.version !== 2) {
    return { ok: false, slotId, error: 'Data karier di slot ini rusak atau tidak valid.' };
  }
  const tyreParsed = safeParseJson(localStorage.getItem(tyreAllocationStorageKeyForSlot(slotId)));
  const pstParsed = safeParseJson(localStorage.getItem(preSeasonTestingStorageKeyForSlot(slotId)));

  const bundle: SaveSlotBackupBundle = {
    schema: SAVE_SLOT_BACKUP_SCHEMA,
    version: SAVE_SLOT_BACKUP_VERSION,
    exportedAtIso: new Date().toISOString(),
    sourceSlotId: slotId,
    meta: { ...meta },
    career,
    tyreAllocation: isPlainObject(tyreParsed) ? tyreParsed : null,
    preSeasonTesting: isPlainObject(pstParsed) ? pstParsed : null,
  };
  const filename = formatBackupFilename(slotId, meta.teamId, meta.seasonYear);
  return {
    ok: true,
    slotId,
    filename,
    json: JSON.stringify(bundle, null, 2),
    bundle,
  };
}

function validateTyreAllocationRecord(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (!isPlainObject(raw)) return 'Format tyreAllocation tidak valid.';
  if (!Number.isInteger(raw.round) || (raw.round as number) < 1 || (raw.round as number) > 24) {
    return 'Field tyreAllocation.round harus bilangan bulat 1–24.';
  }
  if (typeof raw.isSprint !== 'boolean') {
    return 'Field tyreAllocation.isSprint harus boolean.';
  }
  if (!Array.isArray(raw.drivers) || raw.drivers.length === 0) {
    return 'Field tyreAllocation.drivers harus array tidak kosong.';
  }
  for (const drv of raw.drivers) {
    if (!isPlainObject(drv) || !Array.isArray(drv.sets)) {
      return 'Setiap entry tyreAllocation.drivers wajib memiliki array sets.';
    }
  }
  return null;
}

function validatePreSeasonTestingRecord(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (!isPlainObject(raw)) return 'Format preSeasonTesting tidak valid.';
  if (!Number.isInteger(raw.seasonYear) || (raw.seasonYear as number) < 2026 || (raw.seasonYear as number) > 2150) {
    return 'Field preSeasonTesting.seasonYear tidak valid.';
  }
  if (typeof raw.enabled !== 'boolean') {
    return 'Field preSeasonTesting.enabled harus boolean.';
  }
  if (!Array.isArray(raw.days)) {
    return 'Field preSeasonTesting.days harus array.';
  }
  return null;
}

function validateCustomTeamRecord(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (!isPlainObject(raw)) return 'Field career.customTeam tidak valid.';
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    return 'Field career.customTeam.name wajib diisi.';
  }
  if (typeof raw.short !== 'string' || !raw.short.trim()) {
    return 'Field career.customTeam.short wajib diisi.';
  }
  if (!isPlainObject(raw.livery)) {
    return 'Field career.customTeam.livery wajib objek warna.';
  }
  for (const key of ['primary', 'secondary', 'accent'] as const) {
    const val = raw.livery[key];
    if (typeof val !== 'string' || !HEX_COLOR_RE.test(val)) {
      return `Field career.customTeam.livery.${key} harus format hex #RRGGBB.`;
    }
  }
  return null;
}

export function validateSaveSlotBackup(rawJson: string): ValidateBackupResult {
  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    return { ok: false, error: 'File backup kosong.' };
  }
  if (rawJson.length > MAX_BACKUP_JSON_BYTES) {
    return { ok: false, error: 'Ukuran file backup melebihi batas 5 MB.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch {
    return { ok: false, error: 'File bukan JSON yang valid (corrupt / terpotong).' };
  }
  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Struktur root JSON harus berupa objek.' };
  }
  if (parsed.schema !== SAVE_SLOT_BACKUP_SCHEMA) {
    return { ok: false, error: 'Skema backup tidak dikenali (bukan backup F1 Manager 2026).' };
  }
  if (parsed.version !== SAVE_SLOT_BACKUP_VERSION) {
    return { ok: false, error: `Versi backup tidak didukung (${String(parsed.version)}).` };
  }

  const career = parsed.career;
  if (!isPlainObject(career)) {
    return { ok: false, error: 'Objek career tidak ditemukan di dalam backup.' };
  }
  if (career.version !== 2) {
    return { ok: false, error: `Versi karier tidak didukung (${String(career.version)}).` };
  }
  if (typeof career.playerTeamId !== 'string' || !career.playerTeamId.trim()) {
    return { ok: false, error: 'Field career.playerTeamId tidak valid.' };
  }
  if (!Number.isInteger(career.seasonYear) || (career.seasonYear as number) < 2026 || (career.seasonYear as number) > 2150) {
    return { ok: false, error: 'Field career.seasonYear harus bilangan bulat 2026–2150.' };
  }
  if (!Number.isInteger(career.currentRound) || (career.currentRound as number) < 1 || (career.currentRound as number) > 24) {
    return { ok: false, error: 'Field career.currentRound harus bilangan bulat 1–24.' };
  }
  if (typeof career.currentDateIso !== 'string' || !ISO_DATE_RE.test(career.currentDateIso)) {
    return { ok: false, error: 'Field career.currentDateIso harus format YYYY-MM-DD.' };
  }
  if (typeof career.balanceUsd !== 'number' || !Number.isFinite(career.balanceUsd)) {
    return { ok: false, error: 'Field career.balanceUsd harus angka valid.' };
  }
  if (!isPlainObject(career.activeSeats)) {
    return { ok: false, error: 'Field career.activeSeats tidak valid.' };
  }
  if (
    typeof career.activeSeats.car1DriverId !== 'string' || !career.activeSeats.car1DriverId.trim() ||
    typeof career.activeSeats.car2DriverId !== 'string' || !career.activeSeats.car2DriverId.trim()
  ) {
    return { ok: false, error: 'Field career.activeSeats wajib memiliki car1DriverId & car2DriverId.' };
  }
  if (!isPlainObject(career.facilities)) {
    return { ok: false, error: 'Field career.facilities tidak valid.' };
  }

  const customTeamErr = validateCustomTeamRecord(career.customTeam);
  if (customTeamErr) return { ok: false, error: customTeamErr };

  const tyreErr = validateTyreAllocationRecord(parsed.tyreAllocation);
  if (tyreErr) return { ok: false, error: tyreErr };

  const pstErr = validatePreSeasonTestingRecord(parsed.preSeasonTesting);
  if (pstErr) return { ok: false, error: pstErr };

  const sourceSlotId: SaveSlotId = isSaveSlotId(parsed.sourceSlotId) ? parsed.sourceSlotId : 'slot-1';
  const meta = extractSlotMetaFromCareerRecord(
    sourceSlotId,
    career,
    isPlainObject(parsed.meta) && typeof parsed.meta.label === 'string' ? parsed.meta.label : undefined,
    typeof parsed.exportedAtIso === 'string' ? parsed.exportedAtIso : new Date().toISOString(),
  );

  return {
    ok: true,
    bundle: {
      schema: SAVE_SLOT_BACKUP_SCHEMA,
      version: SAVE_SLOT_BACKUP_VERSION,
      exportedAtIso: typeof parsed.exportedAtIso === 'string' ? parsed.exportedAtIso : new Date().toISOString(),
      sourceSlotId,
      meta,
      career,
      tyreAllocation: isPlainObject(parsed.tyreAllocation) ? parsed.tyreAllocation : null,
      preSeasonTesting: isPlainObject(parsed.preSeasonTesting) ? parsed.preSeasonTesting : null,
    },
  };
}

export function importSlotJson(targetSlotId: SaveSlotId, rawJson: string): ImportSlotResult {
  if (!isSaveSlotId(targetSlotId)) {
    return { ok: false, slotId: targetSlotId, error: 'ID slot tujuan tidak valid.' };
  }
  if (!hasStorage()) {
    return { ok: false, slotId: targetSlotId, error: 'Penyimpanan lokal tidak tersedia.' };
  }
  const validation = validateSaveSlotBackup(rawJson);
  if (!validation.ok || !validation.bundle) {
    return { ok: false, slotId: targetSlotId, error: validation.error ?? 'Backup tidak valid.' };
  }

  const { bundle } = validation;
  const reg = ensureSaveSlotsInitialized();
  try {
    const updatedMeta = extractSlotMetaFromCareerRecord(
      targetSlotId,
      bundle.career,
      defaultSlotLabel(targetSlotId),
      new Date().toISOString(),
    );
    reg.slots[targetSlotId] = updatedMeta;
    commitSlot(targetSlotId, JSON.stringify(bundle.career),
      bundle.tyreAllocation ? JSON.stringify(bundle.tyreAllocation) : null,
      bundle.preSeasonTesting ? JSON.stringify(bundle.preSeasonTesting) : null, reg);
    return { ok: true, slotId: targetSlotId, meta: { ...updatedMeta } };
  } catch {
    return { ok: false, slotId: targetSlotId, error: 'Gagal menyimpan backup (penyimpanan mungkin penuh).' };
  }
}

export function findFirstEmptySaveSlot(): SaveSlotId | null {
  const reg = ensureSaveSlotsInitialized();
  return SAVE_SLOT_IDS.find((id) => !reg.slots[id].occupied) ?? null;
}
