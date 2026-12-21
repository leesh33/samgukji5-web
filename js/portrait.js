/* 장수 초상화 — HD-2D 스타일
   도트로 그린 인물 위에 매끈한 배경 조명과 금빛 액자를 얹는다.
   장수 id에서 결정론적으로 만들어 같은 장수는 언제나 같은 얼굴이 나온다.

   · 96칸 격자에 이목구비를 한 칸 단위로 새긴다 — 384명 전원을 덮는다.
   · 병과·특기·능력치·나이에서 인상을 뽑고, 이름난 장수는 SIGN 표에
     손으로 정한 이목구비·쓰개·갑주를 쓴다.
   · 그림 파일이 없다. SVG를 그때그때 만들어 넣으므로 배포 용량은 늘지 않고,
     색을 8단계로 끊어 path 수를 줄여 data URL도 가볍다.
   · 한자 0자 — 그림 안에는 글자를 넣지 않는다. */

const GW = 96, GH = 96;
const cache = new Map();
const MAX_CACHE = 600;

/* ---------- 씨앗 · 색 ---------- */
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rnd(seed, i) {
  const x = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return x - Math.floor(x);
}
function rgb(c) {
  const h = String(c || '#888888').replace('#', '');
  const s = h.length === 3 ? h.split('').map((k) => k + k).join('') : h;
  const n = parseInt(s, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function hex(r, g, b) {
  const cl = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + ((cl(r) << 16) | (cl(g) << 8) | cl(b)).toString(16).padStart(6, '0');
}
function mix(a, b, t) {
  const pa = rgb(a), pb = rgb(b);
  return hex(pa.r + (pb.r - pa.r) * t, pa.g + (pb.g - pa.g) * t, pa.b + (pb.b - pa.b) * t);
}
function light(c, amt) { return amt >= 0 ? mix(c, '#fff4e2', amt) : mix(c, '#0a0805', -amt); }

/* 색 단차 — 도트 팔레트. 8단계로 끊으면 이웃 픽셀이 같은 색으로 붙어 path가 짧아진다. */
const QS = 8;
function q(c) {
  const p = rgb(c);
  return hex(Math.round(p.r / QS) * QS, Math.round(p.g / QS) * QS, Math.round(p.b / QS) * QS);
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);

/* ---------- 살색 램프 (hi → dp 6단) ---------- */
function skinRamp(hi, lt, md, bs, sh, dp) { return { hi, lt, md, bs, sh, dp }; }
const SKINS = {
  pale: skinRamp('#fbecd4', '#efd8b8', '#dfc39c', '#c8a780', '#a3815d', '#75543a'),
  light: skinRamp('#f7e2ba', '#eccfa4', '#dab88b', '#c19c70', '#9a7650', '#6d5033'),
  tan: skinRamp('#f0cd97', '#e3ba84', '#d0a26c', '#b3834f', '#8c6236', '#5f4222'),
  bronze: skinRamp('#e5be86', '#d5a973', '#c08f5b', '#a27644', '#7c562e', '#54371b'),
  dark: skinRamp('#c99a66', '#b98c58', '#a47644', '#885c31', '#634022', '#412915'),
  ruddy: skinRamp('#f9cda4', '#eeb98a', '#dd9f6b', '#c17b4d', '#9a5b35', '#6d3c20'),
  bronze2: skinRamp('#d9b078', '#c89e69', '#b38855', '#956c40', '#6f4d2b', '#4a331b'),
};

/* ---------- 머리카락 ---------- */
const HAIRS = {
  black: { base: '#241a17', hi: '#48342a', lash: '#150f0c' },
  brown: { base: '#2d1f15', hi: '#573d25', lash: '#1a110b' },
  salt: { base: '#5e564d', hi: '#948a7b', lash: '#3a352f' },
  white: { base: '#aca49a', hi: '#ded7cc', lash: '#6a645c' },
};

/* ---------- 갑주 ---------- */
const ARMOR = {
  plate: { lt: '#7c8d9c', md: '#55636f', dk: '#2b343d', line: '#161c22', rivet: '#d7b06a' },
  scale: { lt: '#7b6047', md: '#57432f', dk: '#2e2318', line: '#1a1310', rivet: '#dfb169' },
  leather: { lt: '#7f6440', md: '#58432b', dk: '#2f2417', line: '#19120c', rivet: '#cb9a51' },
  robe: { lt: '#586480', md: '#3b4559', dk: '#20263a', line: '#131722', rivet: '#c9a45c' },
};

/* ---------- 이름난 장수의 얼굴 — 손으로 정한 값 ----------
   hat: helm cap band topknot jeonrip crown scholar
   beard: none mustache jaw long
   eye: sharp calm fierce big narrow   brow: thick arch slant long
   armor: plate scale leather robe   acc: fan plume scar tattoo none */
const SIGN = {
  cao_cao: { hat: 'cap', beard: 'mustache', skin: 'light', eye: 'sharp', brow: 'slant', hair: 'black', armor: 'plate', acc: 'none', bg: 'banner' },
  xiahou_dun: { hat: 'helm', beard: 'long', skin: 'bronze', eye: 'fierce', brow: 'thick', hair: 'black', armor: 'plate', acc: 'scar', bg: 'mount' },
  zhang_liao: { hat: 'helm', beard: 'jaw', skin: 'tan', eye: 'sharp', brow: 'arch', hair: 'black', armor: 'plate', acc: 'plume', bg: 'mount' },
  dian_wei: { hat: 'band', beard: 'long', skin: 'dark', eye: 'fierce', brow: 'thick', hair: 'black', armor: 'plate', acc: 'tattoo', bg: 'gate' },
  xu_chu: { hat: 'band', beard: 'jaw', skin: 'bronze', eye: 'big', brow: 'thick', hair: 'black', armor: 'plate', acc: 'scar', bg: 'gate' },
  sima_yi: { hat: 'cap', beard: 'long', skin: 'pale', eye: 'narrow', brow: 'long', hair: 'black', armor: 'robe', acc: 'none', bg: 'cloud' },
  guo_jia: { hat: 'scholar', beard: 'none', skin: 'pale', eye: 'calm', brow: 'arch', hair: 'black', armor: 'robe', acc: 'fan', bg: 'cloud' },
  xun_yu: { hat: 'cap', beard: 'mustache', skin: 'pale', eye: 'calm', brow: 'long', hair: 'black', armor: 'robe', acc: 'none', bg: 'cloud' },
  guan_yu: { hat: 'band', beard: 'long', skin: 'ruddy', eye: 'sharp', brow: 'thick', hair: 'black', armor: 'scale', cloak: '#1d4a32', acc: 'none', bg: 'cloud' },
  zhang_fei: { hat: 'helm', beard: 'long', skin: 'dark', eye: 'fierce', brow: 'thick', hair: 'black', armor: 'plate', acc: 'none', bg: 'gate' },
  zhao_yun: { hat: 'helm', beard: 'none', skin: 'light', eye: 'sharp', brow: 'arch', hair: 'black', armor: 'plate', cloak: '#c8ccd4', acc: 'plume', bg: 'mount' },
  zhuge_liang: { hat: 'scholar', beard: 'mustache', skin: 'pale', eye: 'calm', brow: 'long', hair: 'black', armor: 'robe', acc: 'fan', bg: 'cloud' },
  liu_bei: { hat: 'cap', beard: 'jaw', skin: 'light', eye: 'calm', brow: 'arch', hair: 'black', armor: 'robe', acc: 'none', bg: 'cloud' },
  sun_quan: { hat: 'crown', beard: 'mustache', skin: 'light', eye: 'calm', brow: 'arch', hair: 'brown', armor: 'robe', acc: 'none', bg: 'banner' },
  sun_jian: { hat: 'helm', beard: 'jaw', skin: 'tan', eye: 'sharp', brow: 'slant', hair: 'black', armor: 'plate', acc: 'plume', bg: 'banner' },
  sun_ce: { hat: 'helm', beard: 'none', skin: 'light', eye: 'sharp', brow: 'slant', hair: 'black', armor: 'plate', cloak: '#a83232', acc: 'plume', bg: 'mount' },
  zhou_yu: { hat: 'cap', beard: 'none', skin: 'pale', eye: 'sharp', brow: 'arch', hair: 'black', armor: 'robe', acc: 'none', bg: 'cloud' },
  lu_bu: { hat: 'crown', beard: 'none', skin: 'light', eye: 'fierce', brow: 'slant', hair: 'black', armor: 'plate', cloak: '#8c2f24', acc: 'plume', bg: 'mount' },
  ma_chao: { hat: 'helm', beard: 'none', skin: 'light', eye: 'fierce', brow: 'slant', hair: 'black', armor: 'scale', cloak: '#c8ccd4', acc: 'plume', bg: 'mount' },
  huang_zhong: { hat: 'helm', beard: 'long', skin: 'tan', eye: 'sharp', brow: 'long', hair: 'salt', armor: 'scale', acc: 'none', bg: 'mount' },
  wei_yan: { hat: 'helm', beard: 'jaw', skin: 'bronze', eye: 'fierce', brow: 'slant', hair: 'black', armor: 'plate', acc: 'scar', bg: 'mount' },
  pang_tong: { hat: 'scholar', beard: 'long', skin: 'bronze2', eye: 'narrow', brow: 'long', hair: 'black', armor: 'robe', acc: 'none', bg: 'cloud' },
  jiang_wei: { hat: 'helm', beard: 'none', skin: 'tan', eye: 'sharp', brow: 'arch', hair: 'black', armor: 'plate', acc: 'plume', bg: 'mount' },
  deng_ai: { hat: 'cap', beard: 'jaw', skin: 'bronze', eye: 'narrow', brow: 'long', hair: 'salt', armor: 'plate', acc: 'none', bg: 'mount' },
  dong_zhuo: { hat: 'crown', beard: 'long', skin: 'bronze', eye: 'narrow', brow: 'thick', hair: 'black', armor: 'robe', acc: 'none', bg: 'gate' },
  taishi_ci: { hat: 'helm', beard: 'jaw', skin: 'tan', eye: 'sharp', brow: 'thick', hair: 'black', armor: 'plate', acc: 'scar', bg: 'mount' },
  gan_ning: { hat: 'band', beard: 'mustache', skin: 'bronze', eye: 'fierce', brow: 'slant', hair: 'black', armor: 'leather', acc: 'none', bg: 'cloud' },
  zhou_tai: { hat: 'band', beard: 'jaw', skin: 'dark', eye: 'big', brow: 'thick', hair: 'black', armor: 'scale', acc: 'scar', bg: 'cloud' },
  lu_meng: { hat: 'helm', beard: 'mustache', skin: 'tan', eye: 'sharp', brow: 'arch', hair: 'black', armor: 'plate', acc: 'none', bg: 'banner' },
  lu_xun: { hat: 'scholar', beard: 'none', skin: 'pale', eye: 'calm', brow: 'arch', hair: 'black', armor: 'robe', acc: 'fan', bg: 'cloud' },
  yan_liang: { hat: 'helm', beard: 'jaw', skin: 'bronze', eye: 'fierce', brow: 'thick', hair: 'black', armor: 'plate', acc: 'plume', bg: 'mount' },
  wen_chu: { hat: 'helm', beard: 'jaw', skin: 'dark', eye: 'fierce', brow: 'thick', hair: 'black', armor: 'plate', acc: 'plume', bg: 'mount' },
  hua_xiong: { hat: 'helm', beard: 'long', skin: 'bronze', eye: 'fierce', brow: 'slant', hair: 'black', armor: 'plate', acc: 'none', bg: 'mount' },
  gao_shun: { hat: 'helm', beard: 'none', skin: 'tan', eye: 'sharp', brow: 'arch', hair: 'black', armor: 'plate', acc: 'plume', bg: 'mount' },
  zhang_he: { hat: 'helm', beard: 'jaw', skin: 'tan', eye: 'sharp', brow: 'arch', hair: 'black', armor: 'plate', acc: 'none', bg: 'mount' },
  xu_huang: { hat: 'helm', beard: 'jaw', skin: 'bronze', eye: 'sharp', brow: 'thick', hair: 'black', armor: 'plate', acc: 'none', bg: 'mount' },
  cao_ren: { hat: 'helm', beard: 'jaw', skin: 'tan', eye: 'calm', brow: 'thick', hair: 'black', armor: 'plate', acc: 'none', bg: 'gate' },
  xiahou_yuan: { hat: 'helm', beard: 'mustache', skin: 'tan', eye: 'sharp', brow: 'arch', hair: 'black', armor: 'plate', acc: 'none', bg: 'mount' },
  jia_xu: { hat: 'cap', beard: 'long', skin: 'bronze2', eye: 'narrow', brow: 'long', hair: 'salt', armor: 'robe', acc: 'none', bg: 'cloud' },
  fa_zheng: { hat: 'cap', beard: 'mustache', skin: 'tan', eye: 'sharp', brow: 'arch', hair: 'black', armor: 'robe', acc: 'none', bg: 'cloud' },
  chen_gong: { hat: 'cap', beard: 'mustache', skin: 'light', eye: 'calm', brow: 'long', hair: 'black', armor: 'robe', acc: 'none', bg: 'cloud' },
  ju_shou: { hat: 'cap', beard: 'long', skin: 'tan', eye: 'sharp', brow: 'thick', hair: 'salt', armor: 'robe', acc: 'none', bg: 'cloud' },
  tian_feng: { hat: 'cap', beard: 'jaw', skin: 'light', eye: 'narrow', brow: 'slant', hair: 'black', armor: 'robe', acc: 'none', bg: 'cloud' },
  yue_jin: { hat: 'helm', beard: 'jaw', skin: 'light', eye: 'calm', brow: 'arch', hair: 'black', armor: 'plate', acc: 'none', bg: 'mount' },
  wutugu: { hat: 'band', beard: 'long', skin: 'dark', eye: 'big', brow: 'thick', hair: 'black', armor: 'leather', acc: 'tattoo', bg: 'mount' },
  wen_yang: { hat: 'helm', beard: 'none', skin: 'light', eye: 'fierce', brow: 'slant', hair: 'black', armor: 'scale', acc: 'plume', bg: 'mount' },
  lu_kang: { hat: 'scholar', beard: 'none', skin: 'pale', eye: 'calm', brow: 'arch', hair: 'black', armor: 'robe', acc: 'none', bg: 'cloud' },
  huangfu_song: { hat: 'helm', beard: 'long', skin: 'tan', eye: 'sharp', brow: 'long', hair: 'salt', armor: 'plate', acc: 'none', bg: 'mount' },
  zhu_jun: { hat: 'helm', beard: 'mustache', skin: 'tan', eye: 'calm', brow: 'arch', hair: 'black', armor: 'plate', acc: 'none', bg: 'gate' },
  lu_zhi: { hat: 'scholar', beard: 'long', skin: 'pale', eye: 'calm', brow: 'long', hair: 'white', armor: 'robe', acc: 'none', bg: 'cloud' },
  cheng_yu: { hat: 'cap', beard: 'mustache', skin: 'light', eye: 'narrow', brow: 'long', hair: 'black', armor: 'robe', acc: 'none', bg: 'gate' },
  li_ru: { hat: 'cap', beard: 'mustache', skin: 'bronze2', eye: 'narrow', brow: 'slant', hair: 'black', armor: 'robe', acc: 'none', bg: 'gate' },
  zhong_hui: { hat: 'crown', beard: 'none', skin: 'pale', eye: 'sharp', brow: 'arch', hair: 'black', armor: 'robe', acc: 'none', bg: 'banner' },
  pang_de: { hat: 'helm', beard: 'jaw', skin: 'bronze', eye: 'fierce', brow: 'thick', hair: 'black', armor: 'plate', acc: 'none', bg: 'mount' },
};

const HAT_KEYS = ['helm', 'cap', 'band', 'topknot', 'jeonrip'];
const BEARD_KEYS = ['none', 'mustache', 'jaw', 'long'];

/* ---------- 인상 뽑기 ----------
   쓰개·수염·살색처럼 손으로 고른 값(SIGN)이 있으면 그것을 쓰고,
   나머지 384명은 병과·특기·능력치·나이대에서 뽑는다. */
export function portraitFeatures(gid, general, style) {
  const g = general || {};
  const seed = hash(String(gid || 'x'));
  const r = (i) => rnd(seed % 9973, i);
  const war = num(g.war, 60), lead = num(g.lead, 60), int = num(g.int, 60);
  const pol = num(g.pol, 60), cha = num(g.cha, 60);
  const arms = g.arms || '보병';
  const year = num(g.appearYear, 220);
  const st = style || {};
  const sg = SIGN[String(gid)] || {};

  const veteran = year <= 190 && war >= 80 && r(30) < 0.5;
  const scholar = int >= 88 || (int >= 84 && war < 70);
  const brute = war >= 92;

  let hat = sg.hat;
  if (st.hat != null) hat = HAT_KEYS[Math.max(0, Math.min(4, Math.floor(st.hat)))] || 'helm';
  if (!hat) {
    if (scholar) hat = r(3) < 0.45 ? 'scholar' : 'cap';
    else if (arms === '궁병') hat = r(4) < 0.45 ? 'jeonrip' : 'band';
    else if (arms === '수군') hat = r(5) < 0.6 ? 'band' : 'helm';
    else if (arms === '기병') hat = r(6) < 0.72 ? 'helm' : 'band';
    else hat = r(6) < 0.55 ? 'helm' : r(7) < 0.55 ? 'band' : 'topknot';
    if (cha >= 92 && r(8) < 0.25) hat = 'crown';
  }

  let beard = sg.beard;
  if (st.beard != null) beard = BEARD_KEYS[Math.max(0, Math.min(3, Math.floor(st.beard)))] || 'none';
  if (!beard) {
    if (veteran) beard = r(9) < 0.55 ? 'long' : 'jaw';
    else if (scholar) beard = r(10) < 0.5 ? 'mustache' : 'long';
    else if (brute) beard = r(11) < 0.4 ? 'jaw' : r(12) < 0.4 ? 'long' : 'none';
    else beard = r(11) < 0.34 ? 'none' : r(12) < 0.5 ? 'mustache' : r(13) < 0.5 ? 'jaw' : 'long';
  }

  let skin = sg.skin;
  if (st.skin != null) skin = ['pale', 'light', 'tan', 'dark'][Math.max(0, Math.min(3, Math.floor(st.skin)))] || 'light';
  if (!skin) skin = r(14) < 0.3 ? 'pale' : r(15) < 0.55 ? 'light' : r(16) < 0.6 ? 'tan' : 'bronze';
  if (!sg.skin && st.skin == null && brute && r(17) < 0.35) skin = 'bronze2';

  const eye = sg.eye || (brute ? 'fierce' : int >= 90 ? (r(18) < 0.5 ? 'narrow' : 'calm') : war >= 85 ? 'sharp' : r(19) < 0.4 ? 'calm' : 'sharp');
  const brow = sg.brow || (brute ? 'thick' : int >= 90 ? 'long' : war >= 85 ? 'slant' : r(20) < 0.45 ? 'arch' : 'long');
  const hair = sg.hair || (veteran ? (r(21) < 0.5 ? 'salt' : 'white') : r(22) < 0.72 ? 'black' : 'brown');
  const armor = sg.armor || (scholar ? 'robe' : arms === '궁병' ? 'leather' : arms === '수군' ? 'scale' : arms === '기병' ? 'plate' : r(23) < 0.6 ? 'plate' : 'scale');
  const acc = sg.acc || (brute && r(24) < 0.35 ? 'scar' : scholar && r(25) < 0.4 ? 'fan' : 'none');
  const bg = sg.bg || (arms === '수군' ? 'cloud' : arms === '기병' ? 'mount' : arms === '궁병' ? 'banner' : r(26) < 0.5 ? 'mount' : 'cloud');
  const cloak = sg.cloak || null;

  return {
    hat, beard, skin, eye, brow, hair, armor, acc, bg, cloak,
    war, lead, int, pol, cha, veteran, scholar, brute,
    ageMark: veteran || r(27) < 0.25,
    scar: acc === 'scar' || r(28) < 0.08,
    heavy: war >= 80 && cha < 80,
    seed,
    r,
  };
}

/* ---------- 얼굴 조명: 타원 표면의 법선 → 5단 피부색 ---------- */
function skinShade(skin, nx, ny, nz, x, y) {
  const d = nx * -0.46 + ny * -0.5 + nz * 0.73;
  const t = clamp01((d + 0.2) / 1.05);
  let idx;
  if (t > 0.94) idx = 0; else if (t > 0.82) idx = 1; else if (t > 0.56) idx = 2; else if (t > 0.32) idx = 3; else idx = 4;
  const edge = [0.94, 0.82, 0.56, 0.32][Math.max(0, Math.min(3, idx))];
  if (Math.abs(t - edge) < 0.022 && ((x + y) & 1)) idx = Math.min(4, idx + 1);
  return [skin.hi, skin.lt, skin.md, skin.bs, skin.sh][idx];
}

/* ---------- 그리기 ---------- */
function build(gid, general, fac, style) {
  const f = portraitFeatures(gid, general, style);
  const skin = SKINS[f.skin] || SKINS.light;
  const hairC = HAIRS[f.hair] || HAIRS.black;
  const ar = ARMOR[f.armor] || ARMOR.plate;
  const gold = '#d9ab63', goldHi = '#f4dda9', goldDk = '#8a6532';
  const cloth = mix(fac, '#1a130d', 0.42);
  const clothHi = mix(fac, '#ffdcaa', 0.34);
  const clothDk = mix(fac, '#0b0806', 0.62);
  const r = f.r;

  const grid = new Array(GW * GH).fill(null);
  const set = (x, y, c) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= GW || y >= GH || !c) return;
    grid[y * GW + x] = q(c);
  };
  const get = (x, y) => (x < 0 || y < 0 || x >= GW || y >= GH ? null : grid[y * GW + x]);
  const rect = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c); };
  const hline = (x0, x1, y, c) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) set(x, y, c); };
  const vline = (x, y0, y1, c) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) set(x, y, c); };
  const ellipse = (eax, eay, erx, ery, c) => {
    for (let y = Math.floor(eay - ery); y <= Math.ceil(eay + ery); y++) {
      for (let x = Math.floor(eax - erx); x <= Math.ceil(eax + erx); x++) {
        const dx = (x - eax) / erx, dy = (y - eay) / ery;
        if (dx * dx + dy * dy <= 1) set(x, y, c);
      }
    }
  };

  /* ---- 흉상 비율 ----
     두상 11~53, 얼굴 21~56, 어깨선 60, 가슴 96까지.
     눈은 얼굴 위에서 54%, 코끝 75%, 입 89% (얼굴 21.5~55.5 기준) */
  const cx = 48;
  const skullTop = 11, skullCy = 32, skullRx = 16.4, skullRy = 21;
  const faceTop = 21.5, chin = 55.5, cy = (faceTop + chin) / 2, ry = (chin - faceTop) / 2;
  const rx = 12.6 + (f.cha - 60) / 420;
  const eyeY = 40, browY = 35.6, noseY = 46.6, mouthY = 50.6;
  const eyeDx = 6.5;
  const jaw = 0.3 + (1 - clamp01((f.cha - 40) / 90)) * 0.18;

  /* --- 배경 먼지 (인물 뒤) --- */
  for (let i = 0; i < 6; i++) {
    const mx = 9 + Math.floor(r(70 + i) * (GW - 18));
    const my = 10 + Math.floor(r(80 + i) * 44);
    if (Math.abs(mx - cx) < 28) continue;
    set(mx, my, mix(fac, '#ffe6bc', 0.3));
  }

  /* --- 망토 (몸 뒤 실루엣) --- */
  if (f.cloak) {
    for (let y = 56; y < GH; y++) {
      const t = clamp01((y - 56) / 40);
      const half = 22 + t * 22;
      for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
        const nx = (x - cx) / half;
        let c = mix(f.cloak, '#0b0806', 0.34 + Math.abs(nx) * 0.3);
        if (nx < -0.55) c = light(c, 0.18);
        if (nx > 0.64) c = light(c, -0.24);
        set(x, y, c);
      }
    }
  }

  /* --- 몸통: 어깨가 둥글게 떨어지는 흉상 --- */
  const bodyHalf = (y) => {
    if (y < 60) return 6.8;
    if (y < 67) return 13.5 + (y - 60) * 1.7;      // 13.5 → 25.4
    if (y < 74) return 25.4 + (y - 67) * 0.95;     // 25.4 → 32
    return 32 + (y - 74) * 0.17;                   // → 35.7
  };
  for (let y = 52; y < GH; y++) {
    const half = bodyHalf(y);
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
      const nx = (x - cx) / half;
      // 옷깃 아래 가슴은 천, 어깨는 갑주
      const armor = f.armor !== 'robe' && (y < 70 || Math.abs(nx) > 0.62);
      let c;
      if (armor) {
        c = mix(ar.line, ar.md, 0.42 + (1 - Math.abs(nx)) * 0.32);
      } else {
        c = mix(clothDk, cloth, 0.48 + (1 - Math.abs(nx)) * 0.42);
        const fold = Math.sin((x - cx) * 0.36 + y * 0.26);
        if (fold > 0.9) c = light(c, -0.12);
      }
      if (nx < -0.62) c = light(c, 0.16);
      else if (nx > 0.58) c = light(c, -0.26);
      set(x, y, c);
    }
  }
  // 어깨 마감선 — 판금 위쪽에만 금실을 얹는다
  for (const side of [-1, 1]) {
    for (let y = 59; y <= 61; y++) {
      const half = bodyHalf(y);
      set(Math.round(cx + side * (half - 0.8)), y, gold);
    }
  }

  // 어깨 판금 — 두 겹만, 어깨 끝을 감싸며 둥글게
  for (const side of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const yy = 59 + k * 4;
      const inner = Math.round(bodyHalf(yy) * 0.42);
      const outer = bodyHalf(yy) + 1.5;
      const x0 = side < 0 ? Math.round(cx - outer) : Math.round(cx + inner);
      const w = Math.round(outer - inner);
      for (let i = 0; i < w; i++) {
        const t = i / Math.max(1, w - 1);
        const base = mix(ar.lt, ar.dk, 0.32);
        let c = side < 0 ? light(base, 0.3 - t * 0.2) : light(base, 0.14 - t * 0.32);
        set(x0 + i, yy, c);
        set(x0 + i, yy + 1, c);
        set(x0 + i, yy + 2, light(c, -0.34));
      }
      set(side < 0 ? x0 : x0 + w - 1, yy, goldHi);
      set(side < 0 ? x0 + 1 : x0 + w - 2, yy, gold);
    }
  }

  // 가슴 찰갑 — 아래쪽 절반에만 판을 얹는다
  if (f.armor !== 'robe') {
    for (let y = 74; y < GH; y += 4) {
      const half = bodyHalf(y) * 0.82;
      for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
        const c = get(x, y);
        if (!c) continue;
        set(x, y, light(c, 0.16));
        set(x, y + 1, light(c, -0.28));
      }
      for (let x = Math.round(cx - half) + 5; x <= Math.round(cx + half) - 4; x += 8) {
        const c = get(x, y - 1);
        if (c) set(x, y - 1, ar.rivet);
      }
    }
  }

  // 가슴 장식 — 금빛 고리
  const chestY = 66;
  set(cx, chestY, goldHi); set(cx, chestY + 1, gold); set(cx, chestY + 2, gold);
  set(cx, chestY + 3, goldDk);
  set(cx - 1, chestY + 1, gold); set(cx + 1, chestY + 1, gold);
  set(cx - 2, chestY + 2, goldDk); set(cx + 2, chestY + 2, goldDk);
  set(cx - 3, chestY + 1, mix(ar.dk, goldDk, 0.4)); set(cx + 3, chestY + 1, mix(ar.dk, goldDk, 0.4));

  /* --- 옷깃 · 목 --- */
  for (let y = 56; y <= 66; y++) {
    const half = 4.6 + (y - 56) * 1.6;
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
      const nx = (x - cx) / half;
      let c = nx < -0.1 ? clothHi : cloth;
      if (y <= 57) c = light(c, 0.22);
      if (nx > 0.5) c = light(c, -0.26);
      set(x, y, c);
    }
  }
  for (let y = 57; y <= 64; y++) {
    set(cx - 4, y, light(clothHi, 0.3));
    set(cx - 3, y, light(clothHi, 0.12));
    set(cx + 4, y, light(cloth, -0.2));
  }

  // 목
  for (let y = 50; y <= 64; y++) {
    for (let x = cx - 6; x <= cx + 6; x++) {
      const nx = (x - cx) / 6.6, ny = (y - 55) / 8.5;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      let c = skinShade(skin, nx * 0.6, ny, nz, x, y);
      if (y < 56) c = light(c, -0.36);
      if (x > cx + 3) c = light(c, -0.14);
      set(x, y, c);
    }
  }

  /* --- 머리카락: 두상 덩어리 (얼굴 뒤) --- */
  const hairTone = (nx, ny) => {
    let c = mix(hairC.base, hairC.hi, clamp01(1 - Math.abs(nx + 0.35) * 0.9) * 0.5);
    if (nx > 0.45) c = light(c, -0.26);
    if (ny < -0.4) c = light(c, 0.08);
    return c;
  };
  for (let y = skullTop; y <= Math.round(skullCy + skullRy); y++) {
    const vy = (y - skullCy) / skullRy;
    const hw = skullRx * Math.sqrt(Math.max(0, 1 - vy * vy));
    for (let x = Math.round(cx - hw); x <= Math.round(cx + hw); x++) {
      const nx = (x - cx) / Math.max(1, hw);
      set(x, y, hairTone(nx, vy));
    }
  }

  /* --- 얼굴 --- */
  const faceColor = (x, y, nx, vy) => {
    let c = skin.md;
    if (nx < -0.34) c = skin.lt;
    if (nx < -0.78) c = skin.hi;
    if (nx > 0.2) c = skin.bs;
    if (nx > 0.68) c = skin.sh;
    // 톤 경계는 체커로 섞어 도트 특유의 부드러운 단차를 만든다
    const odd = ((x + y) & 1) === 0;
    if (odd) {
      if (Math.abs(nx + 0.34) < 0.06) c = skin.md;
      else if (Math.abs(nx - 0.2) < 0.06) c = skin.md;
      else if (Math.abs(nx + 0.78) < 0.06) c = skin.lt;
      else if (Math.abs(nx - 0.68) < 0.06) c = skin.bs;
    }
    if (vy > 0.5) c = mix(c, skin.sh, 0.34);
    if (vy > 0.84) c = mix(c, skin.sh, 0.44);
    if (vy < -0.62) c = mix(c, skin.lt, 0.3);
    // 볼 붉은기
    if (vy > 0.12 && vy < 0.42 && nx > -0.55 && nx < 0.1) c = mix(c, '#c0705a', 0.16);
    // 광대 아래 그늘
    if (vy > 0.02 && vy < 0.4 && nx > 0.05 && nx < 0.55) c = mix(c, skin.sh, 0.18);
    return c;
  };
  for (let y = Math.floor(faceTop); y <= Math.ceil(chin); y++) {
    const vy = (y - cy) / ry;
    let rrx = rx;
    if (vy > 0.22) rrx = rx * (1 - Math.pow((vy - 0.22) / 0.78, 1.6) * jaw);
    if (vy < -0.62) rrx *= 0.92;
    for (let x = Math.round(cx - rrx); x <= Math.round(cx + rrx); x++) {
      const nx = (x - cx) / rrx;
      let c = faceColor(x, y, nx, vy);
      if (rrx - Math.abs(x - cx) < 1.1) c = mix(c, skin.sh, 0.5);
      set(x, y, c);
    }
  }
  // 턱 밑 그늘
  for (let x = Math.round(cx - rx * 0.44); x <= Math.round(cx + rx * 0.44); x++) {
    set(x, Math.round(chin), light(skin.dp, 0.1));
  }
  // 귀
  for (const side of [-1, 1]) {
    const ex = Math.round(cx + side * (rx + 0.2));
    for (let y = eyeY - 2; y <= eyeY + 5; y++) {
      set(ex, y, side < 0 ? skin.md : light(skin.bs, -0.08));
      set(ex + side, y, side < 0 ? light(skin.bs, 0.1) : light(skin.sh, -0.06));
    }
    set(ex, eyeY + 2, light(skin.md, -0.12));
    set(ex + side, eyeY + 2, light(skin.dp, 0));
  }

  /* --- 눈썹 --- */
  const browC = mix(hairC.base, '#4a3722', 0.28);
  for (const side of [-1, 1]) {
    const bw = f.brow === 'thick' ? 9 : f.brow === 'long' ? 10 : 8;
    const x0 = Math.round(cx + side * (eyeDx - 4));
    for (let i = 0; i < bw; i++) {
      const x = x0 + side * i;
      const p = i / (bw - 1);
      let lift = 0;
      if (f.brow === 'arch') lift = -Math.round(Math.sin(p * Math.PI) * 2);
      if (f.brow === 'slant') lift = -Math.round(p * 2.4);
      if (f.brow === 'long') lift = -Math.round(Math.sin(p * Math.PI) * 1.4);
      const yy = Math.round(browY + lift);
      const c = i === 0 ? light(browC, 0.2) : i >= bw - 2 ? light(browC, -0.2) : browC;
      set(x, yy, c);
      if (f.brow === 'thick' && p > 0.15 && p < 0.85) set(x, yy + 1, light(browC, -0.16));
    }
  }

  /* --- 눈 --- */
  const lash = hairC.lash;
  const sclera = mix('#f6ecd8', skin.lt, 0.34);
  const irisC = mix('#7d552d', '#301d0d', 0.32 + r(31) * 0.3);
  for (const side of [-1, 1]) {
    const ex = Math.round(cx + side * eyeDx);
    const out = side;
    for (let i = -2; i <= 2; i++) set(ex + i, eyeY - 2, mix(skin.bs, skin.sh, 0.3));
    for (let i = -3; i <= 2; i++) set(ex + i, eyeY - 1, i < -2 ? light(lash, 0.2) : lash);
    set(ex - 2, eyeY, sclera);
    set(ex - 1, eyeY, irisC);
    set(ex, eyeY, mix(irisC, '#140c07', 0.6));
    set(ex + 1, eyeY, irisC);
    set(ex + 2, eyeY, sclera);
    set(ex - 1, eyeY - 1, '#fff8dc');
    set(ex - 2, eyeY + 1, light(skin.sh, 0.22));
    set(ex - 1, eyeY + 1, light(skin.sh, 0.16));
    set(ex, eyeY + 1, light(skin.sh, 0.1));
    set(ex + 1, eyeY + 1, light(skin.sh, 0.04));
    if (f.eye === 'sharp' || f.eye === 'fierce') {
      set(ex + out * 3, eyeY - 1, lash);
      set(ex + out * 3, eyeY, mix(skin.bs, lash, 0.4));
    }
    if (f.eye === 'calm') set(ex + out * 3, eyeY, light(skin.bs, -0.04));
    if (f.eye === 'fierce') { set(ex + out * 2, eyeY - 2, light(lash, 0.26)); set(ex + out * 3, eyeY - 2, mix(skin.bs, lash, 0.35)); }
    if (f.eye === 'big') { set(ex - 2, eyeY + 1, light(skin.sh, 0.26)); set(ex + 2, eyeY + 1, light(skin.sh, 0.14)); }
    if (f.eye === 'narrow') set(ex - 3, eyeY - 1, mix(skin.bs, lash, 0.4));
  }

  /* --- 코 --- */
  for (let y = eyeY + 2; y <= noseY - 2; y++) {
    set(cx - 1, y, light(skin.hi, 0.1));
    set(cx - 2, y, light(skin.lt, 0.02));
    set(cx + 1, y, light(skin.sh, -0.08));
    set(cx + 2, y, mix(skin.bs, skin.sh, 0.35));
  }
  // 광대 하이라이트 — 빛을 받는 쪽 볼
  for (let x = cx - 8; x <= cx - 5; x++) set(x, eyeY + 3, light(skin.md, 0.14));
  for (let x = cx - 9; x <= cx - 6; x++) set(x, eyeY + 4, light(skin.md, 0.08));
  set(cx, noseY, light(skin.lt, 0.2));
  set(cx - 1, noseY, light(skin.lt, 0.12));
  set(cx - 2, noseY, light(skin.sh, 0.0));
  set(cx + 1, noseY, light(skin.sh, -0.12));
  set(cx + 2, noseY, light(skin.sh, -0.16));
  set(cx, noseY + 1, light(skin.dp, 0.14));
  set(cx - 1, noseY + 1, light(skin.dp, 0.06));
  set(cx + 1, noseY + 1, light(skin.dp, -0.04));
  set(cx - 2, noseY + 1, light(skin.dp, -0.08));
  set(cx + 2, noseY + 1, light(skin.dp, -0.12));

  /* --- 입 --- */
  const lipC = mix('#a95c44', skin.bs, 0.34);
  hline(cx - 3, cx + 3, mouthY, lipC);
  set(cx - 1, mouthY - 1, light(skin.lt, 0.04));
  set(cx, mouthY - 1, light(skin.lt, 0.08));
  set(cx + 1, mouthY - 1, light(skin.md, 0.02));
  set(cx - 3, mouthY, light(lipC, -0.18));
  set(cx + 3, mouthY, light(lipC, -0.22));
  set(cx - 4, mouthY - 1, light(skin.sh, -0.02));
  set(cx + 4, mouthY - 1, light(skin.sh, -0.06));
  set(cx - 2, mouthY + 1, light(skin.lt, 0.2));
  set(cx - 1, mouthY + 1, light(skin.lt, 0.16));
  set(cx, mouthY + 1, light(skin.lt, 0.06));
  set(cx + 1, mouthY + 1, light(skin.md, 0.04));
  set(cx + 2, mouthY + 1, light(skin.md, -0.04));
  if (f.eye === 'fierce' || f.brute) { set(cx - 2, mouthY - 1, light(skin.dp, 0.06)); set(cx + 2, mouthY - 1, light(skin.dp, 0.02)); }

  /* --- 수염 --- */
  const beardC = mix(hairC.base, '#4e3a26', 0.26);
  const beardHi = mix(hairC.hi, '#c9a46a', 0.16);
  if (f.beard !== 'none') {
    for (let x = cx - 5; x <= cx + 5; x++) {
      const d = Math.abs(x - cx);
      const yy = mouthY - 2 + (d > 3 ? 1 : 0);
      set(x, yy, x < cx ? light(beardC, 0.14) : beardC);
      if (d <= 4) set(x, yy + 1, x < cx ? beardC : light(beardC, -0.1));
      if (d === 5) set(x, yy + 1, light(beardC, -0.16));
    }
  }
  if (f.beard === 'jaw' || f.beard === 'long') {
    for (const side of [-1, 1]) {
      for (let y = eyeY + 3; y <= mouthY + 3; y++) {
        const t = (y - eyeY) / (mouthY + 3 - eyeY);
        const bx = Math.round(cx + side * (rx - 0.4 - t * 1.1));
        set(bx, y, side < 0 ? light(beardC, 0.14) : beardC);
        if (t < 0.6 && t > 0.1) set(bx + side, y, side < 0 ? light(beardC, -0.04) : light(beardC, -0.14));
      }
    }
    for (let x = cx - 6; x <= cx + 6; x++) {
      const d = Math.abs(x - cx);
      const yy = mouthY + 2 + Math.round(d * 0.2);
      set(x, yy, x < cx ? light(beardC, 0.12) : beardC);
      set(x, yy + 1, light(beardC, -0.02));
      if (d < 4) set(x, yy + 2, light(beardC, -0.12));
    }
  }
  if (f.beard === 'long') {
    const len = 18 + Math.round(r(32) * 6) + (f.veteran ? 6 : 0);
    for (let y = mouthY + 1; y <= mouthY + 1 + len; y++) {
      const t = (y - (mouthY + 1)) / len;
      const w = Math.max(1, Math.round(5.8 - t * 4.4));
      for (let x = cx - w; x <= cx + w; x++) {
        let c = x < cx ? light(beardC, 0.14 - t * 0.08) : beardC;
        if (x === cx - w) c = light(c, -0.14);
        if (t > 0.8) c = light(c, -0.1);
        set(x, y, c);
      }
      if (y % 4 === 0) set(cx - 1, y, beardHi);
      if (t < 0.18) { set(cx - w - 1, y, light(beardC, -0.12)); set(cx + w + 1, y, light(beardC, -0.14)); }
    }
  }

  /* --- 흉터 · 문신 · 나이 자국 --- */
  if (f.scar) for (let i = 0; i < 5; i++) set(cx + 7 + (i % 2), eyeY - 3 + i, light(skin.dp, -0.14));
  if (f.acc === 'tattoo') for (let i = 0; i < 6; i++) set(cx - 9 - (i % 2), eyeY + 1 + i, mix('#35507a', skin.dp, 0.45));
  if (f.ageMark) {
    set(cx - 8, eyeY - 5, light(skin.bs, -0.1));
    set(cx - 7, eyeY - 5, light(skin.bs, -0.04));
    set(cx + 7, eyeY - 5, light(skin.bs, -0.06));
    set(cx + 8, eyeY - 5, light(skin.bs, -0.12));
  }

  /* --- 앞머리 (얼굴 위) --- */
  for (let x = Math.round(cx - skullRx); x <= Math.round(cx + skullRx); x++) {
    const nx = (x - cx) / skullRx;
    const edge = 25.2
      + Math.sin((x - 20) * 0.5) * 1.2
      + Math.sin((x - 20) * 1.6) * 0.5
      - Math.abs(x - cx) * 0.2
      + rnd(x + 17, 33) * 1.1;
    for (let y = Math.round(edge) - 5; y <= Math.round(edge); y++) {
      if (y > 50) break;
      const inside = ((x - cx) / (skullRx + 0.4)) ** 2 + ((y - skullCy) / (skullRy + 0.4)) ** 2 <= 1.08;
      if (!inside) continue;
      const t = (y - (edge - 5)) / 5;
      set(x, y, t > 0.7 ? light(hairTone(nx, -0.3), -0.16) : hairTone(nx, -0.4));
    }
  }
  // 옆머리 — 귀 앞까지
  for (const side of [-1, 1]) {
    for (let y = 25; y <= 46; y++) {
      const t = (y - 25) / 21;
      const bx = Math.round(cx + side * (rx - 1.0 - Math.max(0, t - 0.5) * 3));
      set(bx, y, side < 0 ? mix(hairC.base, hairC.hi, 0.38) : hairC.base);
      if (t > 0.35) set(bx + side, y, side < 0 ? hairC.base : light(hairC.base, -0.18));
    }
  }
  // 정수리 윤기
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 3; k++) {
      set(38 - i + k * 0.5, 15 + i * 2 + k * 0.6, mix(hairC.hi, '#d8b070', 0.22));
    }
  }

  // 이마에 드리운 머리 그림자
  for (let x = Math.round(cx - rx + 1.5); x <= Math.round(cx + rx - 1.5); x++) {
    const nx = (x - cx) / rx;
    for (let y = 25; y <= 28; y++) {
      const c = get(x, y);
      if (!c) continue;
      set(x, y, mix(c, skin.sh, 0.3 - Math.abs(nx) * 0.08));
    }
  }

  /* --- 쓰개 --- */
  const hatBase = 22;
  if (f.hat === 'helm') {
    const domeTop = 4;
    for (let y = domeTop; y <= hatBase + 2; y++) {
      const vy = (y - (domeTop + 9)) / 11.6;
      const half = 16.8 * Math.sqrt(Math.max(0.05, 1 - vy * vy * 0.66));
      for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
        const nx = (x - cx) / half;
        let c = nx < -0.3 ? mix(ar.lt, '#9aabb8', 0.5) : nx > 0.45 ? ar.dk : ar.md;
        if (vy < -0.4) c = light(c, 0.26);
        if (vy > 0.62) c = light(c, -0.14);
        set(x, y, c);
      }
    }
    hline(Math.round(cx - 16), Math.round(cx + 16), hatBase + 2, gold);
    hline(Math.round(cx - 15), Math.round(cx + 15), hatBase + 3, goldDk);
    set(cx, hatBase + 1, goldHi);
    for (let x = Math.round(cx - 14); x <= Math.round(cx + 14); x += 4) set(x, hatBase + 1, goldHi);
    for (const side of [-1, 1]) {
      for (let y = hatBase + 3; y <= eyeY + 4; y++) {
        const t = (y - hatBase) / (eyeY + 4 - hatBase);
        const bx = Math.round(cx + side * (rx - 0.4 + t * 1.2));
        set(bx, y, side < 0 ? mix(ar.lt, '#8293a0', 0.35) : ar.dk);
        set(bx + side, y, ar.line);
        if (y === hatBase + 4) set(bx, y, gold);
      }
    }
    const pl = f.acc === 'plume' ? 15 : 10;
    for (let i = 0; i < pl; i++) {
      const yy = domeTop - 1 - i;
      const spread = Math.round(Math.sin(i * 0.5) * 2.8);
      set(cx + spread, yy, i > pl - 5 ? mix(clothHi, '#fff0cc', 0.3) : clothHi);
      set(cx + spread + 1, yy, cloth);
      if (i < pl - 4) set(cx + spread - 1, yy, clothDk);
    }
  } else if (f.hat === 'cap') {
    const capTop = 5;
    for (let y = capTop; y <= hatBase + 1; y++) {
      const half = 9.6 + (y - capTop) * 0.3;
      for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
        const nx = (x - cx) / half;
        set(x, y, nx < -0.3 ? '#3c3a46' : nx > 0.42 ? '#16151f' : '#25252f');
      }
    }
    hline(Math.round(cx - 10), Math.round(cx + 10), hatBase, gold);
    hline(Math.round(cx - 9), Math.round(cx + 9), hatBase + 1, goldDk);
    set(cx, capTop - 1, goldHi);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 10; i++) {
        const yy = hatBase - 2 + Math.round(i * 0.16);
        set(cx + side * (10 + i), yy, i % 2 ? '#35333f' : '#1c1b26');
        set(cx + side * (10 + i), yy + 1, '#121118');
      }
    }
  } else if (f.hat === 'band') {
    for (let y = hatBase - 2; y <= hatBase + 4; y++) {
      for (let x = Math.round(cx - skullRx); x <= Math.round(cx + skullRx); x++) {
        const inside = ((x - cx) / (skullRx + 0.6)) ** 2 + ((y - skullCy) / (skullRy + 0.6)) ** 2 <= 1.04;
        if (!inside) continue;
        const nx = (x - cx) / skullRx;
        set(x, y, nx < -0.2 ? light(clothHi, -0.06) : nx > 0.45 ? clothDk : cloth);
      }
    }
    hline(Math.round(cx - 14), Math.round(cx + 14), hatBase - 2, light(cloth, 0.2));
    for (let i = 0; i < 12; i++) {
      set(Math.round(cx - skullRx - 1 - i * 0.3), hatBase + 2 + i, i % 2 ? cloth : clothHi);
      if (i % 3 === 0) set(Math.round(cx - skullRx - 2 - i * 0.3), hatBase + 3 + i, clothDk);
    }
    set(Math.round(cx + 12), hatBase - 1, light(cloth, -0.1));
    set(Math.round(cx + 13), hatBase + 1, clothDk);
    set(Math.round(cx + 13), hatBase + 2, clothDk);
  } else if (f.hat === 'topknot') {
    ellipse(cx, 10, 5, 4.4, hairC.base);
    ellipse(cx - 1, 8, 2.5, 2, mix(hairC.base, hairC.hi, 0.6));
    hline(Math.round(cx - 5), Math.round(cx + 4), 10, gold);
    for (let i = 0; i < 5; i++) set(cx + i - 1, 8, i < 4 ? goldHi : gold);
    for (let i = 0; i < 9; i++) set(cx + 5 + i, 12 - Math.round(i * 0.25), i % 2 ? gold : goldDk);
  } else if (f.hat === 'jeonrip') {
    for (let x = Math.round(cx - 24); x <= Math.round(cx + 24); x++) {
      const dx = (x - cx) / 24;
      const th = Math.max(2, Math.round(4 * Math.sqrt(Math.max(0, 1 - dx * dx))));
      for (let k = 0; k < th; k++) set(x, hatBase + k, k === 0 ? '#5c4d32' : k === 1 ? '#3d3321' : '#251e14');
    }
    for (let y = 10; y <= hatBase; y++) {
      const half = 9.8 - (hatBase - y) * 0.18;
      for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
        const nx = (x - cx) / half;
        set(x, y, nx < -0.2 ? '#70603f' : nx > 0.42 ? '#2f2719' : '#483c27');
      }
    }
    set(cx, 9, '#cf5a41');
    set(cx, 8, '#9a3a2a');
    for (let i = 0; i < 5; i++) set(cx - 1 + (i % 2), 7 - i, i > 2 ? mix(clothHi, '#ffd0a8', 0.2) : clothHi);
  } else if (f.hat === 'crown') {
    const cTop = 6;
    hline(Math.round(cx - 11), Math.round(cx + 11), hatBase, gold);
    hline(Math.round(cx - 10), Math.round(cx + 10), hatBase + 1, goldDk);
    hline(Math.round(cx - 10), Math.round(cx + 10), hatBase + 2, goldDk);
    for (let i = -1; i <= 1; i++) {
      const px = cx + i * 8;
      const h = i === 0 ? 12 : 9;
      for (let y = 1; y <= h; y++) {
        const w = Math.max(0, Math.round((h - y) / 3.8));
        set(px - w, cTop + y, gold);
        set(px + w, cTop + y, goldDk);
        if (w === 0) set(px, cTop + y, goldHi);
      }
      set(px, cTop + 1, '#e7d089');
      set(px, cTop + 2, '#f7e9bb');
    }
    set(cx - 8, cTop + 8, '#b5443a'); set(cx + 8, cTop + 8, '#3f6f9e'); set(cx, cTop + 6, '#c9e0d0');
    for (let x = Math.round(cx - 10); x <= Math.round(cx + 10); x += 4) set(x, hatBase - 1, '#f2d79b');
  } else if (f.hat === 'scholar') {
    for (let y = 10; y <= hatBase + 2; y++) {
      const half = 11.6 - (hatBase + 2 - y) * 0.28;
      for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
        const nx = (x - cx) / half;
        set(x, y, nx < -0.25 ? '#f4eede' : nx > 0.45 ? '#c4bdad' : '#e3dcca');
      }
    }
    hline(Math.round(cx - 11), Math.round(cx + 11), hatBase + 2, '#8d8574');
    for (let i = 0; i < 12; i++) {
      const yy = 9 - i;
      const xx = cx + 9 + Math.round(Math.sin(i * 0.36) * 3.6 + i * 0.4);
      set(xx, yy, i % 3 === 0 ? '#fff8ea' : '#e5decd');
      set(xx + 1, yy, '#beb7a7');
    }
  }

  /* --- 부채 --- */
  if (f.acc === 'fan') {
    const fx = cx + 20, fy = 68;
    for (let i = 0; i < 13; i++) {
      const a = -1.05 + i * 0.17;
      for (let rr = 2; rr < 13; rr++) {
        const x = Math.round(fx + Math.cos(a) * rr);
        const y = Math.round(fy - Math.sin(a) * rr * 0.8);
        set(x, y, rr > 11 ? '#8a8272' : rr % 2 ? '#f2ecdd' : '#dad3c2');
      }
    }
    for (let i = 0; i < 7; i++) set(fx - 1 + (i % 2), fy + i, i % 2 ? '#8a6532' : '#5c4326');
  }
  /* --- 림라이트 --- */
  const lit = grid.slice();
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      const c = lit[y * GW + x];
      if (!c) continue;
      const left = x > 0 ? lit[y * GW + x - 1] : null;
      const right = x + 1 < GW ? lit[y * GW + x + 1] : null;
      const up = y > 0 ? lit[(y - 1) * GW + x] : null;
      if (!left) grid[y * GW + x] = q(light(c, 0.26));
      else if (!right) grid[y * GW + x] = q(light(c, -0.24));
      else if (!up) grid[y * GW + x] = q(light(c, 0.1));
    }
  }

  return { grid, f, fac, cloth };
}

/* ---------- SVG ---------- */
function goldLine(fac) { return mix(fac, '#e8c98d', 0.6); }

function backdropSVG(f, fac, cloth) {
  const glow = mix(fac, '#ffe4b4', 0.34);
  const mid = mix(fac, '#2a1e14', 0.34);
  const deep = mix(fac, '#0a0705', 0.76);
  let motif = '';
  if (f.bg === 'mount') {
    motif = `<path d="M0 82l12-11 9 7 8-12 12 15 9-7 11 9 10-6 11 8v11H0z" fill="${mix(fac, '#120d09', 0.62)}" opacity=".5"/>`
      + `<path d="M0 91l18-7 15 5 17-8 16 7 15-4 15 5v7H0z" fill="${deep}" opacity=".85"/>`;
  } else if (f.bg === 'banner') {
    motif = `<path d="M9 20h7v40l-3.5 5-3.5-5z" fill="${cloth}" opacity=".45"/>`
      + `<path d="M80 20h7v40l-3.5 5-3.5-5z" fill="${cloth}" opacity=".45"/>`
      + `<path d="M12.5 17.5h1v40h-1z" fill="${goldLine(fac)}" opacity=".22"/>`;
  } else if (f.bg === 'gate') {
    motif = `<path d="M10 96V62h10v-8h10v8h34v-8h10v8h10v34z" fill="${mix(fac, '#120d09', 0.55)}" opacity=".35"/>`;
  } else {
    motif = `<path d="M4 52q9-9 18 0t18 0" fill="none" stroke="${mix(fac, '#ffd9a8', 0.5)}" stroke-width="2" opacity=".26"/>`
      + `<path d="M52 34q8-8 16 0t16 0" fill="none" stroke="${mix(fac, '#ffd9a8', 0.5)}" stroke-width="1.6" opacity=".2"/>`
      + `<path d="M2 74q10-8 20 0t20 0t20 0t20 0" fill="none" stroke="${mix(fac, '#ffd9a8', 0.4)}" stroke-width="2" opacity=".15"/>`;
  }
  return `<defs>`
    + `<radialGradient id="bg" cx="40%" cy="22%" r="86%">`
    + `<stop offset="0" stop-color="${glow}"/><stop offset="46%" stop-color="${mid}"/>`
    + `<stop offset="100%" stop-color="${deep}"/></radialGradient>`
    + `<linearGradient id="fg" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0" stop-color="#f6e2b4"/><stop offset="42%" stop-color="#a9793a"/>`
    + `<stop offset="72%" stop-color="#6f4c22"/><stop offset="1" stop-color="#f0d9a2"/></linearGradient>`
    + `<radialGradient id="vg" cx="50%" cy="42%" r="66%">`
    + `<stop offset="54%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".6"/></radialGradient>`
    + `<linearGradient id="sh" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0" stop-color="#fff3d0" stop-opacity=".2"/><stop offset="52%" stop-color="#fff3d0" stop-opacity="0"/></linearGradient>`
    + `</defs>`
    + `<rect width="${GW}" height="${GH}" fill="url(#bg)"/>`
    + motif;
}

function frameSVG(size) {
  const g = '#d9ab63', gh = '#f4dda9', gd = '#7d5828';
  if (size && size < 48) {
    // 작은 썸네일 — 액자를 얇게 줄여 얼굴에 자리를 준다
    return `<rect x="0.6" y="0.6" width="94.8" height="94.8" fill="none" stroke="#0b0805" stroke-width="1.6"/>`
      + `<rect x="2" y="2" width="92" height="92" fill="none" stroke="url(#fg)" stroke-width="1.6"/>`;
  }
  return `<rect x="0.8" y="0.8" width="94.4" height="94.4" fill="none" stroke="#0a0705" stroke-width="1.8"/>`
    + `<rect x="3" y="3" width="90" height="90" fill="none" stroke="url(#fg)" stroke-width="2"/>`
    + `<rect x="5.4" y="5.4" width="85.2" height="85.2" fill="none" stroke="#0c0805" stroke-opacity=".8" stroke-width="1"/>`
    + `<path d="M6.6 6.6h8.6v1.6H8.2v7h-1.6z" fill="${gh}"/>`
    + `<path d="M89.4 6.6h-8.6v1.6h7v7h1.6z" fill="${g}"/>`
    + `<path d="M6.6 89.4h8.6v-1.6H8.2v-7H6.6z" fill="${gd}"/>`
    + `<path d="M89.4 89.4h-8.6v-1.6h7v-7h1.6z" fill="${g}"/>`
    + `<path d="M48 2.6l2.2 2.2L48 7l-2.2-2.2z" fill="${gh}"/>`
    + `<path d="M48 93.4l2.2-2.2L48 89l-2.2 2.2z" fill="${gd}"/>`;
}

/* 작은 썸네일(48px 미만)은 2×2로 묶어 칸 수를 줄인다 — 같은 그림, 절반의 경로 */
function downsample(grid, k) {
  const gw = GW / k, gh = GH / k;
  const out = new Array(gw * gh).fill(null);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      let best = null, bestN = 0;
      const tally = new Map();
      for (let j = 0; j < k; j++) {
        for (let i = 0; i < k; i++) {
          const c = grid[(y * k + j) * GW + (x * k + i)];
          if (!c) continue;
          const n = (tally.get(c) || 0) + 1;
          tally.set(c, n);
          if (n > bestN) { bestN = n; best = c; }
        }
      }
      out[y * gw + x] = best;
    }
  }
  return { grid: out, gw, gh };
}

function toSVG(built, size) {
  const small = size > 0 && size < 48;
  const src = small ? downsample(built.grid, 2) : { grid: built.grid, gw: GW, gh: GH };
  const k = small ? 2 : 1;
  const byColor = new Map();
  for (let y = 0; y < src.gh; y++) {
    let x = 0;
    while (x < src.gw) {
      const c = src.grid[y * src.gw + x];
      let w = 1;
      while (x + w < src.gw && src.grid[y * src.gw + x + w] === c) w++;
      if (c) {
        let list = byColor.get(c);
        if (!list) { list = []; byColor.set(c, list); }
        list.push(`M${x * k} ${y * k}h${w * k}v${k}h-${w * k}z`);
      }
      x += w;
    }
  }
  let paths = '';
  for (const [c, list] of byColor) paths += `<path fill="${c}" d="${list.join('')}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${GW} ${GH}" width="${size}" height="${size}" shape-rendering="crispEdges">`
    + backdropSVG(built.f, built.fac, built.cloth)
    + `<g>${paths}</g>`
    + `<rect width="${GW}" height="${GH}" fill="url(#vg)"/>`
    + (small ? '' : `<rect width="${GW}" height="${GH}" fill="url(#sh)"/>`)
    + frameSVG(size)
    + `</svg>`;
}

function encode(svg) {
  if (typeof btoa === 'function') {
    try { return 'data:image/svg+xml;base64,' + btoa(svg); } catch (e) { /* 아래로 */ }
  }
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export function portraitSVG(gid, general, size = 64, factionColor = '#3b4f6b', style = null) {
  const fac = factionColor || '#3b4f6b';
  const key = `${gid}|${size}|${fac}|${style ? `${style.hat}-${style.beard}-${style.skin}` : '-'}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const built = build(gid, general, fac, style);
  const url = encode(toSVG(built, size));
  if (cache.size >= MAX_CACHE) cache.clear();
  cache.set(key, url);
  return url;
}

export function portraitURL(gid, general, size = 64, color = '#3b4f6b', style = null) {
  return portraitSVG(gid, general, size, color, style);
}

/* ---------- 유화풍 초상화 (384명 전원) ----------
   정통 삼국지 유화풍 그림을 WebP로 얹은 장수들.
   384명 장수 전원이 이 목록에 들어 WebP로 나오고, 위의 96칸 도트 SVG는 신군주(직접 고른 얼굴)에만 쓰인다.
   그림은 384×384(정사각) · 장당 15~40KB — 384장을 합쳐 9.2MB다.
   나머지 장수 그림을 더 만들면 assets/portraits/에 파일을 넣고 이 표에 한 줄씩 추가하면 된다
   (tools/portraits/ 에 생성 스크립트가 있다). */
export const PORTRAIT_ASSETS = new Map([
  ['cao_cao', '조조'], ['xiahou_dun', '하후돈'], ['xiahou_yuan', '하후연'], ['cao_ren', '조인'],
  ['cao_hong', '조홍'], ['zhang_liao', '장료'], ['xu_huang', '서황'], ['yue_jin', '악진'],
  ['yu_jin', '우금'], ['dian_wei', '전위'], ['xu_chu', '허저'], ['xun_yu', '순욱'],
  ['xun_you', '순유'], ['guo_jia', '곽가'], ['cheng_yu', '정욱'], ['sima_yi', '사마의'],
  ['jia_xu', '가후'], ['liu_ye', '유엽'], ['man_chong', '만총'], ['lv_qian', '여건'],
  ['cao_ang', '조앙'], ['wen_pin', '문빙'], ['li_dian', '이전'], ['zhang_he', '장합'],
  ['gao_lan', '고람'], ['zhu_ling', '주령'], ['mao_jie', '모개'], ['cao_chun', '조순'],
  ['cao_xiu', '조휴'], ['liu_bei', '유비'], ['guan_yu', '관우'], ['zhang_fei', '장비'],
  ['zhao_yun', '조운'], ['zhuge_liang', '제갈량'], ['xu_shu', '서서'], ['pang_tong', '방통'],
  ['huang_zhong', '황충'], ['wei_yan', '위연'], ['fa_zheng', '법정'], ['li_yan', '이엄'],
  ['ma_liang', '마량'], ['sun_qian', '손건'], ['mi_zhu', '미축'], ['jian_yong', '간옹'],
  ['liu_feng', '유봉'], ['yan_yan', '엄안'], ['wu_yi', '오의'], ['liao_hua', '요화'],
  ['ma_dai', '마대'], ['chen_deng', '진등'], ['chen_gui', '진규'], ['sun_jian', '손견'],
  ['sun_ce', '손책'], ['sun_quan', '손권'], ['zhou_yu', '주유'], ['lu_su', '노숙'],
  ['lu_meng', '여몽'], ['lu_xun', '육손'], ['huang_gai', '황개'], ['han_dang', '한당'],
  ['cheng_pu', '정보'], ['taishi_ci', '태사자'], ['gan_ning', '감녕'], ['zhou_tai', '주태'],
  ['jiang_qin', '장흠'], ['lv_fan', '여범'], ['zhuge_jin', '제갈근'], ['zhang_zhao', '장소'],
  ['gu_yong', '고옹'], ['ling_tong', '능통'], ['xu_sheng', '서성'], ['ding_feng', '정봉'],
  ['pan_zhang', '반장'], ['zhu_zhi', '주치'], ['sun_huan', '손환'], ['lu_bu', '여포'],
  ['chen_gong', '진궁'], ['gao_shun', '고순'], ['zang_ba', '장패'], ['wei_xu', '위속'],
  ['hou_cheng', '후성'], ['song_xian', '송헌'], ['cao_xing', '조성'], ['hao_meng', '학맹'],
  ['yuan_shao', '원소'], ['yuan_tan', '원담'], ['yuan_shang', '원상'], ['yan_liang', '안량'],
  ['wen_chu', '문추'], ['ju_shou', '저수'], ['tian_feng', '전풍'], ['feng_ji', '봉기'],
  ['guo_tu', '곽도'], ['shen_pei', '심배'], ['xu_you', '허유'], ['chunyu_qiong', '순우경'],
  ['lv_kuang', '여광'], ['lv_xiang', '여상'], ['yuan_xi', '원희'], ['gao_gan', '고간'],
  ['liu_biao', '유표'], ['cai_mao', '채모'], ['kuai_yue', '괴월'], ['huang_zu', '황조'],
  ['zhang_yun', '장윤'], ['liu_cong', '유종'], ['han_song', '한숭'], ['cai_xun', '채훈'],
  ['yi_ji', '이규'], ['liu_zhang', '유장'], ['zhang_ren', '장임'], ['zhang_song', '장송'],
  ['huang_quan', '황권'], ['lei_tong', '뇌동'], ['ling_bao', '냉포'], ['deng_xian', '등현'],
  ['liu_gui', '유괴'], ['yang_huai', '양회'], ['gao_pei', '고패'], ['ma_teng', '마등'],
  ['ma_chao', '마초'], ['pang_de', '방덕'], ['ma_xiu', '마휴'], ['ma_tie', '마철'],
  ['han_sui', '한수'], ['cheng_yi', '성의'], ['hou_xuan', '후선'], ['liang_xing', '양흥'],
  ['yan_xing', '염행'], ['gongsun_zan', '공손찬'], ['gongsun_yue', '공손월'], ['gongsun_fan', '공손범'],
  ['shan_jing', '선경우'], ['tian_kai', '전해'], ['yan_gang', '엄강'], ['guan_jing', '관정'],
  ['zou_dan', '추단'], ['gongsun_du', '공손도'], ['yuan_shu', '원술'], ['ji_ling', '기령'],
  ['zhang_xun', '장훈'], ['qiao_rui', '교예'], ['lei_bao', '뇌박'], ['chen_lan', '진란'],
  ['yang_hong', '양홍'], ['yan_xiang', '염상'], ['zhang_lu', '장로'], ['zhang_wei', '장위'],
  ['yang_ren', '양임'], ['yan_pu', '염포'], ['yang_song', '양송'], ['yang_bo', '양백'],
  ['tao_qian', '도겸'], ['cao_bao', '조표'], ['liu_yao', '유요'], ['zhang_ying', '장영'],
  ['fan_neng', '번능'], ['yu_mi', '우미'], ['kong_rong', '공융'], ['wu_anguo', '무안국'],
  ['li_jue', '이각'], ['guo_si', '곽사'], ['zhang_ji', '장제'], ['fan_chou', '번조'],
  ['yang_feng', '양봉'], ['shi_xie', '사섭'], ['shi_yi', '사의'], ['zhang_jue', '장각'],
  ['zhang_bao', '장보'], ['zhang_liang', '장량'], ['bo_cai', '파재'], ['zhang_mancheng', '장만성'],
  ['guan_hai', '관해'], ['huangfu_song', '황보숭'], ['lu_zhi', '노식'], ['zhu_jun', '주준'],
  ['he_jin', '하진'], ['ding_yuan', '정원'], ['dong_zhuo', '동탁'], ['wang_yun', '왕윤'],
  ['hua_xiong', '화웅'], ['li_ru', '이유'], ['niu_fu', '우보'], ['xu_rong', '서영'],
  ['zhang_yang', '장양'], ['cao_pi', '조비'], ['cao_rui', '조예'], ['cao_zhen', '조진'],
  ['deng_ai', '등애'], ['zhong_hui', '종회'], ['yang_hu', '양호'], ['du_yu', '두예'],
  ['guo_huai', '곽회'], ['xiahou_ba', '하후패'], ['sima_shi', '사마사'], ['sima_zhao', '사마소'],
  ['jiang_wei', '강유'], ['zhang_wan', '장완'], ['fei_yi', '비의'], ['guo_jun', '곽준'],
  ['ma_zhong', '마충'], ['guan_xing', '관흥'], ['guan_ping', '관평'], ['zhang_bao_zi', '장포'],
  ['wang_ping', '왕평'], ['ma_su', '마속'], ['lu_kang', '육항'], ['zhu_ran', '주연'],
  ['zhuge_ke', '제갈각'], ['meng_huo', '맹획'], ['zhurong', '축융'], ['wutugu', '올돌골'],
  ['liu_yan', '유언'], ['xiahou_shang', '하후상'], ['xiahou_mao', '하후무'], ['xiahou_xuan', '하후현'],
  ['cao_tai', '조태'], ['cao_shuang', '조상'], ['cao_xi', '조희'], ['cao_xun', '조훈'],
  ['cao_yan', '조언'], ['cao_zhang', '조창'], ['cao_zhi', '조식'], ['wang_shuang', '왕쌍'],
  ['chen_tai', '진태'], ['chen_qun', '진군'], ['sima_fu', '사마부'], ['wang_ling', '왕릉'],
  ['guanqiu_jian', '관구검'], ['wen_qin', '문흠'], ['wen_yang', '문앙'], ['zhuge_dan', '제갈탄'],
  ['zhuge_xu', '제갈서'], ['zhong_yao', '종요'], ['hua_xin', '화흠'], ['wang_lang', '왕랑'],
  ['dong_zhao', '동소'], ['sun_li', '손례'], ['lu_yu', '노육'], ['meng_da', '맹달'],
  ['xin_pi', '신비'], ['yang_xiu', '양수'], ['li_tong', '이통'], ['jia_kui', '가규'],
  ['wang_ji', '왕기'], ['shi_bao', '석포'], ['hu_zhi', '호질'], ['hu_zun', '호준'],
  ['wang_chang', '왕창'], ['tian_yu', '전예'], ['jia_chong', '가충'], ['wei_guan', '위관'],
  ['deng_zhong', '등충'], ['shi_zhuan', '사찬'], ['qian_hong', '전속'], ['hu_lie', '호열'],
  ['cheng_ji', '성제'], ['qin_lang', '진랑'], ['he_zhao', '학소'], ['liu_shan', '유선'],
  ['zhou_cang', '주창'], ['zhang_yi', '장억'], ['chen_dao', '진도'], ['dong_yun', '동윤'],
  ['qiao_zhou', '초주'], ['liao_li', '요립'], ['liu_yan_shu', '유염'], ['yang_yi', '양의'],
  ['zhuge_zhan', '제갈첨'], ['zhuge_shang', '제갈상'], ['huang_chong', '황숭'], ['zhang_zun', '장준'],
  ['fu_qian', '부첨'], ['luo_xian', '나헌'], ['liu_ba', '유파'], ['xu_jing', '허정'],
  ['mi_fang', '미방'], ['shi_ren', '사인'], ['zong_yu', '종예'], ['xiang_lang', '상랑'],
  ['feng_xi', '풍습'], ['wu_ban', '오반'], ['chen_shi', '진식'], ['meng_guang', '맹광'],
  ['liu_min', '유민'], ['zhang_nan', '장남'], ['quan_cong', '전종'], ['zhu_huan', '주환'],
  ['bu_zhi', '보즐'], ['zhang_hong', '장굉'], ['sun_shao', '손소'], ['ling_cao', '능조'],
  ['lv_dai', '여대'], ['zhu_ju', '주거'], ['wu_can', '오찬'], ['luo_tong', '낙통'],
  ['shi_yi_wu', '시의'], ['sun_jing', '손정'], ['sun_ben', '손분'], ['sun_yi', '손익'],
  ['wu_jing', '오경'], ['kan_ze', '감택'], ['xue_zong', '설종'], ['yan_jun', '엄준'],
  ['zhang_wen', '장온'], ['liu_zan', '유찬'], ['tang_zi', '당자'], ['lu_kai', '육개'],
  ['shi_hui', '사휘'], ['sun_jiao', '손교'], ['wu_yan', '오언'], ['tao_jun', '도준'],
  ['pei_yuanshao', '배원소'], ['qiu_liju', '구력거'], ['ta_dun', '답돈'], ['nan_lou', '난루'],
  ['lou_ban', '누반'], ['liu_qi', '유기'], ['wu_lan', '오란'], ['cheng_gongying', '성공영'],
  ['dailai_dongzhu', '대래동주'], ['tasa_daiwang', '타사대왕'], ['mulok_daiwang', '목록대왕'], ['meng_you', '맹우'],
  ['mang_yazhang', '망아장'], ['dong_tuona', '동도나'], ['ahuinan', '아회남'], ['geumhwan_samgyeol', '금환삼결'],
  ['sima_hui', '사마휘'], ['hua_tuo', '화타'], ['zuo_ci', '좌자'], ['yu_ji', '우길'],
  ['mi_heng', '예형'], ['huang_chengyan', '황승언'], ['pang_degong', '방덕공'], ['cui_zhouping', '최주평'],
  ['shi_guangyuan', '석광원'], ['meng_gongwei', '맹공위'], ['guan_ning', '관녕'], ['bing_yuan', '병원'],
  ['chen_lin', '진림'], ['wang_can', '왕찬'], ['liu_zhen', '유정'], ['han_fu', '한복'],
  ['liu_dai', '유대'], ['bao_xin', '포신'], ['zhang_miao', '장막'], ['xu_shao', '허소'],
  ['qiao_mao', '교모'], ['han_hyeon', '한현'], ['liu_du', '유도'], ['zhao_fan', '조범'],
  ['jin_xuan', '금선'], ['gong_zhi', '공지'], ['xing_daorong', '형도영'], ['liu_xian', '유현'],
  ['chen_ying', '진응'], ['bao_long', '포륭'], ['song_jian', '송건'], ['zhang_yan', '장연'],
  ['yu_du', '우독'], ['sui_gu', '수고'], ['he_yi', '하의'], ['huang_shao', '황소'],
  ['liu_yu', '유우'], ['gongsun_kang', '공손강'], ['gongsun_gong', '공손공'], ['han_xian', '한섬'],
  ['li_su', '이숙'], ['hu_zhen', '호진'], ['ke_bineng', '가비능'], ['kuai_liang', '괴량'],
  ['wang_jing', '왕경'], ['li_feng', '이풍'], ['chen_qian', '진건'], ['deng_yang', '등양'],
  ['sun_jun', '손준'], ['sun_lin', '손림'], ['lv_ju', '여거'], ['deng_yin', '등윤'],
  ['sun_hao', '손호'], ['li_hui', '이회'], ['huo_yi', '곽익'], ['lv_kai', '여개'],
]);
const PORTRAIT_DIR = 'assets/portraits/';

/* 그림이 있는 장수는 WebP 경로, 없으면 도트 SVG data URL.
   신군주(cl_lord)처럼 style을 고른 그림은 유화가 없으므로 언제나 SVG로 간다. */
export function portraitSrc(gid, general, size = 64, color = '#3b4f6b', style = null) {
  const key = String(gid || '');
  if (!style && PORTRAIT_ASSETS.has(key)) return `${PORTRAIT_DIR}${key}.webp`;
  return portraitSVG(gid, general, size, color, style);
}
export function hasPortraitAsset(gid) { return PORTRAIT_ASSETS.has(String(gid || '')); }

/* 테스트·검증용 — 초상화 한 장의 특징과 SVG 원문 */
export function portraitStyleOf(gid, general, style) { return portraitFeatures(gid, general, style); }
export function portraitSVGText(gid, general, size = 64, color = '#3b4f6b', style = null) {
  const url = portraitSVG(gid, general, size, color, style);
  const head = 'data:image/svg+xml;base64,';
  if (url.startsWith(head)) {
    const b = url.slice(head.length);
    return typeof atob === 'function' ? atob(b) : '';
  }
  return decodeURIComponent(url.split(',').slice(1).join(','));
}
export function portraitCacheSize() { return cache.size; }
