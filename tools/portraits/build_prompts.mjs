/* 삼국 한 턴 — 나머지 장수 유화풍 초상화 프롬프트 조합기
   - 1순위: portrait.js SIGN 표에 남은 34명 (손으로 정한 이목구비·쓰개·갑주)
   - 2순위: 시나리오 군주 + 능력치 총합 상위
   - 3순위: 나머지 전 장수
   결과: plan.json [{ gid, ko, group, prompt }] */
import { writeFileSync, readFileSync } from 'node:fs';
import { GENERALS, SCENARIOS } from '/workspace/samgukji5-web/js/data.js';

const DONE = new Set(['liu_bei', 'guan_yu', 'zhang_fei', 'zhao_yun', 'zhuge_liang', 'ma_chao', 'huang_zhong',
  'jiang_wei', 'cao_cao', 'xiahou_dun', 'zhang_liao', 'sima_yi', 'guo_jia', 'dian_wei',
  'sun_quan', 'sun_ce', 'zhou_yu', 'lu_xun', 'lu_bu', 'dong_zhuo']);

/* SIGN 표 추출 — portrait.js의 손으로 정한 값 */
const src = readFileSync('/workspace/samgukji5-web/js/portrait.js', 'utf8');
const SIGN = eval('({' + src.match(/const SIGN = \{([\s\S]*?)\n\};/)[1] + '})');

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const pick = (seed, arr) => arr[Math.abs(Math.trunc(seed)) % arr.length];

/* ---------- 특수 인물 — 손으로 적은 설정 (신분만, 생김새는 아래 표가 맡는다) ---------- */
const SPECIAL = {
  zhang_jue: { role: 'taoist', age: 'in his fifties', subject: 'a Yellow Turban rebel sorcerer and sect leader', head: 'a yellow cloth turban wound tight around his brow', body: 'a faded yellow Taoist robe over light armor', bg: 'yellow banners and burning villages behind him' },
  zhang_bao: { role: 'taoist', age: 'in his forties', subject: 'a Yellow Turban rebel commander', head: 'a yellow cloth turban', body: 'a yellow Taoist robe over lamellar armor', bg: 'yellow banners behind him' },
  zhang_liang: { role: 'taoist', age: 'in his forties', subject: 'a gaunt Yellow Turban rebel commander', head: 'a yellow cloth turban', body: 'a yellow Taoist robe over lamellar armor', bg: 'yellow banners behind him' },
  bo_cai: { role: 'warrior', age: 'in his thirties', subject: 'a hardened Yellow Turban rebel fighter, unshaven peasant face', head: 'a yellow cloth turban', body: 'worn leather armor over a rough tunic', bg: 'yellow banners behind him' },
  guan_hai: { role: 'warrior', age: 'in his thirties', subject: 'a broad-faced Yellow Turban rebel fighter', head: 'a yellow cloth turban', body: 'worn leather armor over a rough tunic', bg: 'yellow banners behind him' },
  zhang_mancheng: { role: 'warrior', age: 'in his thirties', subject: 'a lean Yellow Turban rebel fighter', head: 'a yellow cloth turban', body: 'worn leather armor', bg: 'yellow banners behind him' },
  huang_shao: { role: 'warrior', age: 'in his thirties', subject: 'a scarred Yellow Turban rebel raider', head: 'a yellow cloth turban', body: 'worn leather armor', bg: 'yellow banners behind him' },

  hua_tuo: { role: 'elder-scholar', age: 'in his seventies', hair: 'white hair', subject: 'a legendary Chinese physician', head: 'a soft black cloth cap', body: 'plain grey physician robes with a wide sash', bg: 'a dim apothecary shelf behind him' },
  zuo_ci: { role: 'taoist', age: 'in his seventies', hair: 'white hair', subject: 'a Taoist immortal sorcerer', head: 'a black Taoist headwrap', body: 'dark Taoist robes, a wooden staff at his shoulder', bg: 'swirling mountain mist behind him' },
  yu_ji: { role: 'taoist', age: 'in his sixties', subject: 'a Taoist healer and diviner', head: 'a black Taoist headwrap', body: 'dark Taoist robes', bg: 'a dim shrine behind him' },
  sima_hui: { role: 'elder-scholar', age: 'in his sixties', hair: 'white hair', subject: 'a reclusive old scholar', head: 'a straw hermit hat pushed back over a black cloth cap', body: 'a plain hemp robe', bg: 'mountain mist and pines behind him' },
  guan_ning: { role: 'elder-scholar', age: 'in his fifties', subject: 'a hermit scholar of Liaodong, serene expression', head: 'a grey cloth cap', body: 'a simple grey scholar robe', bg: 'a lonely mountain hut behind him' },
  mi_heng: { role: 'young-scholar', age: 'in his twenties', subject: 'a brilliant arrogant young scholar', head: 'a loose black scholar cap', body: 'a pale blue scholar robe', bg: 'a shadowed study behind him' },
  huang_chengyan: { role: 'civil', age: 'in his thirties', subject: 'a sharp-tongued court official', head: 'a black official cap', body: 'a dark blue court robe', bg: 'a painted screen behind him' },
  pang_degong: { role: 'elder-scholar', age: 'in his fifties', subject: 'a respected local elder', head: 'a black cloth cap', body: 'a brown scholar robe', bg: 'a quiet courtyard behind him' },
  cui_zhouping: { role: 'civil', age: 'in his forties', subject: 'a stern official of the Han court', head: 'a black official cap', body: 'a dark court robe', bg: 'a painted screen behind him' },
  shi_guangyuan: { role: 'young-scholar', age: 'in his twenties', subject: 'a young talented scholar', head: 'a black scholar cap', body: 'a grey scholar robe', bg: 'a shadowed study behind him' },
  meng_gongwei: { role: 'civil', age: 'in his thirties', subject: 'a scholarly official', head: 'a black official cap', body: 'a dark court robe', bg: 'a painted screen behind him' },
  wang_can: { role: 'young-scholar', age: 'in his thirties', subject: 'a famous poet, gentle refined face', head: 'a black scholar cap', body: 'a grey-blue scholar robe', bg: 'a shadowed study behind him' },
  chen_lin: { role: 'young-scholar', age: 'in his thirties', subject: 'a literary scholar with a writing brush at his sash', head: 'a black scholar cap', body: 'a grey scholar robe', bg: 'a shadowed study behind him' },
  liu_zhen: { role: 'young-scholar', age: 'in his thirties', subject: 'a poet and scholar', head: 'a black scholar cap', body: 'a grey scholar robe', bg: 'a shadowed study behind him' },
  bing_yuan: { role: 'young-scholar', age: 'in his thirties', subject: 'a fierce-tempered scholar', head: 'a black scholar cap', body: 'a grey scholar robe', bg: 'a shadowed study behind him' },

  ke_bineng: { role: 'nomad', age: 'in his forties', subject: 'a Xiongnu chieftain, wind-burned face', head: 'a fur-trimmed iron helmet', body: 'fur-collared leather armor', bg: 'steppe banners behind him' },
  qiu_liju: { role: 'nomad', age: 'in his fifties', subject: 'a proud Xiongnu shanyu', head: 'a fur-trimmed helmet with a tall crest', body: 'ornate lacquered lamellar armor over fur', bg: 'the open steppe behind him' },
  ta_dun: { role: 'nomad', age: 'in his thirties', subject: 'a sharp-eyed Xiongnu horseman', head: 'a fur-lined iron helmet, shaved temples with braided tails', body: 'leather lamellar armor, a bow at his back', bg: 'steppe banners behind him' },
  nan_lou: { role: 'nomad', age: 'in his forties', subject: 'a weathered Wuhuan chieftain', head: 'a fur-trimmed helmet with earflaps', body: 'leather armor with a fur mantle', bg: 'grassland hills behind him' },
  lou_ban: { role: 'nomad', age: 'in his thirties', subject: 'a Wuhuan warrior chief', head: 'a fur-trimmed helmet', body: 'hide armor', bg: 'grassland hills behind him' },
  wu_yan: { role: 'nomad', age: 'in his forties', subject: 'a broad-faced Wuhuan chieftain', head: 'a fur-trimmed helmet', body: 'hide armor over a wool caftan', bg: 'grassland hills behind him' },

  meng_huo: { role: 'tribal', age: 'in his forties', subject: 'a Nanman tribal king', head: 'a leopard-skin headwrap with bronze ornaments', body: 'bronze-studded hide armor, bare muscular arms', bg: 'jungle banners behind him' },
  zhurong: { role: 'tribal', gender: 'female', age: 'in her thirties', subject: 'a Nanman warrior queen, striking proud face, tribal paint on her cheek', head: 'a feathered tribal crown over long dark hair', body: 'ornate hide and bronze armor, a spear at her shoulder', bg: 'jungle banners behind her' },
  wutugu: { role: 'tribal', age: 'in his thirties', subject: 'a giant Nanman rattan-armor warrior, tattooed face', head: 'a bone-and-feather headdress', body: 'rattan scale armor with bronze studs', bg: 'jungle mist behind him' },
  mulok_daiwang: { role: 'tribal', age: 'in his fifties', subject: 'a deep-weathered Nanman tribal king', head: 'a feathered tribal headdress', body: 'hide robes with bronze plates', bg: 'jungle mist behind him' },
  tasa_daiwang: { role: 'tribal', age: 'in his forties', subject: 'a tattooed Nanman chief', head: 'a bone headdress', body: 'hide armor', bg: 'jungle mist behind him' },
  dailai_dongzhu: { role: 'tribal', age: 'in his forties', subject: 'a scarred stern Nanman cave lord', head: 'a tall feathered headdress', body: 'bronze-scaled hide armor', bg: 'jungle mist behind him' },
  mang_yazhang: { role: 'tribal', age: 'in his thirties', subject: 'a hulking Nanman warrior', head: 'bone-pierced ears, a feather band', body: 'hide armor, a fang-bladed club at his shoulder', bg: 'jungle mist behind him' },
  dong_tuona: { role: 'tribal', age: 'in his forties', subject: 'a painted Nanman archer chief', head: 'a feathered band over loose hair', body: 'hide armor, a bow at his back', bg: 'jungle mist behind him' },
  ahuinan: { role: 'tribal', age: 'in his thirties', subject: 'a Nanman poison-arrow warrior', head: 'a feather band', body: 'hide armor, venomous arrows at his belt', bg: 'jungle mist behind him' },
  geumhwan_samgyeol: { role: 'tribal', age: 'in his thirties', subject: 'a Nanman champion with gold rings braided into his hair', head: 'a bronze-banded warrior headdress', body: 'hide armor with rattan plates, twin hooked swords', bg: 'jungle mist behind him' },

  shi_xie: { role: 'civil', age: 'in his fifties', subject: 'a refined Jiaozhi lord', head: 'a soft black cap with a jade pin', body: 'a deep red southern silk robe', bg: 'southern palms behind him' },
  shi_yi: { role: 'officer', age: 'in his thirties', subject: 'a Jiaozhi officer', head: 'a leather cap', body: 'lacquered armor over a red robe', bg: 'southern palms behind him' },
  shi_hui: { role: 'officer', age: 'in his thirties', subject: 'a Jiaozhi officer', head: 'a leather cap', body: 'lacquered armor', bg: 'southern palms behind him' },

  he_jin: { role: 'civil', age: 'in his fifties', subject: 'a bloated arrogant Han regent, heavy jowls', head: 'a tall black court crown', body: 'a sumptuous dark red court robe with gold embroidery', bg: 'the imperial palace hall behind him' },
  wang_yun: { role: 'civil', age: 'in his fifties', subject: 'a worried loyal Han minister', head: 'a black official cap', body: 'a dark court robe', bg: 'a lamp-lit hall behind him' },
  ding_yuan: { role: 'warrior', age: 'in his fifties', subject: 'a veteran frontier general', head: 'an iron helmet with gold trim', body: 'ornate lamellar armor, a halberd at his shoulder', bg: 'frontier walls behind him' },
  li_ru: { role: 'civil', age: 'in his forties', subject: 'a sycophantic court official', head: 'a black official cap', body: 'a dark court robe', bg: 'the imperial palace hall behind him' },
  huangfu_song: { role: 'warrior', age: 'in his fifties', subject: 'a veteran Han general', head: 'an iron helmet with a red tassel', body: 'heavy lamellar armor', bg: 'a burning battlefield behind him' },
  lu_zhi: { role: 'elder-scholar', age: 'in his sixties', hair: 'white hair', subject: 'a revered Han general and scholar', head: 'a black scholar cap', body: 'a deep blue robe over light armor', bg: 'a scholarly hall behind him' },
  zhu_jun: { role: 'warrior', age: 'in his fifties', subject: 'a stern weathered Han general', head: 'an iron helmet', body: 'lamellar armor over a red robe', bg: 'a city wall behind him' },

  yuan_shao: { role: 'lord', age: 'in his forties', subject: 'a proud northern warlord, handsome haughty face', head: 'a tall black-and-gold court crown', body: 'rich crimson and gold noble armor over robes', bg: 'banners of a great northern army behind him' },
  yuan_shu: { role: 'lord', age: 'in his forties', subject: 'a vainglorious self-declared emperor, plump face, arrogant eyes', head: 'an imperial-style gold crown', body: 'lavish purple and gold imperial robes', bg: 'imperial banners behind him' },
  liu_biao: { role: 'lord', age: 'in his fifties', subject: 'a scholarly southern governor, calm dignified face', head: 'a black court crown', body: 'a dark green and gold noble robe', bg: 'a peaceful southern hall behind him' },
  liu_zhang: { role: 'lord', age: 'in his forties', subject: 'a soft wealthy provincial lord, plump mild face', head: 'a black official crown', body: 'a yellow-green silken noble robe', bg: 'a rich western hall behind him' },
  liu_yan: { role: 'lord', age: 'in his sixties', subject: 'an ambitious old governor', head: 'a black court crown', body: 'an imperial yellow robe', bg: 'western mountain walls behind him' },
  ma_teng: { role: 'lord', age: 'in his fifties', subject: 'a Qiang-blooded western general', head: 'a fur-edged iron helmet over a white headcloth', body: 'western frontier lamellar armor with a fur mantle', bg: 'western mountains behind him' },
  han_sui: { role: 'civil', age: 'in his fifties', subject: 'a cautious western official', head: 'a black official cap', body: 'a dark court robe', bg: 'western mountain walls behind him' },
  gongsun_zan: { role: 'lord', age: 'in his forties', subject: 'a northern frontier warlord, fierce proud face', head: 'a white-plumed iron helmet', body: 'white and silver lamellar armor', bg: 'white horse banners behind him' },
  tao_qian: { role: 'civil', age: 'in his fifties', subject: 'a mild elderly governor', head: 'a black official cap', body: 'a dark green robe', bg: 'a peaceful city hall behind him' },
  kong_rong: { role: 'civil', age: 'in his fifties', subject: 'a famous Confucian scholar-official, refined courteous face', head: 'a black scholar cap', body: 'a deep blue scholar robe', bg: 'a library of scrolls behind him' },
  zhang_lu: { role: 'taoist', age: 'in his forties', subject: 'a religious sect leader, serene confident face', head: 'a black Taoist headwrap with a jade clasp', body: 'white and grey Taoist robes over light armor', bg: 'incense smoke behind him' },
  liu_yao: { role: 'lord', age: 'in his forties', subject: 'a vain imperial clansman, weak chin, ornate dress', head: 'a black court crown', body: 'an imperial purple noble robe', bg: 'imperial banners behind him' },
  li_jue: { role: 'warrior', age: 'in his forties', subject: 'a brutal western general', head: 'an iron helmet with a red plume', body: 'heavy dark lamellar armor', bg: 'a burning capital behind him' },
  guo_si: { role: 'warrior', age: 'in his forties', subject: 'a harsh cruel western general', head: 'an iron helmet', body: 'dark lamellar armor', bg: 'a burning capital behind him' },
  zhang_ji: { role: 'officer', age: 'in his thirties', subject: 'a western officer', head: 'an iron helmet', body: 'lamellar armor', bg: 'western hills behind him' },
  fan_chou: { role: 'officer', age: 'in his thirties', subject: 'a narrow-eyed western officer', head: 'an iron helmet', body: 'lamellar armor', bg: 'western hills behind him' },
  yang_feng: { role: 'officer', age: 'in his thirties', subject: 'a rough western officer', head: 'an iron helmet', body: 'dark armor', bg: 'western hills behind him' },
  liu_yu: { role: 'civil', age: 'in his forties', subject: 'an imperial clansman governor, refined face', head: 'a black court crown', body: 'an imperial clan robe', bg: 'a northern hall behind him' },
  liu_zan: { role: 'lord', age: 'in his forties', subject: 'a haughty northern governor', head: 'a black court crown', body: 'a dark red noble robe', bg: 'northern walls behind him' },
  gongsun_du: { role: 'lord', age: 'in his fifties', subject: 'a smug shrewd Liaodong warlord', head: 'a fur-edged iron helmet', body: 'rich lamellar armor over silk robes', bg: 'a cold northern fortress behind him' },
};

/* ---------- 기본값 표 ---------- */
const SKIN = ['fair skin', 'warm tan skin', 'weathered bronze skin', 'sun-darkened skin', 'ruddy weathered skin'];
const EYES = ['sharp piercing eyes', 'calm thoughtful eyes', 'narrow shrewd eyes', 'fierce glaring eyes', 'steady resolute eyes', 'deep-set watchful eyes'];
const BROWS = ['thick straight brows', 'slanted sword-like brows', 'long arched brows', 'heavy furrowed brows'];
const BG = ['a tattered war banner behind him', 'a misty mountain pass behind him', 'an army camp at dusk behind him',
  'dark clouds and distant spears behind him', 'a screen of dark pines behind him', 'a rain-streaked city gate behind him'];

const SIGN_HAT = {
  helm: 'a crested iron war helmet with a red plume', cap: 'a black official cap with a gold pin',
  band: 'a cloth headband tied over loose hair', topknot: 'hair tied in a topknot', jeonrip: 'an ancient bronze war crown',
  crown: 'an ornate gold crown', scholar: 'a tall black gauze scholar hat',
};
const SIGN_BEARD = { none: 'clean-shaven', mustache: 'a thin mustache', jaw: 'a black jaw-length beard', long: 'a long flowing beard' };
const SIGN_EYE = { sharp: 'sharp piercing eyes', calm: 'calm thoughtful eyes', fierce: 'fierce glaring eyes', big: 'wide glaring eyes', narrow: 'narrow shrewd eyes' };
const SIGN_BROW = { thick: 'thick straight brows', arch: 'long arched brows', slant: 'slanted sword-like brows', long: 'long flowing brows' };
const SIGN_ARMOR = {
  plate: 'ornate dark steel lamellar armor with gold trim', scale: 'bronze-studded scale armor',
  leather: 'lacquered leather armor', robe: 'layered silk robes with a brocade sash',
};
const SIGN_SKIN = { pale: 'fair skin', light: 'warm tan skin', tan: 'warm tan skin', bronze: 'weathered bronze skin', bronze2: 'sun-darkened skin', dark: 'sun-darkened skin', ruddy: 'ruddy weathered skin' };
const SIGN_ACC = { plume: 'a red plume on the helmet', scar: 'a pale scar across one cheek', tattoo: 'blue-black tribal tattoos on the face', fan: 'a white feather fan held at the chest' };

const WAR_HEAD = ['a crested iron war helmet with a red plume', 'a heavy iron helmet with cheek guards', 'an iron helmet with a bronze browband'];
const WAR_BODY = ['ornate dark steel lamellar armor with gold trim', 'plated iron armor over a dark red robe',
  'bronze-studded scale armor with a fur collar', 'lacquered black-and-gold lamellar armor'];
const NAVY_HEAD = ['a cloth-wrapped head with an iron browband', 'a light iron helmet with a blue plume', 'a leather cap with a sea-green sash'];
const NAVY_BODY = ['lacquered leather lamellar armor with a blue sash', 'light scale armor over a white under-robe'];
const SCH_HEAD = ['a tall black gauze scholar hat', 'a soft black official cap with a jade pin', 'a black silk headwrap'];
const SCH_BODY = ['flowing dark silk robes with wide sleeves', 'a deep blue scholar robe with a white collar', 'grey robes with a brocade sash'];
const CIV_HEAD = ['a black official cap', 'a black court cap with side wings'];
const CIV_BODY = ['a dark blue court robe with gold embroidery', 'a deep green official robe', 'a dark red ceremonial robe'];

function compose(g) {
  const sp = SPECIAL[g.id] || {};
  const sg = SIGN[g.id] || {};
  const seed = hash(g.id);
  const isFemale = sp.gender === 'female';
  const role = sp.role || (
    g.arms === '수군' ? (g.war >= 80 ? 'naval' : g.int >= 85 ? 'strategist' : 'naval')
      : g.war >= 85 ? 'warrior'
        : g.int >= 88 ? 'strategist'
          : g.pol >= 86 ? 'civil'
            : g.war >= 68 ? 'officer' : 'civil');

  let age = sp.age;
  if (!age) {
    const base = seed % 100;
    const early = g.appearYear <= 190;
    const late = g.appearYear >= 210;
    if (late) age = base < 40 ? 'in his twenties' : base < 78 ? 'in his thirties' : 'in his forties';
    else if (role === 'strategist' || role === 'civil') age = base < 30 ? 'in his thirties' : base < 70 ? 'in his forties' : 'in his fifties';
    else if (early) age = base < 25 ? 'in his thirties' : base < 60 ? 'in his forties' : base < 88 ? 'in his fifties' : 'in his sixties';
    else age = base < 40 ? 'in his thirties' : base < 78 ? 'in his forties' : 'in his fifties';
  }
  if (isFemale) age = age.replace(/\bhis\b/g, 'her');

  /* 수염 */
  let beard = sp.beard || '';
  if (!beard) {
    if (isFemale) beard = '';
    else if (sg.beard) {
      beard = SIGN_BEARD[sg.beard];
      if (sg.beard === 'jaw' || sg.beard === 'long') {
        if (sg.hair === 'salt') beard = beard.replace('black', 'grey-streaked');
        if (sg.hair === 'white') beard = beard.replace('black', 'white');
      }
    } else if (/twenties/.test(age)) beard = pick(seed, ['a short trim mustache', 'clean-shaven', 'a thin youthful mustache']);
    else if (role === 'warrior' || role === 'naval' || role === 'nomad' || role === 'officer') beard = pick(seed, ['a black jaw-length beard', 'a thick dark beard', 'a long flowing beard', 'a short cropped beard']);
    else beard = pick(seed, ['a long thin beard', 'a wispy mustache and goatee', 'a neat grey-streaked beard', 'a long silken beard']);
    if (!sg.beard && /fifties|sixties|seventies/.test(age)) beard = beard.replace('black', 'grey-streaked').replace('dark', 'grey-streaked');
  }

  if (/twenties/.test(age) && !sp.age) { beard = beard.replace('grey-streaked', 'black').replace('white', 'black'); }
  const hair = sp.hair || (/sixties|seventies/.test(age) ? (/twenties/.test(age) ? 'black hair' : pick(seed, ['grey hair', 'white-streaked hair']))
    : sg.hair === 'white' ? 'white hair' : sg.hair === 'salt' ? 'grey-streaked hair' : sg.hair === 'brown' ? 'dark brown hair' : 'black hair');

  /* 복장 */
  let head = sp.head || (sg.hat && SIGN_HAT[sg.hat]);
  if (!head) {
    if (role === 'warrior') head = pick(seed, WAR_HEAD);
    else if (role === 'naval') head = pick(seed, NAVY_HEAD);
    else if (role === 'strategist' || role === 'elder-scholar' || role === 'young-scholar' || role === 'taoist') head = pick(seed, SCH_HEAD);
    else if (role === 'officer') head = pick(seed, ['a leather cap with an iron rim', 'a light iron helmet', 'a black cloth headwrap over a leather cap']);
    else head = pick(seed, CIV_HEAD);
  }
  let body = sp.body || (sg.armor && SIGN_ARMOR[sg.armor]);
  if (!body) {
    if (role === 'warrior') body = pick(seed, WAR_BODY);
    else if (role === 'naval') body = pick(seed, NAVY_BODY);
    else if (role === 'strategist' || role === 'elder-scholar' || role === 'young-scholar' || role === 'taoist') body = pick(seed, SCH_BODY);
    else if (role === 'officer') body = pick(seed, ['scale armor over a padded jacket', 'lamellar armor over a dark robe']);
    else body = pick(seed, CIV_BODY);
  }

  const skin = sp.skin || SIGN_SKIN[sg.skin] || pick(seed >> 3, SKIN);
  const eyes = SIGN_EYE[sg.eye] || pick(seed >> 5, EYES);
  const brows = SIGN_BROW[sg.brow] || pick(seed >> 7, BROWS);
  const bg = sp.bg || pick(seed >> 9, BG);
  let acc = sg.acc && SIGN_ACC[sg.acc] ? SIGN_ACC[sg.acc] : '';
  if (acc && /plume/.test(acc) && /plume/.test(head)) acc = '';

  const subject = sp.subject || (role === 'strategist' || role === 'civil' || /scholar/.test(role)
    ? `${g.war >= 88 ? 'a brilliant field commander and strategist' : g.int >= 92 ? 'a brilliant strategist' : 'a learned Three Kingdoms official and strategist'}`
    : g.war >= 90 ? 'a mighty Chinese Three Kingdoms general' : 'a seasoned Chinese Three Kingdoms general');

  const who = isFemale ? 'woman' : 'man';
  const parts = [
    `Classic Koei Romance of the Three Kingdoms style painterly oil portrait of ${subject},`,
    `a ${who} ${age},`,
    `${skin}, ${eyes}, ${brows},`,
    beard ? `${beard},` : '',
    `${hair},`,
    `${head},`,
    `${body},`,
    acc ? `${acc},` : '',
    `${bg},`,
    `dignified commanding presence, warm dramatic lighting, dark gold-brown background, bust shot, no text`,
  ].filter(Boolean);
  return parts.join(' ').replace(/\s+/g, ' ').replace(/\s+,/g, ',').replace(/,,+/g, ',').trim();
}

/* ---------- 순서 ---------- */
const lords = new Set();
const appear = new Map();
for (const s of SCENARIOS) {
  for (const f of s.factions || []) {
    lords.add(f.lord);
    for (const gid of f.generals || []) appear.set(gid, (appear.get(gid) || 0) + 1);
  }
}

const rest = GENERALS.filter((g) => !DONE.has(g.id));
const signLeft = rest.filter((g) => SIGN[g.id]).sort((a, b) => (b.lead + b.war + b.int + b.pol + b.cha) - (a.lead + a.war + a.int + a.pol + a.cha));
const signSet = new Set(signLeft.map((g) => g.id));
const others = rest.filter((g) => !signSet.has(g.id));

const scored = others.map((g) => ({
  g,
  lord: lords.has(g.id) ? 1 : 0,
  score: g.lead + g.war + g.int + g.pol + g.cha + (appear.get(g.id) || 0) * 12,
}));
scored.sort((a, b) => (b.lord - a.lord) || (b.score - a.score));

const ordered = [
  ...signLeft.map((g) => ({ g, group: 1 })),
  ...scored.map((s, i) => ({ g: s.g, group: i < 60 ? 2 : 3 })),
];

const plan = ordered.map(({ g, group }) => ({ gid: g.id, ko: g.ko, group, prompt: compose(g) }));
writeFileSync('/workspace/samguk-portraits/plan.json', JSON.stringify(plan, null, 1));
console.log('plan', plan.length, 'sign', signLeft.length, 'group2', plan.filter((p) => p.group === 2).length);
for (const i of [0, 1, 3, 33, 40, 120, 363]) console.log(plan[i].gid + ' :: ' + plan[i].prompt);
