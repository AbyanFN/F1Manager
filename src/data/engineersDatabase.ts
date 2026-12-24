export type CarEngineerRole = 'TECHNICAL_DIRECTOR' | 'HEAD_OF_AERO' | 'CHIEF_DESIGNER';

export interface CarEngineerDbEntry {
  id: string;
  fullName: string;
  parodyFullName: string;
  nationality: string;
  age: number;
  role: CarEngineerRole;
  currentTeamShort: string | null; // null = Free Agent / Feeder Series
  currentAffiliation: string;
  ovr: number; // 58..96
  ratings: {
    aero: number;
    chassis: number;
    cooling: number;
    suspension: number;
    manufacturing: number;
    research: number;
  };
  salaryM: number;
  buyoutM: number;
  gardeningLeaveDays: number;
  costCapExempt: true;
  specialty: string;
}

export interface RaceEngineerDbEntry {
  id: string;
  fullName: string;
  parodyFullName: string;
  radioCallsign: string;
  parodyCallsign: string;
  nationality: string;
  age: number;
  currentTeamShort: string | null;
  currentAffiliation: string;
  pairedDriverCode: string | null;
  ovr: number;
  ratings: {
    communication: number;
    setupFeedback: number;
    strategyCalls: number;
    pitSync: number;
  };
  baseAffinityDrivers: Record<string, number>;
  salaryM: number;
  buyoutM: number;
  gardeningLeaveDays: number;
  costCapExempt: false;
  specialty: string;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

type CarEngRaw = [
  string,
  string,
  string,
  number,
  CarEngineerRole,
  string | null,
  string,
  number,
  string,
];

export function computeCarEngineerRatings(ovr: number, specialty: string): CarEngineerDbEntry['ratings'] {
  const s = specialty.toLowerCase();
  let aero = ovr;
  let chassis = ovr;
  let cooling = ovr;
  let suspension = ovr;
  let manufacturing = ovr;
  let research = ovr;
  if (s.includes('aero')) {
    aero += 5;
    chassis -= 2;
    cooling -= 3;
    suspension -= 2;
    research += 1;
  } else if (s.includes('power unit') || s.includes('cooling')) {
    cooling += 5;
    manufacturing += 2;
    aero -= 3;
    chassis -= 1;
    suspension -= 1;
  } else if (s.includes('performance')) {
    suspension += 3;
    chassis += 3;
    aero -= 1;
    cooling -= 1;
  } else if (s.includes('simulation')) {
    research += 4;
    manufacturing += 1;
    aero -= 2;
  } else if (s.includes('strategy') || s.includes('project') || s.includes('technology')) {
    research += 3;
    manufacturing += 2;
    chassis -= 1;
  } else if (s.includes('suspension')) {
    suspension += 4;
    chassis += 2;
    aero -= 2;
  } else if (s.includes('manufacturing')) {
    manufacturing += 4;
    chassis += 1;
    aero -= 2;
  }
  return {
    aero: clamp(Math.round(aero), 55, 98),
    chassis: clamp(Math.round(chassis), 55, 98),
    cooling: clamp(Math.round(cooling), 55, 98),
    suspension: clamp(Math.round(suspension), 55, 98),
    manufacturing: clamp(Math.round(manufacturing), 55, 98),
    research: clamp(Math.round(research), 55, 98),
  };
}

function buildCarEngineer(row: CarEngRaw): CarEngineerDbEntry {
  const [id, fullName, nationality, age, role, currentTeamShort, currentAffiliation, ovr, specialty] = row;
  const isRivalF1 = currentTeamShort !== null && currentTeamShort !== 'APX';
  const salaryM = Number(Math.max(0.8, (ovr - 50) * 0.16).toFixed(1));
  const buyoutM = Number((salaryM * (isRivalF1 ? 3 : 1.5)).toFixed(1));
  return {
    id,
    fullName,
    parodyFullName: buildCarEngineerParody(id, fullName),
    nationality,
    age,
    role,
    currentTeamShort,
    currentAffiliation,
    ovr,
    ratings: computeCarEngineerRatings(ovr, specialty),
    salaryM,
    buyoutM,
    gardeningLeaveDays: isRivalF1 ? clamp(30 + ((ovr * 7) % 61), 30, 90) : 0,
    costCapExempt: true,
    specialty,
  };
}
const CAR_ENGINEERS_RAW: CarEngRaw[] = [
  ['pierre_wache', 'Pierre Waché', 'FRA', 47, 'TECHNICAL_DIRECTOR', 'RBR', 'Red Bull Racing', 92, 'Aero & Technical Direction'],
  ['enrico_balbo', 'Enrico Balbo', 'ITA', 45, 'HEAD_OF_AERO', 'RBR', 'Red Bull Racing', 90, 'Aerodynamics'],
  ['paul_monaghan', 'Paul Monaghan', 'GBR', 56, 'CHIEF_DESIGNER', 'RBR', 'Red Bull Racing', 89, 'Chassis & Car Concept'],
  ['ben_waterhouse', 'Ben Waterhouse', 'GBR', 44, 'CHIEF_DESIGNER', 'RBR', 'Red Bull Racing', 86, 'Vehicle Performance'],
  ['loic_serra', 'Loïc Serra', 'FRA', 53, 'TECHNICAL_DIRECTOR', 'FER', 'Scuderia Ferrari', 90, 'Technical Direction & Aero'],
  ['enrico_gualtieri', 'Enrico Gualtieri', 'ITA', 52, 'CHIEF_DESIGNER', 'FER', 'Scuderia Ferrari', 89, 'Power Unit & Cooling'],
  ['diego_tondi', 'Diego Tondi', 'ITA', 50, 'HEAD_OF_AERO', 'FER', 'Scuderia Ferrari', 88, 'Aerodynamics'],
  ['franck_sanchez', 'Franck Sanchez', 'FRA', 46, 'HEAD_OF_AERO', 'FER', 'Scuderia Ferrari', 85, 'Aero Development'],
  ['corrado_onorato', 'Corrado Onorato', 'ITA', 45, 'CHIEF_DESIGNER', 'FER', 'Scuderia Ferrari', 85, 'Chassis Design'],
  ['james_allison', 'James Allison', 'GBR', 57, 'TECHNICAL_DIRECTOR', 'MER', 'Mercedes-AMG', 93, 'Technical Direction'],
  ['simone_resta', 'Simone Resta', 'ITA', 54, 'TECHNICAL_DIRECTOR', 'MER', 'Mercedes-AMG', 88, 'Technical Strategy'],
  ['john_owen', 'John Owen', 'GBR', 50, 'CHIEF_DESIGNER', 'MER', 'Mercedes-AMG', 88, 'Chassis & Suspension'],
  ['hywel_thomas', 'Hywel Thomas', 'GBR', 48, 'CHIEF_DESIGNER', 'MER', 'Mercedes-AMG', 90, 'Power Unit & Cooling'],
  ['peter_prodromou', 'Peter Prodromou', 'GBR', 58, 'HEAD_OF_AERO', 'MCL', 'McLaren F1 Team', 92, 'Aerodynamics'],
  ['rob_marshall', 'Rob Marshall', 'GBR', 54, 'CHIEF_DESIGNER', 'MCL', 'McLaren F1 Team', 92, 'Engineering & Design'],
  ['neil_houldey', 'Neil Houldey', 'GBR', 49, 'TECHNICAL_DIRECTOR', 'MCL', 'McLaren F1 Team', 89, 'Technical Direction'],
  ['mark_temple', 'Mark Temple', 'GBR', 47, 'TECHNICAL_DIRECTOR', 'MCL', 'McLaren F1 Team', 87, 'Vehicle Performance'],
  ['adrian_newey', 'Adrian Newey', 'GBR', 66, 'TECHNICAL_DIRECTOR', 'AST', 'Aston Martin', 96, 'Managing Technical & Aero'],
  ['enrico_cardile', 'Enrico Cardile', 'ITA', 48, 'TECHNICAL_DIRECTOR', 'AST', 'Aston Martin', 90, 'Chief Technology'],
  ['jarrod_murphy', 'Jarrod Murphy', 'GBR', 45, 'HEAD_OF_AERO', 'AST', 'Aston Martin', 85, 'Aerodynamics'],
  ['bob_bell', 'Bob Bell', 'GBR', 66, 'TECHNICAL_DIRECTOR', 'AST', 'Aston Martin', 86, 'Technical Executive'],
  ['david_sanchez', 'David Sanchez', 'FRA', 49, 'TECHNICAL_DIRECTOR', 'ALP', 'Alpine F1 Team', 86, 'Technical Direction'],
  ['jason_somerville', 'Jason Somerville', 'GBR', 50, 'HEAD_OF_AERO', 'ALP', 'Alpine F1 Team', 83, 'Aero & Deputy TD'],
  ['simon_virrill', 'Simon Virrill', 'GBR', 46, 'CHIEF_DESIGNER', 'ALP', 'Alpine F1 Team', 82, 'Chassis Design'],
  ['pat_fry', 'Pat Fry', 'GBR', 61, 'TECHNICAL_DIRECTOR', 'WIL', 'Williams Racing', 87, 'Chief Technology'],
  ['matt_harman', 'Matt Harman', 'GBR', 50, 'CHIEF_DESIGNER', 'WIL', 'Williams Racing', 85, 'Chassis & Cooling'],
  ['dave_wheater', 'Dave Wheater', 'GBR', 47, 'HEAD_OF_AERO', 'WIL', 'Williams Racing', 83, 'Aerodynamics'],
  ['juan_molina', 'Juan Molina', 'ESP', 45, 'HEAD_OF_AERO', 'WIL', 'Williams Racing', 82, 'Aero Chief'],
  ['andrea_de_zordo', 'Andrea De Zordo', 'ITA', 50, 'TECHNICAL_DIRECTOR', 'HAA', 'Haas F1 Team', 83, 'Technical Direction'],
  ['davide_paganelli', 'Davide Paganelli', 'ITA', 44, 'HEAD_OF_AERO', 'HAA', 'Haas F1 Team', 81, 'Aerodynamics'],
  ['tom_coupland', 'Tom Coupland', 'GBR', 42, 'CHIEF_DESIGNER', 'HAA', 'Haas F1 Team', 80, 'Chassis Design'],
  ['mattia_binotto', 'Mattia Binotto', 'ITA', 55, 'TECHNICAL_DIRECTOR', 'AUD', 'Audi F1 Factory', 88, 'Technical Project'],
  ['james_key', 'James Key', 'GBR', 53, 'TECHNICAL_DIRECTOR', 'AUD', 'Audi F1 Factory', 86, 'Technical Direction'],
  ['alessandro_cinelli', 'Alessandro Cinelli', 'ITA', 48, 'HEAD_OF_AERO', 'AUD', 'Audi F1 Factory', 82, 'Aerodynamics'],
  ['eric_gandelin', 'Eric Gandelin', 'FRA', 46, 'CHIEF_DESIGNER', 'AUD', 'Audi F1 Factory', 81, 'Chassis & Manufacturing'],
  ['tim_goss', 'Tim Goss', 'GBR', 58, 'CHIEF_DESIGNER', 'APX', 'Apex GP Racing', 86, 'Chassis & Technical'],
  ['dan_fallows', 'Dan Fallows', 'GBR', 50, 'HEAD_OF_AERO', 'APX', 'Apex GP Racing', 85, 'Aerodynamics'],
  ['jody_egginton', 'Jody Egginton', 'GBR', 48, 'CHIEF_DESIGNER', 'APX', 'Apex GP Racing', 83, 'Vehicle Design'],
  ['nick_chester', 'Nick Chester', 'GBR', 56, 'TECHNICAL_DIRECTOR', 'CAD', 'Cadillac F1 Team', 84, 'Technical Direction'],
  ['eric_blandin', 'Eric Blandin', 'FRA', 49, 'HEAD_OF_AERO', 'CAD', 'Cadillac F1 Team', 86, 'Aerodynamics'],
  ['craig_skinner', 'Craig Skinner', 'GBR', 45, 'CHIEF_DESIGNER', 'CAD', 'Cadillac F1 Team', 87, 'Chassis & Manufacturing'],
  ['tim_lean', 'Tim Lean', 'GBR', 43, 'HEAD_OF_AERO', 'CAD', 'Cadillac F1 Team', 82, 'Simulation & Aero'],
  ['mike_elliott', 'Mike Elliott', 'GBR', 50, 'TECHNICAL_DIRECTOR', null, 'Free Agent · ex-Mercedes CTO', 87, 'Technical Direction'],
  ['pat_symonds', 'Pat Symonds', 'GBR', 71, 'TECHNICAL_DIRECTOR', null, 'Free Agent · Consultant', 86, 'Technical Direction & Aero'],
  ['andrew_green', 'Andrew Green', 'GBR', 58, 'TECHNICAL_DIRECTOR', null, 'Free Agent · ex-Aston CTO', 85, 'Chief Technology'],
  ['luca_furbatto', 'Luca Furbatto', 'ITA', 52, 'CHIEF_DESIGNER', null, 'Free Agent · ex-Alfa/Aston Design', 82, 'Chassis Design'],
  ['guillaume_dezoteux', 'Guillaume Dezoteux', 'FRA', 48, 'HEAD_OF_AERO', null, 'Free Agent · Vehicle Performance', 81, 'Vehicle Performance'],
  ['rene_hilhorst', 'René Hilhorst', 'NED', 46, 'TECHNICAL_DIRECTOR', null, 'Prema F2 Tech Lead', 71, 'Technical Direction'],
  ['sebastien_philippe', 'Sébastien Philippe', 'FRA', 49, 'CHIEF_DESIGNER', null, 'ART F2 Tech Lead', 69, 'Chassis Design'],
  ['andres_castillo', 'Andrés Castillo', 'ARG', 44, 'HEAD_OF_AERO', null, 'Campos F2 Tech Lead', 68, 'Aerodynamics'],
  ['sander_dorsman', 'Sander Dorsman', 'NED', 47, 'CHIEF_DESIGNER', null, 'MP Motorsport Tech Lead', 67, 'Vehicle Design'],
];

/** Parody full names for all car engineers (TASK-01 Dual Naming Layer). */
const CAR_ENGINEER_PARODY: Record<string, string> = {
  pierre_wache: 'Pierre Washe',
  enrico_balbo: 'Enrico Balbi',
  paul_monaghan: 'Paul Monahan',
  ben_waterhouse: 'Ben Waterpark',
  loic_serra: 'Loïc Sierra',
  enrico_gualtieri: 'Enrico Gualtiero',
  diego_tondi: 'Diego Tondini',
  franck_sanchez: 'Franck Sanches',
  corrado_onorato: 'Corrado Onoratti',
  james_allison: 'James Alison',
  simone_resta: 'Simone Resti',
  john_owen: 'John Owens',
  hywel_thomas: 'Hywel Tommas',
  peter_prodromou: 'Peter Prodromo',
  rob_marshall: 'Rob Marshal',
  neil_houldey: 'Neil Houlden',
  mark_temple: 'Mark Templar',
  adrian_newey: 'Adrian Newbold',
  enrico_cardile: 'Enrico Cardini',
  jarrod_murphy: 'Jarrod Murphie',
  bob_bell: 'Bob Belle',
  david_sanchez: 'David Sanche',
  jason_somerville: 'Jason Sommers',
  simon_virrill: 'Simon Verrill',
  pat_fry: 'Pat Frye',
  matt_harman: 'Matt Harmon',
  dave_wheater: 'Dave Weathers',
  juan_molina: 'Juan Molino',
  andrea_de_zordo: 'Andrea De Zordi',
  davide_paganelli: 'Davide Paganello',
  tom_coupland: 'Tom Coupler',
  mattia_binotto: 'Mattia Binotti',
  james_key: 'James Kaye',
  alessandro_cinelli: 'Alessandro Cinello',
  eric_gandelin: 'Eric Gandolfi',
  tim_goss: 'Tim Gosse',
  dan_fallows: 'Dan Fellows',
  jody_egginton: 'Jody Eggerton',
  nick_chester: 'Nick Chesterton',
  eric_blandin: 'Eric Blandini',
  craig_skinner: 'Craig Skinners',
  tim_lean: 'Tim Leane',
  mike_elliott: 'Mike Elliotts',
  pat_symonds: 'Pat Symons',
  andrew_green: 'Andrew Greene',
  luca_furbatto: 'Luca Furbatti',
  guillaume_dezoteux: 'Guillaume Dezoteur',
  rene_hilhorst: 'René Hilverst',
  sebastien_philippe: 'Sébastien Philippot',
  andres_castillo: 'Andrés Castillio',
  sander_dorsman: 'Sander Dorsmann',
};

const PARODY_SURNAME_ENDINGS = ['ini', 'etti', 'son', 'ov', 'ez', 'ard', 'ley', 'o'];

function fallbackParodyFullName(fullName: string, id: string): string {
  const tokens = fullName.trim().split(/\s+/);
  const last = tokens[tokens.length - 1] ?? 'Engineer';
  const seed = id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const ending = PARODY_SURNAME_ENDINGS[seed % PARODY_SURNAME_ENDINGS.length];
  const base = last.replace(/[^A-Za-z]/g, '') || 'Engineer';
  const stem = base.length > 4 ? base.slice(0, base.length - 2) : base;
  let newLast = `${stem}${ending}`;
  if (newLast.toLowerCase() === last.toLowerCase()) newLast = `${newLast}x`;
  newLast = newLast.charAt(0).toUpperCase() + newLast.slice(1).toLowerCase();
  return [...tokens.slice(0, -1), newLast].join(' ');
}

function buildCarEngineerParody(id: string, fullName: string): string {
  return CAR_ENGINEER_PARODY[id] ?? fallbackParodyFullName(fullName, id);
}

export const CAR_ENGINEERS_DATABASE: readonly CarEngineerDbEntry[] = CAR_ENGINEERS_RAW.map(buildCarEngineer);
type RaceEngRaw = [
  string,
  string,
  string, // callsign
  string,
  number,
  string | null,
  string,
  string | null, // pairedDriverCode
  number,
  string, // specialty
  Record<string, number>,
];

export function computeRaceEngineerRatings(ovr: number, specialty: string): RaceEngineerDbEntry['ratings'] {
  const s = specialty.toLowerCase();
  let communication = ovr;
  let setupFeedback = ovr;
  let strategyCalls = ovr;
  let pitSync = ovr;
  if (s.includes('strategy')) {
    strategyCalls += 5;
    communication += 1;
    setupFeedback -= 2;
    pitSync -= 1;
  } else if (s.includes('setup') || s.includes('tyre')) {
    setupFeedback += 5;
    strategyCalls += 1;
    communication -= 1;
    pitSync -= 2;
  } else if (s.includes('pit')) {
    pitSync += 5;
    communication += 1;
    setupFeedback -= 2;
    strategyCalls -= 1;
  } else if (s.includes('wet') || s.includes('fuel')) {
    strategyCalls += 3;
    setupFeedback += 2;
    communication -= 1;
  }
  return {
    communication: clamp(Math.round(communication), 55, 98),
    setupFeedback: clamp(Math.round(setupFeedback), 55, 98),
    strategyCalls: clamp(Math.round(strategyCalls), 55, 98),
    pitSync: clamp(Math.round(pitSync), 55, 98),
  };
}

function buildRaceEngineer(row: RaceEngRaw): RaceEngineerDbEntry {
  const [id, fullName, radioCallsign, nationality, age, currentTeamShort, currentAffiliation, pairedDriverCode, ovr, specialty, baseAffinityDrivers] = row;
  const isRivalF1 = currentTeamShort !== null && currentTeamShort !== 'APX';
  const salaryM = Number(Math.max(0.5, (ovr - 50) * 0.075).toFixed(1));
  const buyoutM = Number((salaryM * (isRivalF1 ? 2.6 : 1.2)).toFixed(1));
  return {
    id,
    fullName,
    parodyFullName: buildRaceEngineerParody(id, fullName),
    radioCallsign,
    parodyCallsign: buildRaceEngineerCallsign(id, fullName),
    nationality,
    age,
    currentTeamShort,
    currentAffiliation,
    pairedDriverCode,
    ovr,
    ratings: computeRaceEngineerRatings(ovr, specialty),
    baseAffinityDrivers,
    salaryM,
    buyoutM,
    gardeningLeaveDays: isRivalF1 ? clamp(21 + ((ovr * 5) % 40), 21, 60) : 0,
    costCapExempt: false,
    specialty,
  };
}

const RACE_ENGINEERS_RAW: RaceEngRaw[] = [
  ['gianpiero_lambiase', 'Gianpiero Lambiase', 'GP · RACE ENG', 'ITA', 44, 'APX', 'Apex GP Racing', 'VER', 93, 'Race Engineering & Strategy', { VER: 96 }],
  ['will_joseph', 'Will Joseph', 'WILL · RACE ENG', 'GBR', 38, 'APX', 'Apex GP Racing', 'NOR', 89, 'Fuel/ERS & Wet Crossover', { NOR: 92 }],
  ['bryan_bozzi', 'Bryan Bozzi', 'BRYAN · RACE ENG', 'ITA', 42, 'FER', 'Scuderia Ferrari', 'LEC', 88, 'Tyre Thermal & Strategy', { LEC: 90 }],
  ['carlo_santi', 'Carlo Santi', 'CARLO · RACE ENG', 'ITA', 48, 'FER', 'Scuderia Ferrari', 'HAM', 87, 'Race Engineering & Setup', { HAM: 86 }],
  ['riccardo_adami', 'Riccardo Adami', 'RICCARDO · RACE ENG', 'ITA', 50, 'FER', 'Scuderia Ferrari', null, 86, 'Race Engineering & Strategy', {}],
  ['tom_stallard', 'Tom Stallard', 'TOM · RACE ENG', 'GBR', 47, 'MCL', 'McLaren F1 Team', 'PIA', 89, 'Race Engineering & Tyre', { PIA: 92 }],
  ['marcus_dudley', 'Marcus Dudley', 'MARCUS · RACE ENG', 'GBR', 41, 'MER', 'Mercedes-AMG', 'RUS', 88, 'Race Engineering & Setup', { RUS: 90 }],
  ['peter_bonnington', 'Peter Bonnington', 'BONO · RACE ENG', 'GBR', 50, 'MER', 'Mercedes-AMG', 'ANT', 94, 'Race Engineering & Strategy', { ANT: 82, HAM: 95 }],
  ['richard_wood', 'Richard Wood', 'WOODY · RACE ENG', 'GBR', 44, 'RBR', 'Red Bull Racing', null, 85, 'Race Engineering & Strategy', { HAD: 82, TSU: 80 }],
  ['alexandre_iliopoulos', 'Alexandre Iliopoulos', 'ALEX · RACE ENG', 'FRA', 40, 'RBR', 'Red Bull Racing', 'LAW', 82, 'Race Engineering & Fuel', { LAW: 82 }],
  ['pierre_hamelin', 'Pierre Hamelin', 'PIERRE · RACE ENG', 'FRA', 43, 'RBR', 'Red Bull Racing', 'TSU', 83, 'Race Engineering & Setup', { TSU: 86 }],
  ['andrew_vizard', 'Andrew Vizard', 'VIZARD · RACE ENG', 'GBR', 46, 'AST', 'Aston Martin', 'ALO', 86, 'Race Engineering & Strategy', { ALO: 88 }],
  ['gary_gannon', 'Gary Gannon', 'GARY · RACE ENG', 'GBR', 47, 'AST', 'Aston Martin', 'STR', 86, 'Race Engineering & Tyre', { STR: 82 }],
  ['james_urwin', 'James Urwin', 'URWIN · RACE ENG', 'GBR', 42, 'WIL', 'Williams Racing', 'ALB', 85, 'Race Engineering & Setup', { ALB: 91 }],
  ['gaetan_jago', 'Gaëtan Jago', 'JAGO · RACE ENG', 'FRA', 44, 'WIL', 'Williams Racing', 'SAI', 84, 'Race Engineering & Strategy', { SAI: 85 }],
  ['josh_peckett', 'Josh Peckett', 'JOSH · RACE ENG', 'GBR', 40, 'ALP', 'Alpine F1 Team', 'GAS', 82, 'Race Engineering & Strategy', { GAS: 88 }],
  ['stuart_barlow', 'Stuart Barlow', 'STUART · RACE ENG', 'GBR', 45, 'ALP', 'Alpine F1 Team', 'DOO', 80, 'Race Engineering & Setup', { DOO: 82 }],
  ['laura_muller', 'Laura Müller', 'LAURA · RACE ENG', 'GER', 38, 'HAA', 'Haas F1 Team', 'OCO', 84, 'Race Engineering & Tire', { OCO: 86 }],
  ['ronan_ohare', "Ronan O'Hare", 'RONAN · RACE ENG', 'IRL', 41, 'HAA', 'Haas F1 Team', 'BEA', 83, 'Race Engineering & Setup', { BEA: 87 }],
  ['steven_petrik', 'Steven Petrik', 'STEVEN · RACE ENG', 'CZE', 43, 'AUD', 'Audi F1 Factory', 'HUL', 82, 'Race Engineering & Strategy', { HUL: 85 }],
  ['jose_manuel_lopez', 'José Manuel López', 'LOPEZ · RACE ENG', 'ESP', 42, 'AUD', 'Audi F1 Factory', 'BOR', 81, 'Race Engineering & Setup', { BOR: 82 }],
  ['john_howard', 'John Howard', 'HOWARD · RACE ENG', 'GBR', 46, 'CAD', 'Cadillac F1 Team', 'BOT', 81, 'Race Engineering & Strategy', { BOT: 82 }],
  ['carlo_pasetti', 'Carlo Pasetti', 'PASETTI · RACE ENG', 'ITA', 44, 'CAD', 'Cadillac F1 Team', 'PER', 82, 'Race Engineering & Tyre', { PER: 83 }],
  ['hugh_bird', 'Hugh Bird', 'HUGH · RACE ENG', 'GBR', 40, null, 'Free Agent · ex-Red Bull', null, 83, 'Race Engineering & Strategy', {}],
  ['ben_michell', 'Ben Michell', 'BEN · RACE ENG', 'GBR', 39, null, 'Free Agent · ex-Aston Martin', null, 81, 'Race Engineering & Setup', {}],
  ['mark_slade', 'Mark Slade', 'SLADE · RACE ENG', 'GBR', 52, null, 'Free Agent · ex-Haas/Renault', null, 82, 'Race Engineering & Tyre', {}],
  ['chris_cronin', 'Chris Cronin', 'CHRIS · RACE ENG', 'GBR', 41, null, 'Free Agent · ex-Aston Martin', null, 80, 'Race Engineering & Setup', {}],
  ['stephen_knowles', 'Stephen Knowles', 'KNOWLES · RACE ENG', 'GBR', 45, null, 'Free Agent · Strategy', null, 82, 'Race Strategy & Pitwall', {}],
  ['matteo_togninalli', 'Matteo Togninalli', 'TOGNINALLI · RACE ENG', 'ITA', 46, null, 'Free Agent · ex-Ferrari Track', null, 85, 'Race Engineering & Tyre Thermal', {}],
  ['karel_loos', 'Karel Loos', 'KAREL · RACE ENG', 'BEL', 37, null, 'Free Agent', null, 78, 'Race Engineering & Setup', {}],
  ['tomasso_rossi', 'Tomasso Rossi', 'ROSSI · RACE ENG', 'ITA', 36, null, 'Prema F2 Race Engineer', null, 70, 'Race Engineering & Fuel', {}],
  ['guillaume_capietto', 'Guillaume Capietto', 'CAPIETTO · RACE ENG', 'FRA', 35, null, 'Prema F2 Track Engineer', null, 72, 'Race Engineering & Setup', {}],
  ['julien_moncet', 'Julien Moncet', 'MONCET · RACE ENG', 'FRA', 47, null, 'Free Agent · ex-Hyundai/Feeder', null, 69, 'Race Engineering & Strategy', {}],
  ['jeremy_cotterill', 'Jeremy Cotterill', 'COTTERILL · RACE ENG', 'GBR', 34, null, 'Campos F2 Race Engineer', null, 67, 'Race Engineering & Setup', {}],
  ['harry_rush', 'Harry Rush', 'HARRY · RACE ENG', 'GBR', 31, null, 'Hitech F3 Race Engineer', null, 64, 'Race Engineering & Tyre', {}],
];

/** Parody full names for all race engineers (TASK-01 Dual Naming Layer). */
const RACE_ENGINEER_PARODY: Record<string, string> = {
  gianpiero_lambiase: 'Gianpiero Lambiasi',
  will_joseph: 'Will Josef',
  bryan_bozzi: 'Bryan Bozzo',
  carlo_santi: 'Carlo Santini',
  riccardo_adami: 'Riccardo Adame',
  tom_stallard: 'Tom Stallworth',
  marcus_dudley: 'Marcus Dudleigh',
  peter_bonnington: 'Peter Bonington',
  richard_wood: 'Richard Woods',
  alexandre_iliopoulos: 'Alexandre Illiopoulos',
  pierre_hamelin: 'Pierre Hamel',
  andrew_vizard: 'Andrew Visard',
  gary_gannon: 'Gary Gannett',
  james_urwin: 'James Irwin',
  gaetan_jago: 'Gaëtan Jagot',
  josh_peckett: 'Josh Packett',
  stuart_barlow: 'Stuart Barlowe',
  laura_muller: 'Laura Mullins',
  ronan_ohare: "Ronan O'Hara",
  steven_petrik: 'Steven Petrov',
  jose_manuel_lopez: 'José Manuel Lopetti',
  john_howard: 'John Harwood',
  carlo_pasetti: 'Carlo Pasquale',
  hugh_bird: 'Hugh Byrd',
  ben_michell: 'Ben Mitchell',
  mark_slade: 'Mark Slater',
  chris_cronin: 'Chris Cronan',
  stephen_knowles: 'Stephen Noles',
  matteo_togninalli: 'Matteo Togninelli',
  karel_loos: 'Karel Loost',
  tomasso_rossi: 'Tomasso Rosso',
  guillaume_capietto: 'Guillaume Capretto',
  julien_moncet: 'Julien Monceau',
  jeremy_cotterill: 'Jeremy Cotterelle',
  harry_rush: 'Harry Rusher',
};

function buildRaceEngineerParody(id: string, fullName: string): string {
  return RACE_ENGINEER_PARODY[id] ?? fallbackParodyFullName(fullName, id);
}

function buildRaceEngineerCallsign(id: string, fullName: string): string {
  const parodyName = buildRaceEngineerParody(id, fullName);
  const parts = parodyName.trim().split(/\s+/);
  const surname = parts[parts.length - 1] ?? 'RACE';
  return `${surname.toUpperCase()} · RACE ENG`;
}

export const RACE_ENGINEERS_DATABASE: readonly RaceEngineerDbEntry[] = RACE_ENGINEERS_RAW.map(buildRaceEngineer);

const CAR_ENG_BY_ID = new Map<string, CarEngineerDbEntry>(CAR_ENGINEERS_DATABASE.map((e) => [e.id, e]));
const RACE_ENG_BY_ID = new Map<string, RaceEngineerDbEntry>(RACE_ENGINEERS_DATABASE.map((e) => [e.id, e]));

export function getCarEngineerById(id: string): CarEngineerDbEntry | undefined {
  return CAR_ENG_BY_ID.get(id);
}

export function getRaceEngineerById(id: string): RaceEngineerDbEntry | undefined {
  return RACE_ENG_BY_ID.get(id);
}

// ===== TASK-05: Powertrain Program — Head of Powertrain (In-House Powertrain Division) =====
export type PowertrainHeadRole = 'HEAD_OF_POWERTRAIN';

export interface PowertrainHeadDbEntry {
  id: string;
  fullName: string;
  parodyFullName: string;
  nationality: string;
  age: number;
  role: PowertrainHeadRole;
  /** `null` = Free Agent; selain itu short code tim Works pemilik kontrak. */
  currentTeamShort: string | null;
  currentAffiliation: string;
  ovr: number; // 62..96
  ratings: {
    ice: number;
    hybrid: number;
    durability: number;
    fuel: number;
    dynoOps: number;
  };
  salaryM: number;
  buyoutM: number;
  costCapExempt: true;
  specialty: string;
}

export function computePowertrainHeadRatings(ovr: number, specialty: string): PowertrainHeadDbEntry['ratings'] {
  const s = specialty.toLowerCase();
  let ice = ovr;
  let hybrid = ovr;
  let durability = ovr;
  let fuel = ovr;
  let dynoOps = ovr;
  if (s.includes('ice') || s.includes('power')) {
    ice += 5;
    dynoOps += 1;
    fuel -= 2;
  } else if (s.includes('hybrid') || s.includes('mgu')) {
    hybrid += 5;
    durability += 1;
    ice -= 1;
  } else if (s.includes('thermal') || s.includes('durability')) {
    durability += 5;
    ice -= 1;
    fuel -= 1;
  } else if (s.includes('fuel') || s.includes('efficiency')) {
    fuel += 5;
    hybrid += 1;
    durability -= 1;
  } else if (s.includes('dyno') || s.includes('calibration')) {
    dynoOps += 5;
    ice += 1;
    hybrid -= 1;
  }
  return {
    ice: clamp(Math.round(ice), 55, 98),
    hybrid: clamp(Math.round(hybrid), 55, 98),
    durability: clamp(Math.round(durability), 55, 98),
    fuel: clamp(Math.round(fuel), 55, 98),
    dynoOps: clamp(Math.round(dynoOps), 55, 98),
  };
}

type PowertrainHeadRaw = [
  string, // id
  string, // fullName
  string, // nationality
  number, // age
  string | null, // currentTeamShort
  string, // currentAffiliation
  number, // ovr
  string, // specialty
];

function buildPowertrainHead(row: PowertrainHeadRaw): PowertrainHeadDbEntry {
  const [id, fullName, nationality, age, currentTeamShort, currentAffiliation, ovr, specialty] = row;
  const salaryM = Number(Math.max(1.2, (ovr - 50) * 0.22).toFixed(1));
  const buyoutM = Number((salaryM * (currentTeamShort ? 3 : 1.5)).toFixed(1));
  return {
    id,
    fullName,
    parodyFullName: POWERTRAIN_HEAD_PARODY[id] ?? fallbackParodyFullName(fullName, id),
    nationality,
    age,
    role: 'HEAD_OF_POWERTRAIN',
    currentTeamShort,
    currentAffiliation,
    ovr,
    ratings: computePowertrainHeadRatings(ovr, specialty),
    salaryM,
    buyoutM,
    costCapExempt: true,
    specialty,
  };
}

/** Parody full names (TASK-01 Dual Naming Layer) untuk Head of Powertrain (TASK-05). */
const POWERTRAIN_HEAD_PARODY: Record<string, string> = {
  pt_hywel_thomas: 'Hywel Toms',
  pt_enrico_gualtieri: 'Enrico Gualtiero',
  pt_ben_hodgkinson: 'Ben Hodgeson',
  pt_tetsushi_kakuda: 'Tetsushi Kakuto',
  pt_stefan_dreyer: 'Stefan Dreier',
  pt_alex_hitzinger: 'Alex Hitzing',
  pt_daniel_kremer: 'Daniel Krems',
  pt_kenji_nakamura: 'Kenji Nakamuro',
};

const POWERTRAIN_HEADS_RAW: PowertrainHeadRaw[] = [
  ['pt_hywel_thomas', 'Hywel Thomas', 'GBR', 48, 'MER', 'Mercedes-AMG High Performance Powertrains', 92, 'ICE Power & MGU-K Hybrid'],
  ['pt_enrico_gualtieri', 'Enrico Gualtieri', 'ITA', 52, 'FER', 'Scuderia Ferrari Power Unit', 90, 'Power Unit & Thermal Durability'],
  ['pt_ben_hodgkinson', 'Ben Hodgkinson', 'GBR', 49, 'RBR', 'Red Bull Powertrains Ford', 91, 'ICE Power & Dyno Operations'],
  ['pt_tetsushi_kakuda', 'Tetsushi Kakuda', 'JPN', 51, 'AST', 'Honda RA626 Power Unit', 88, 'Hybrid Deployment & Fuel Efficiency'],
  ['pt_stefan_dreyer', 'Stefan Dreyer', 'GER', 46, 'AUD', 'Audi F1 Powertrain', 86, 'Thermal Durability & Dyno Operations'],
  ['pt_alex_hitzinger', 'Alex Hitzinger', 'GER', 52, null, 'Free Agent · ex-Powertrain Technical Director', 84, 'ICE Power & Hybrid Architecture'],
  ['pt_daniel_kremer', 'Daniel Kremer', 'GER', 44, null, 'Free Agent · Dyno Calibration Specialist', 77, 'Dyno Operations & Fuel Efficiency'],
  ['pt_kenji_nakamura', 'Kenji Nakamura', 'JPN', 41, null, 'Super Formula Engine Chief', 71, 'MGU-K Hybrid & Thermal Durability'],
];

export const POWERTRAIN_HEADS_DATABASE: readonly PowertrainHeadDbEntry[] =
  POWERTRAIN_HEADS_RAW.map(buildPowertrainHead);

const POWERTRAIN_HEAD_BY_ID = new Map<string, PowertrainHeadDbEntry>(POWERTRAIN_HEADS_DATABASE.map((e) => [e.id, e]));

const originalStaff = {
  cars: structuredClone(CAR_ENGINEERS_DATABASE),
  race: structuredClone(RACE_ENGINEERS_DATABASE),
  heads: structuredClone(POWERTRAIN_HEADS_DATABASE),
};

// Workshops modify the live projection. Keep base ratings in the save untouched.
export function syncEngineerDatabase(rows: typeof originalStaff = originalStaff): void {
  function replace<T extends { id: string }>(live: readonly T[], index: Map<string, T>, base: readonly T[]) {
    (live as T[]).splice(0, live.length, ...structuredClone(base));
    index.clear();
    for (const entry of live) index.set(entry.id, entry);
  }
  replace(CAR_ENGINEERS_DATABASE, CAR_ENG_BY_ID, rows.cars);
  replace(RACE_ENGINEERS_DATABASE, RACE_ENG_BY_ID, rows.race);
  replace(POWERTRAIN_HEADS_DATABASE, POWERTRAIN_HEAD_BY_ID, rows.heads);
}

export function getPowertrainHeadById(id: string | null | undefined): PowertrainHeadDbEntry | undefined {
  if (!id) return undefined;
  return POWERTRAIN_HEAD_BY_ID.get(id);
}


