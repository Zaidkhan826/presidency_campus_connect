/* ===== Presidency University Campus Data & Knowledge Base ===== */
// Map coordinate space: 755 x 1065 px official campus guide map
const CAMPUS_CONFIG = {
  scale3D: 0.1,         // scene units per map pixel
  metersPerPixel: 1.2,  // approx. real-world meters per map pixel
  mapWidth: 755,
  mapHeight: 1065,
  tourUrl: 'https://www.immersivetourz.com/presidencyuniversity/index.html',
  // Approximate GPS bounding box for Presidency University, Rajanukunte, Bengaluru
  gpsBounds: { latN: 13.1748, latS: 13.1688, lonW: 77.5335, lonE: 77.5388 }
};

// Nodes: id -> [displayNameOrNull, xPx, yPx]
const NODES = {
  // Gates, entry roads, parking, bus points
  MG: ['Main Gate', 420, 275], EX: ['Entry / Exit', 386, 232], G2: ['Gate 2', 545, 300],
  TR1: [null, 395, 212], TR2: [null, 470, 209], TE: [null, 548, 205], TRE: [null, 742, 198],
  MR1: [null, 408, 160], MR2: [null, 398, 105], MR3: [null, 432, 87], TW1: [null, 200, 268], TW2: [null, 60, 270],
  MSP: ['Main Student Parking', 352, 128], BP2: ['Bus Point 2', 582, 262],
  S2W: ['Student 2-Wheeler Parking', 346, 326], P4W: ['4-Wheeler Parking', 600, 372],
  F2W: ['Faculty 2-Wheeler Parking', 560, 458], F4W: ['Faculty 4-Wheeler Parking', 560, 526],

  // Main avenue & lawn
  AJ: [null, 415, 322], N1: [null, 410, 370], FBj: [null, 396, 440], FB: ['Football Court', 324, 415], BB: ['Bus Boarding', 388, 520],
  E0: [null, 526, 340], E1: [null, 512, 420], E2: [null, 490, 520], E3: [null, 472, 600], HM: ['Hostel Mess', 505, 585],

  // Fountain circle
  FRN: [null, 352, 599], FR1: [null, 374, 608], FRE: [null, 383, 630], FR3: [null, 374, 652],
  FT: ['Fountain', 352, 661], FR5: [null, 330, 652], FRW: [null, 321, 630], FR7: [null, 330, 608],

  // Sports zone
  VBj: [null, 306, 586], CN: ['Cricket Nets', 232, 598], BBC: ['Basketball Court', 165, 585], VBL: ['Volleyball Nets', 230, 515],

  // West & academic spine
  JW: [null, 290, 662], FOOD1: ['Food Point (D Block Road)', 243, 662], W0: [null, 190, 660],
  WL0: [null, 102, 656], WL1: [null, 100, 730], WL2: [null, 100, 820], WL3: [null, 105, 900],
  WL4: [null, 130, 962], WL5: [null, 175, 992], WL6: [null, 270, 998],
  SA: [null, 290, 712], SB: [null, 290, 758], SC: [null, 290, 800], SD: [null, 290, 845],
  SE: [null, 290, 890], SF: [null, 290, 932], SG: [null, 288, 975],
  WA: [null, 206, 684], ATM: ['ATM (D Block)', 216, 676], ADM: ['Admission Block', 232, 682], REG: ["Registrar's Office", 278, 684],
  D: ['D Block', 188, 688], E: ['E Block', 188, 742], F: ['F Block', 188, 795], L: ['L Block', 188, 848],
  H: ['H Block', 283, 748], J: ['J Block', 214, 790], K: ['K Block', 268, 812], N: ['N Block', 240, 862],
  P: ['P Block', 288, 874], Q: ['Q Block', 284, 914], R: ['R Block', 284, 946], S: ['S Block', 208, 908], U: ['U Block', 236, 970],
  FOOD2: ['Food Point (J Block)', 232, 802], FOOD3: ['Food Point (S Block)', 214, 932],

  // Central Plaza & East Zone
  HR: ['HR Block', 334, 688], PZ: ['Plaza', 375, 695], FEE: ['Fee Counter', 398, 700], LIB: ['Library', 418, 700],
  ATM2: ['ATM (Fee Counter)', 436, 700], MED: ['Medical Room', 457, 700],
  DLn: [null, 448, 722], DL: [null, 440, 742], DSA: ['DSA / DSA Lawn', 414, 748],
  FOOD4: ['Food Point (COE / DSA)', 404, 742], COE: ['COE', 396, 732],
  RJ: [null, 470, 690], MBA: ['MBA / SOM Block', 490, 742], AUD: ['Auditorium', 552, 682],
  FOOD5: ['Food Point (Auditorium)', 597, 692],

  // Perimeter junctions
  FW1: [null, 348, 376], FW2: [null, 350, 446], FW3: [null, 336, 526],
  ER1: [null, 600, 320], ER2: [null, 660, 345], ER3: [null, 662, 450], ER4: [null, 660, 610],
  HXa: [null, 530, 618], HX: [null, 600, 585], HX2: [null, 665, 532],
  EL1: [null, 560, 672], EL2: [null, 632, 690], EL3: [null, 636, 750], EL4: [null, 634, 810], EL5: [null, 520, 796], EL6: [null, 380, 775]
};

// Undirected Edges: [nodeA, nodeB, kind] ('r' = campus road, 'f' = footpath)
const RAW_EDGES = [
  ['MG','EX'],['EX','TR1'],['TR1','TR2'],['TR2','TE'],['TE','G2'],['TE','TRE'],['TR1','MR1'],['MR1','MR2'],['MR2','MR3'],['MR2','MSP','f'],['EX','TW1'],['TW1','TW2'],['G2','BP2','f'],
  ['MG','AJ'],['AJ','N1'],['N1','FBj'],['FBj','BB'],['BB','FRN'],['AJ','S2W','f'],['FB','FW2','f'],
  ['G2','E0'],['E0','E1'],['E1','E2'],['E2','E3'],['E3','FRE'],['G2','ER1'],['ER1','ER2'],['ER2','ER3'],['ER3','HX2'],['HX2','ER4'],['ER4','EL2'],['E3','HXa'],['HXa','HX'],['HX','HX2'],['S2W','FW1'],['FW1','FW2'],['FW2','FW3'],['FW3','VBj'],['E0','P4W','f'],['E1','F2W','f'],['E2','F4W','f'],['E2','HM','f'],['HM','E3','f'],
  ['FRN','FR1','f'],['FR1','FRE','f'],['FRE','FR3','f'],['FR3','FT','f'],['FT','FR5','f'],['FR5','FRW','f'],['FRW','FR7','f'],['FR7','FRN','f'],
  ['FRE','RJ'],['FRW','JW'],['FT','PZ','f'],['FR7','VBj','f'],['VBj','JW','f'],['VBj','CN','f'],['CN','BBC','f'],['CN','VBL','f'],
  ['JW','FOOD1'],['FOOD1','W0'],['W0','WL0'],['WL0','WL1'],['WL1','WL2'],['WL2','WL3'],['WL3','WL4'],['WL4','WL5'],['WL5','WL6'],['WL6','SG'],
  ['W0','D','f'],['FOOD1','WA','f'],['WA','D','f'],['WA','ATM','f'],['WA','ADM','f'],['ADM','REG','f'],['REG','SA','f'],
  ['JW','SA'],['SA','SB'],['SB','SC'],['SC','SD'],['SD','SE'],['SE','SF'],['SF','SG'],
  ['SB','H','f'],['D','E','f'],['E','F','f'],['F','L','f'],['F','J','f'],['J','FOOD2','f'],['FOOD2','K','f'],['K','SD','f'],['L','N','f'],['N','SD','f'],
  ['P','SE','f'],['Q','SE','f'],['Q','SF','f'],['R','SF','f'],['L','S','f'],['S','FOOD3','f'],['FOOD3','U','f'],['U','SG','f'],
  ['PZ','HR','f'],['PZ','FEE','f'],['FEE','LIB','f'],['LIB','ATM2','f'],['ATM2','MED','f'],['MED','RJ','f'],['MED','DLn','f'],['DLn','DL','f'],
  ['DL','DSA','f'],['DSA','FOOD4','f'],['FOOD4','COE','f'],['DL','MBA','f'],['RJ','MBA'],
  ['RJ','EL1'],['EL1','EL2'],['EL2','EL3'],['EL3','EL4'],['EL4','EL5'],['EL5','EL6'],['AUD','RJ','f'],['AUD','EL1','f'],['FOOD5','EL1','f'],['FOOD5','EL2','f']
];

const AVENUE_PAIRS = [['MG','AJ'],['AJ','N1'],['N1','FBj'],['FBj','BB'],['BB','FRN']];

const ROAD_GROUPS = {
  'Main Avenue': ['MG-AJ','AJ-N1','N1-FBj','FBj-BB','BB-FRN'],
  'Entry Road': ['MG-EX'],
  'Outer Ring Road': ['EX-TR1','TR1-TR2','TR2-TE','TE-G2','TE-TRE','TR1-MR1','MR1-MR2','MR2-MR3','EX-TW1','TW1-TW2'],
  'Football Court Road': ['S2W-FW1','FW1-FW2','FW2-FW3','FW3-VBj'],
  'East Perimeter Road': ['G2-ER1','ER1-ER2','ER2-ER3','ER3-HX2','HX2-ER4','ER4-EL2'],
  'Hostel Road': ['E3-HXa','HXa-HX','HX-HX2'],
  'Fountain Circle': ['FRN-FR1','FR1-FRE','FRE-FR3','FR3-FT','FT-FR5','FR5-FRW','FRW-FR7','FR7-FRN'],
  'Lawn East Road': ['G2-E0','E0-E1','E1-E2','E2-E3','E3-FRE'],
  'Academic Spine Road': ['FRW-JW','JW-SA','SA-SB','SB-SC','SC-SD','SD-SE','SE-SF','SF-SG'],
  'North Block Road': ['JW-FOOD1','FOOD1-W0','W0-WL0'],
  'West Loop Road': ['WL0-WL1','WL1-WL2','WL2-WL3','WL3-WL4','WL4-WL5','WL5-WL6','WL6-SG'],
  'East Loop Road': ['FRE-RJ','RJ-EL1','EL1-EL2','EL2-EL3','EL3-EL4','EL4-EL5','EL5-EL6','RJ-MBA']
};

// Building footprints: [id, x, y, width, height, floors]
const BUILDINGS = [
  ['D',127,667,51,43,6],['E',127,717,51,48,6],['F',127,771,51,49,6],['L',127,828,46,40,5],
  ['ADM',218,688,28,42,4],['REG',248,688,28,42,4],['H',235,733,43,29,5],['J',221,765,29,27,5],['K',252,785,33,21,5],
  ['N',217,824,45,31,5],['P',253,868,32,24,4],['Q',220,903,58,22,5],['S',164,898,40,47,5],['R',241,934,37,24,5],['U',208,977,57,16,4],
  ['HR',311,705,47,63,5],['COE',362,728,30,27,4],['DSA',396,753,32,17,3],['FEE',366,705,74,22,3],
  ['MBA',438,750,102,30,4],['AUD',520,690,62,48,3],['HM',510,560,35,40,3]
];

const PARKING_LOTS = [
  ['S2W', 320, 294, 52, 52, 'bike', 0.62],
  ['F2W', 525, 440, 75, 45, 'bike', 0.55],
  ['MSP', 300, 100, 95, 45, 'bike', 0.50],
  ['P4W', 555, 345, 85, 55, 'car', 0.60],
  ['F4W', 525, 500, 75, 50, 'car', 0.55]
];

const PLACE_GROUPS = [
  ['Gates & Parking', ['MG', 'EX', 'G2', 'S2W', 'MSP', 'P4W', 'F2W', 'F4W', 'BP2', 'BB']],
  ['Academic Blocks', ['D', 'E', 'F', 'L', 'H', 'J', 'K', 'N', 'P', 'Q', 'R', 'S', 'U', 'HR', 'COE', 'DSA', 'MBA', 'AUD', 'ADM', 'REG', 'FEE']],
  ['Facilities & Food', ['LIB', 'FOOD1', 'FOOD2', 'FOOD3', 'FOOD4', 'FOOD5', 'ATM', 'ATM2', 'MED', 'HM', 'PZ', 'FT']],
  ['Sports & Grounds', ['FB', 'VBL', 'BBC', 'CN']]
];

// Visitor FAQ Knowledge Base for Chatbot & Info Cards
const CAMPUS_INFO = {
  ADM:  '🏛️ <b>Admission Block:</b> Located just past the Fountain along Academic Spine Road. Handles all new admissions, document verification, and campus enquiries. Helpline: +91 9022092222.',
  AUD:  '🎭 <b>Main Auditorium:</b> 650-seat air-conditioned venue on East Loop Road used for convocations, seminars, hackathons, and cultural fests.',
  LIB:  '📚 <b>Central Library (KRC):</b> Located at the Plaza near the Fee Counter. Houses 40,500+ books, e-journals, quiet reading halls, and digital workstations.',
  FOOD: '🍴 <b>Food Points (5 Locations):</b> Near D Block Road, J Block, S Block, COE/DSA Lawn, and Auditorium. Serves South Indian, North Indian, Chinese, beverages, and quick snacks.',
  MED:  '➕ <b>Medical Room:</b> Partnered with Manipal Hospitals near the Plaza/ATM2. Equipped with an on-campus doctor, nurse, inpatient beds, and 24/7 ambulance support.',
  HR:   '🏢 <b>HR & Admin Block:</b> Main glass-canopy reception landmark facing the Fountain Plaza.',
  HM:   '🏠 <b>Hostel Mess:</b> Dining hall along Lawn East Road serving Breakfast (7–9 AM), Lunch (11:30 AM–2 PM), High Tea (5–6:30 PM), and Dinner (7:30–9 PM).',
  ATM:  '🏧 <b>Campus ATMs:</b> Two Federal Bank ATMs are available—one near D Block and one beside the Fee Counter.',
  BUS:  '🚌 <b>Campus Transport &amp; Parking:</b> University shuttles board at Bus Boarding (Main Avenue) and Bus Point 2 (near Gate 2). Parking zones include 2-Wheeler and 4-Wheeler lots.'
};
