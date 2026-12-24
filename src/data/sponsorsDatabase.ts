export type SponsorTier = 'TITLE' | 'PRINCIPAL' | 'TECHNICAL' | 'ASSOCIATE';
export type SponsorTargetKind =
  | 'TOP_3'
  | 'TOP_5'
  | 'POINTS_BOTH'
  | 'Q3_BOTH'
  | 'PODIUM'
  | 'FASTEST_PIT'
  | 'STREAK_POINTS';

export interface SponsorTechPerk {
  label: string;
  mfgDiscountPct?: number;
  rdSpeedPct?: number;
}

export interface SponsorDbEntry {
  id: string;
  name: string;
  parodyName: string;
  liveryText: string; // maks 8–10 huruf kapital
  parodyLiveryText: string;
  industry: string;
  tier: SponsorTier;
  brandColor: string;
  minReputation: number; // 20..88
  upfrontUsd: number;
  perRaceUsd: number;
  targetKind: SponsorTargetKind;
  targetLabel: string;
  targetBonusUsd: number;
  missPenaltyUsd: number;
  obligationTitle: string;
  obligationPayUsd: number;
  techPerk?: SponsorTechPerk;
}

type SponsorRaw = [
  string, // id
  string, // name
  string, // liveryText
  string, // industry
  SponsorTier,
  string, // brandColor
  number, // minReputation
  number, // upfrontUsd
  number, // perRaceUsd
  SponsorTargetKind,
  string, // targetLabel
  number, // targetBonusUsd
  number, // missPenaltyUsd
  string, // obligationTitle
  number, // obligationPayUsd
  SponsorTechPerk?,
];

const M = 1_000_000;
const K = 1_000;

const SPONSORS_RAW: SponsorRaw[] = [
  // ===== TITLE (6) → sidepodText =====
  ['apex_tech', 'Apex Tech', 'APEX', 'Cloud & AI', 'TITLE', '#00d2ff', 30, 14 * M, 1.2 * M, 'TOP_3', 'Finish on the Podium', 2.5 * M, 0.8 * M, 'Apex Tech Innovation Summit', 450 * K],
  ['orbit_telecom', 'Orbit Telecom', 'ORBIT', 'Telecommunications', 'TITLE', '#e11d48', 62, 16 * M, 1.4 * M, 'TOP_5', 'Both Cars in the Top 5', 1.8 * M, 0.6 * M, 'Orbit Fan Festival', 420 * K],
  ['nordvolta', 'NordVolta Energy', 'NORDVOLT', 'Energy & EV', 'TITLE', '#16a34a', 72, 18 * M, 1.6 * M, 'PODIUM', 'Grand Prix Podium Finish', 3.0 * M, 1.0 * M, 'NordVolta E-Prix Showcase', 520 * K],
  ['solstice_air', 'Solstice Airways', 'SOLSTICE', 'Aviation', 'TITLE', '#0ea5e9', 58, 12 * M, 1.0 * M, 'TOP_5', 'Both Cars in the Top 5', 1.5 * M, 0.5 * M, 'Solstice Global Media Day', 380 * K],
  ['vantage_fin', 'Vantage Financial', 'VANTAGE', 'Finance', 'TITLE', '#facc15', 80, 22 * M, 1.8 * M, 'TOP_3', 'Finish on the Podium', 3.5 * M, 1.2 * M, 'Vantage Board Gala', 600 * K],
  ['kronos_oil', 'Kronos Lubricants', 'KRONOS', 'Lubricants', 'TITLE', '#dc2626', 66, 15 * M, 1.3 * M, 'PODIUM', 'Grand Prix Podium Finish', 2.8 * M, 0.9 * M, 'Kronos Pitwall Meet & Greet', 400 * K],
  // ===== PRINCIPAL (6) → rearWingText =====
  ['pulsepay', 'PulsePay', 'PULSEPAY', 'Fintech', 'PRINCIPAL', '#7c3aed', 45, 6 * M, 550 * K, 'POINTS_BOTH', 'Double Points Finish', 1.2 * M, 350 * K, 'PulsePay Digital Fan Zone', 300 * K],
  ['heliowear', 'HelioWear', 'HELIO', 'Apparel', 'PRINCIPAL', '#f97316', 40, 5 * M, 450 * K, 'TOP_5', 'Both Cars in the Top 5', 0.9 * M, 250 * K, 'HelioWear Fashion Launch', 260 * K],
  ['lumenelec', 'Lumen Electric', 'LUMEN', 'Electric Mobility', 'PRINCIPAL', '#22d3ee', 55, 7 * M, 600 * K, 'POINTS_BOTH', 'Double Points Finish', 1.3 * M, 400 * K, 'Lumen Charging Hub Opening', 320 * K],
  ['aeroprime', 'AeroPrime', 'AEROPR', 'Aerospace', 'PRINCIPAL', '#64748b', 50, 5.5 * M, 500 * K, 'Q3_BOTH', 'Both Cars into Q3', 1.0 * M, 300 * K, 'AeroPrime Technology Expo', 280 * K],
  ['stratos_food', 'Stratos Foods', 'STRATOS', 'Consumer Goods', 'PRINCIPAL', '#eab308', 35, 4.2 * M, 400 * K, 'TOP_5', 'Both Cars in the Top 5', 0.8 * M, 220 * K, 'Stratos Trackside Kitchen', 220 * K],
  ['zephyr_sport', 'Zephyr Sportswear', 'ZEPHYR', 'Sportswear', 'PRINCIPAL', '#3b82f6', 42, 4.8 * M, 420 * K, 'STREAK_POINTS', 'Three Straight Points Weekends', 0.85 * M, 240 * K, 'Zephyr Athlete Camp', 240 * K],
  // ===== TECHNICAL (6) → noseText + techPerk =====
  ['quantumflow', 'QuantumFlow CFD', 'QFLOW', 'Simulation Software', 'TECHNICAL', '#a855f7', 40, 4 * M, 380 * K, 'Q3_BOTH', 'Both Cars into Q3', 750 * K, 200 * K, 'QuantumFlow Developer Lab', 200 * K, { label: 'Simulation Credits · -12% R&D Cost', rdSpeedPct: 12 }],
  ['titanforge', 'TitanForge Metals', 'TITAN', 'Advanced Materials', 'TECHNICAL', '#94a3b8', 48, 4.5 * M, 400 * K, 'POINTS_BOTH', 'Double Points Finish', 850 * K, 220 * K, 'TitanForge Factory Tour', 230 * K, { label: 'Rapid Prototyping · -15% Manufacturing Cost', mfgDiscountPct: 15 }],
  ['cryocore', 'CryoCore Cooling', 'CRYOCORE', 'Thermal Systems', 'TECHNICAL', '#38bdf8', 52, 5 * M, 420 * K, 'TOP_5', 'Both Cars in the Top 5', 900 * K, 250 * K, 'CryoCore Thermal Clinic', 250 * K, { label: 'Thermal Lab · -10% Manufacturing Cost', mfgDiscountPct: 10 }],
  ['veridian_carbon', 'Veridian Composites', 'VERIDIAN', 'Composites', 'TECHNICAL', '#10b981', 44, 4.2 * M, 380 * K, 'Q3_BOTH', 'Both Cars into Q3', 750 * K, 200 * K, 'Veridian Composite Forum', 210 * K, { label: 'Carbon Lab · -8% R&D Cost', rdSpeedPct: 8 }],
  ['fluxgrid', 'FluxGrid Energy', 'FLUXGRID', 'Smart Grid', 'TECHNICAL', '#f59e0b', 38, 3.8 * M, 350 * K, 'POINTS_BOTH', 'Double Points Finish', 700 * K, 180 * K, 'FluxGrid Energy Forum', 190 * K, { label: 'Micro-Grid Test Rig · -12% R&D Cost', rdSpeedPct: 12 }],
  ['precision_tools', 'Apex Precision Tools', 'PRECISION', 'Precision Engineering', 'TECHNICAL', '#0f766e', 36, 3.5 * M, 320 * K, 'FASTEST_PIT', 'Fastest Pit Stop of the Weekend', 600 * K, 160 * K, 'Precision Pit Crew Challenge', 180 * K, { label: 'Pit Tooling · -10% Manufacturing Cost', mfgDiscountPct: 10 }],
  // ===== ASSOCIATE (6) → stable income, no primary decal slot =====
  ['alpen_spring', 'Alpen Spring Water', 'ALPEN', 'Beverages', 'ASSOCIATE', '#60a5fa', 20, 1.2 * M, 160 * K, 'TOP_5', 'Both Cars in the Top 5', 350 * K, 80 * K, 'Alpen Spring Hydration Day', 120 * K],
  ['urban_thread', 'Urban Thread', 'URBAN', 'Fashion', 'ASSOCIATE', '#ec4899', 22, 1.0 * M, 140 * K, 'POINTS_BOTH', 'Double Points Finish', 300 * K, 70 * K, 'Urban Thread Pop-Up', 100 * K],
  ['swiftlog', 'SwiftLog Freight', 'SWIFTLOG', 'Logistics', 'ASSOCIATE', '#f97316', 28, 1.5 * M, 180 * K, 'POINTS_BOTH', 'Double Points Finish', 350 * K, 80 * K, 'SwiftLog Paddock Logistics Tour', 130 * K],
  ['cloudpeak', 'CloudPeak Hosting', 'CLOUDPK', 'Cloud Services', 'ASSOCIATE', '#6366f1', 25, 1.3 * M, 160 * K, 'Q3_BOTH', 'Both Cars into Q3', 320 * K, 75 * K, 'CloudPeak Data Center Day', 110 * K],
  ['luna_cosmetics', 'Luna Cosmetics', 'LUNA', 'Beauty', 'ASSOCIATE', '#d946ef', 30, 1.6 * M, 200 * K, 'TOP_5', 'Both Cars in the Top 5', 400 * K, 90 * K, 'Luna Glamour Lounge', 150 * K],
  ['terrafarm', 'TerraFarm Organic', 'TERRA', 'Agriculture', 'ASSOCIATE', '#84cc16', 24, 1.1 * M, 150 * K, 'STREAK_POINTS', 'Three Straight Points Weekends', 300 * K, 70 * K, 'TerraFarm Harvest Event', 105 * K],
];

/**
 * Parody brand identities (TASK-01 Dual Naming Layer).
 * Format: id -> [parodyName, parodyLiveryText].
 */
const SPONSOR_PARODY_NAMES: Record<string, [string, string]> = {
  apex_tech: ['Vertex Tech', 'VERTEX'],
  orbit_telecom: ['Orbital Tone', 'ORBITONE'],
  nordvolta: ['NordWatt Energy', 'NORDWATT'],
  solstice_air: ['Solstice Skies', 'SOLSKY'],
  vantage_fin: ['Vertigo Financial', 'VERTIGO'],
  kronos_oil: ['Kronix Lubricants', 'KRONIX'],
  pulsepay: ['PulsePenny', 'PULSPEN'],
  heliowear: ['HelioGear', 'HELIOGR'],
  lumenelec: ['Lumin Electric', 'LUMIN'],
  aeroprime: ['AeroPrism', 'AEROPRM'],
  stratos_food: ['Stratos Feasts', 'STRATF'],
  zephyr_sport: ['Zephyr Sweats', 'ZEPHYRZ'],
  quantumflow: ['QuantaFlow Sim', 'QFLOWS'],
  titanforge: ['TitanForge Alloys', 'TITANAL'],
  cryocore: ['CryoCore Chillers', 'CRYOCLD'],
  veridian_carbon: ['Viridian Composites', 'VIRIDIAN'],
  fluxgrid: ['FluxGrid Power', 'FLUXPWR'],
  precision_tools: ['Apex Precision Works', 'PRECISN'],
  alpen_spring: ['Alpen Springs', 'ALPENNA'],
  urban_thread: ['Urban Thred', 'URBNTHR'],
  swiftlog: ['SwiftLog Cargo', 'SWIFTCGO'],
  cloudpeak: ['CloudPeak Servers', 'CLOUDVX'],
  luna_cosmetics: ['Lunar Cosmetics', 'LUNAR'],
  terrafarm: ['TerraFarm Harvest', 'TERRAV'],
};

function buildSponsorParody(id: string, name: string, liveryText: string): [string, string] {
  const curated = SPONSOR_PARODY_NAMES[id];
  if (curated) return curated;
  const tokens = name.trim().split(/\s+/);
  const last = tokens[tokens.length - 1] ?? 'Brand';
  const parodyName = [...tokens.slice(0, -1), `${last}x`].join(' ');
  const parodyLivery = `${liveryText.replace(/[^A-Za-z0-9]/g, '').slice(0, 7)}X`.toUpperCase();
  return [parodyName, parodyLivery];
}

function buildSponsor(row: SponsorRaw): SponsorDbEntry {
  const [id, name, liveryText, industry, tier, brandColor, minReputation, upfrontUsd, perRaceUsd, targetKind, targetLabel, targetBonusUsd, missPenaltyUsd, obligationTitle, obligationPayUsd, techPerk] = row;
  const [parodyName, parodyLiveryText] = buildSponsorParody(id, name, liveryText);
  return {
    id,
    name,
    parodyName,
    liveryText,
    parodyLiveryText,
    industry,
    tier,
    brandColor,
    minReputation,
    upfrontUsd,
    perRaceUsd,
    targetKind,
    targetLabel,
    targetBonusUsd,
    missPenaltyUsd,
    obligationTitle,
    obligationPayUsd,
    techPerk,
  };
}

export const SPONSORS_DATABASE: readonly SponsorDbEntry[] = SPONSORS_RAW.map(buildSponsor);
const SPONSOR_BY_ID = new Map<string, SponsorDbEntry>(SPONSORS_DATABASE.map((s) => [s.id, s]));

export function getSponsorById(id: string): SponsorDbEntry | undefined {
  return SPONSOR_BY_ID.get(id);
}

export function getSponsorsByTier(tier: SponsorTier): SponsorDbEntry[] {
  return SPONSORS_DATABASE.filter((s) => s.tier === tier);
}
