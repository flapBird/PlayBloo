#!/usr/bin/env node
// Build the self-built lexicon for the Middle Word game package
// (selfhost/middle-word/data). All sources are public word-frequency lists;
// nothing is taken from any third-party game's curated lists.
//
// Sources:
//   --g10k  google-10000-english (no-swears), rank-ordered
//   --g20k  google-10000-english 20k.txt, rank-ordered
//   --f50k  hermitdave/FrequencyWords en_50k.txt ("word count" lines)
//   --dict  case-aware dictionary (macOS /usr/share/dict/words or hunspell
//           en_US .dic) used ONLY as a proper-noun filter: a candidate must
//           appear in it as an all-lowercase entry.
//   --out   output dir (selfhost/middle-word/data)
//   --qa-*  optional third-party word lists, used only to print coverage
//           metrics for QA. Their data never feeds the outputs.
//
// Outputs:
//   words.json   {"v":1,"words":"<space-separated, sorted>"} — guessable lexicon
//   answers.json {"v":1,"answers":"<space-separated, sorted>"} — daily answer pool

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { readFile } from "node:fs/promises";

const argv = process.argv.slice(2);
function arg(name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : null;
}

const G10K = arg("--g10k");
const G20K = arg("--g20k");
const F50K = arg("--f50k");
const DICT = arg("--dict");
const OUT = arg("--out");
const QA_WORDS = arg("--qa-words");
const QA_ANSWERS = arg("--qa-answers");
const TARGET_DICT_SIZE = Number(arg("--dict-size") || 18000);
const TARGET_ANSWER_SIZE = Number(arg("--answer-size") || 3800);

if (!G10K || !G20K || !F50K || !DICT || !OUT) {
  console.error("usage: node scripts/build-middle-word-lexicon.mjs --g10k <f> --g20k <f> --f50k <f> --dict <f> --out <dir> [--qa-words <f>] [--qa-answers <f>]");
  process.exit(1);
}

const RE_WORD = /^[a-z]{2,15}$/;

async function readRanked(file) {
  const text = await readFile(file, "utf8");
  const map = new Map(); // word -> rank
  text.split(/\r?\n/).forEach((line, i) => {
    const w = line.trim().toLowerCase();
    if (!RE_WORD.test(w)) return;
    if (!map.has(w)) map.set(w, i + 1);
  });
  return map;
}

async function readCounts(file) {
  const text = await readFile(file, "utf8");
  const map = new Map(); // word -> rank
  let rank = 0;
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(\S+)\s+(\d+)$/);
    if (!m) continue;
    const w = m[1].toLowerCase();
    if (!RE_WORD.test(w)) continue;
    rank += 1;
    if (!map.has(w)) map.set(w, rank);
  }
  return map;
}

// Proper-noun filter: keep only words that appear in the dictionary as
// all-lowercase entries. Proper names are stored capitalized (or in
// propernames), so "aaron" (only as "Aaron") is dropped while "cotton"
// (lowercase entry) survives.
async function readDictLower(file) {
  const text = await readFile(file, "utf8");
  const set = new Set();
  for (const line of text.split(/\r?\n/)) {
    const w = line.trim();
    if (!/^[a-z]+$/.test(w)) continue; // skip capitalized / possessives / odd
    if (w.length < 2 || w.length > 15) continue;
    set.add(w);
  }
  return set;
}

// Small irregular map for lemma handling (game side mirrors this).
const IRREGULAR = {
  went: "go", gone: "go", children: "child", mice: "mouse", geese: "goose",
  teeth: "tooth", feet: "foot", men: "man", women: "woman", oxen: "ox",
  dice: "die", lice: "louse", bought: "buy", brought: "bring", thought: "think",
  caught: "catch", taught: "teach", fought: "fight", sought: "seek", ate: "eat",
  eaten: "eat", ran: "run", swam: "swim", swum: "swim", began: "begin",
  begun: "begin", drank: "drink", drunk: "drink", sang: "sing", sung: "sing",
  sank: "sink", sunk: "sink", rang: "ring", rung: "ring", spoke: "speak",
  spoken: "speak", broke: "break", broken: "break", chose: "choose",
  chosen: "choose", froze: "freeze", frozen: "freeze", stole: "steal",
  stolen: "steal", woke: "wake", woken: "wake", wore: "wear", worn: "wear",
  tore: "tear", torn: "tear", swore: "swear", sworn: "swear", flew: "fly",
  flown: "fly", grew: "grow", grown: "grow", knew: "know", known: "know",
  threw: "throw", thrown: "throw", blew: "blow", blown: "blow", drew: "draw",
  drawn: "draw", saw: "see", seen: "see", gave: "give", given: "give",
  took: "take", taken: "take", shook: "shake", shaken: "shake", fell: "fall",
  fallen: "fall", wrote: "write", written: "write", drove: "drive",
  driven: "drive", rode: "ride", ridden: "ride", rose: "rise", risen: "rise",
  hid: "hide", hidden: "hide", bit: "bite", bitten: "bite", held: "hold",
  kept: "keep", left: "leave", lost: "lose", meant: "mean", met: "meet",
  paid: "pay", said: "say", sent: "send", shot: "shoot", slept: "sleep",
  slid: "slide", sold: "sell", spent: "spend", stood: "stand", struck: "strike",
  swept: "sweep", told: "tell", dug: "dig", hung: "hang", spun: "spin",
  stung: "sting", swung: "swing", fed: "feed", fled: "flee", led: "lead",
  bled: "bleed", sped: "speed", bred: "breed", dealt: "deal", dreamt: "dream",
  felt: "feel", learnt: "learn", burnt: "burn", built: "build", lent: "lend",
  bent: "bend", laid: "lay",
};

// Lemma candidates for a surface form. When useIrregular is false (answer
// pool dedup), only morphological suffix rules apply.
function lemmaCandidates(w, useIrregular = true) {
  const out = [];
  const add = (x) => {
    if (x && x.length >= 2 && !out.includes(x)) out.push(x);
  };
  const undoDouble = (x) => x.replace(/([bcdfghjklmnpqrstvwxz])\1$/, "$1");
  if (useIrregular && IRREGULAR[w]) add(IRREGULAR[w]);
  if (/ies$/.test(w) && w.length >= 4) add(w.slice(0, -3) + "y");
  if (/ied$/.test(w) && w.length >= 4) add(w.slice(0, -3) + "y");
  if (/ier$/.test(w) && w.length >= 4) add(w.slice(0, -3) + "y");
  if (/es$/.test(w) && w.length >= 4) {
    if (/(s|x|z|ch|sh|o)es$/.test(w)) { add(w.slice(0, -2)); add(w.slice(0, -1)); }
    else { add(w.slice(0, -1)); add(w.slice(0, -2)); }
  }
  if (/s$/.test(w) && w.length >= 4 && !/(ss|us|is)$/.test(w)) add(w.slice(0, -1));
  if (/ves$/.test(w) && w.length >= 4) { add(w.slice(0, -3) + "f"); add(w.slice(0, -3) + "fe"); }
  if (/ed$/.test(w) && w.length >= 4) { add(w.slice(0, -2)); add(w.slice(0, -1)); add(undoDouble(w.slice(0, -2))); }
  if (/ing$/.test(w) && w.length >= 5) {
    add(w.slice(0, -3)); add(w.slice(0, -3) + "e"); add(undoDouble(w.slice(0, -3)));
    if (/ying$/.test(w) && w.length >= 5) add(w.slice(0, -4) + "ie"); // lying→lie
  }
  if (/er$/.test(w) && w.length >= 4) { add(w.slice(0, -2)); add(w.slice(0, -1)); add(undoDouble(w.slice(0, -2))); }
  if (/est$/.test(w) && w.length >= 5) { add(w.slice(0, -3)); add(w.slice(0, -2)); add(undoDouble(w.slice(0, -3))); }
  if (/ly$/.test(w) && w.length >= 4) { add(w.slice(0, -2)); if (/ily$/.test(w) && w.length >= 5) add(w.slice(0, -3) + "y"); }
  if (/ness$/.test(w) && w.length >= 6) { add(w.slice(0, -4)); if (/iness$/.test(w)) add(w.slice(0, -5) + "y"); }
  return out;
}

// Curated answer-pool blocklist, built by reviewing the actual generated
// pool: pure names/brands/places with no common-noun sense, abbreviations,
// and verb-only inflected forms. Legit lowercase words that happen to also
// be names (rose, olive, pearl, bill, robin, jack, wade, warren, hamlet,
// penny, violet, heather, sherry, china, guinea, pacific, ...) stay in.
const ANSWER_BLOCK = new Set([
  // pure personal names
  "alan", "amy", "ana", "ben", "benjamin", "betty", "blair", "blake",
  "brad", "brian", "brandon", "brenda", "caroline", "carter", "cassie",
  "chad", "charlie", "chris", "cody", "colin", "connie", "craig", "cynthia",
  "daniel", "danny", "dave", "david", "davis", "dennis", "derek", "diana",
  "diane", "don", "donald", "donna", "douglas", "duncan", "dustin", "dylan",
  "eddie", "edward", "eli", "elijah", "elizabeth", "emma", "emily", "eric",
  "erica", "ernest", "ethan", "evans", "felix", "fiona", "frances",
  "frankie", "franklin", "fred", "gabriel", "gabrielle", "gavin", "gordon",
  "greg", "gregory", "hank", "hannah", "harold", "hector", "helen",
  "ian", "isaac", "ivan", "jamie", "janet", "janice", "jason",
  "jeff", "jeffrey", "jennifer", "jeremy", "jesse", "jessica", "jim",
  "joan", "joanna", "joe", "joel", "jon", "jonathan", "jose", "joseph",
  "josh", "juan", "judith", "judy", "julia", "julian", "julius", "justin",
  "karen", "kate", "katherine", "kathy", "katie", "keith", "kelly", "ken",
  "kevin", "kim", "kyle", "larry", "laura", "lauren", "linda", "lisa",
  "logan", "lorenzo", "louis", "louise", "lucas", "lucy", "lydia", "maggie",
  "marcus", "margaret", "maria", "marie", "marilyn", "marion", "marvin",
  "mathew", "matthew", "maurice", "mauricio", "megan", "melissa", "melvin",
  "michael", "michelle", "milton", "mitchell", "monica", "nancy", "natalie",
  "nathan", "neil", "nelson", "nicholas", "nichole",
  "nicole", "noah", "norma", "norman", "oliver", "olivia", "omar", "owen",
  "pablo", "paige", "pam", "pamela", "patricia", "patrick", "paul", "paula",
  "pauline", "pedro", "pete", "phil", "philip", "phillip",
  "priscilla", "rachel", "ralph", "ramon", "randall", "randy", "raymond",
  "rebecca", "regina", "rene", "renee", "rex", "richard", "rita", "robert",
  "roberto", "rodney", "roger", "ron", "ronald", "ronnie", "ross", "roy",
  "ruben", "russell", "ryan", "sam", "samantha", "sammy",
  "samuel", "sandra", "sarah", "scott", "seth", "shane", "shaun", "sheila",
  "sidney", "simon", "sonia", "stacy", "stan", "stanley", "stephen", "steve",
  "steven", "stuart", "susan", "susie", "sylvia", "ted", "teresa",
  "thomas", "tim", "timothy", "tina", "todd", "tom", "tommy", "tony",
  "tracy", "travis", "trevor", "tricia", "tyler", "valerie", "vanessa",
  "vera", "veronica", "victor", "vincent", "wanda", "wayne", "wendy",
  "wendell", "werner", "wesley", "weston", "whitney", "willy",
  "yolanda", "yuri", "zach", "zachary", "adam", "adrian", "albert", "alex",
  "alexander", "alfred", "alice", "alison", "andrea",
  "andrew", "ann", "anna", "anne", "annie", "anthony", "antonio", "arthur",
  "ashley", "barbara", "carl", "carlos", "catherine", "chester", "clifford",
  "dominic", "dorothy", "jacob", "jake", "jane", "jean", "jenny", "jerry",
  "jimmy", "john", "johnny", "jonas", "jorge", "josie", "joyce", "june",
  "kendra", "kent", "kerry", "kirk", "kyle",
  "leo", "leon", "lewis", "lyndon", "manson", "marx", "marty",
  "harry",
  // brands / places / people with no common lowercase sense
  "adobe", "apache", "atlantic", "barcelona", "batman", "bernie",
  "blake", "broadway", "brunswick", "burke", "cal", "cam", "cisco", "cole",
  "collins", "columbia", "columbus", "dallas", "denver", "dev", "dublin",
  "europe", "finland", "ford", "georgia", "gordon", "graham",
  "havana", "hilton", "honda", "hong", "houston", "iceland", "india",
  "ireland", "italy", "jackson", "japan", "java", "johnson",
  "jordan", "kai", "kay", "kent", "kerr", "khan", "kodak", "kong",
  "las", "london", "mac", "marc", "marco",
  "marshall", "marseille", "mercer", "miami", "milan", "montana",
  "morocco", "morris", "moscow", "munich", "murphy", "nam", "newton", "nova",
  "oracle", "oscar", "paris", "perry", "peru", "philip", "phoenix",
  "python", "rey", "rio", "rome", "ross",
  "san", "sandiego", "seattle", "shanghai", "shaw", "singh",
  "solomon", "spain", "spencer", "stanford", "sydney",
  "texas", "thailand", "tokyo", "valencia", "venice", "vermont",
  "victoria", "vienna", "wales", "wilson", "yahoo",
  "york", "yorkshire", "zorro", "zimbabwe",
  // abbreviations / informal fragments that are not real answers
  "aka", "alt", "anti", "ave", "biz", "blah", "bon", "corp", "cos", "dev",
  "doc", "dos", "dont", "gen", "hist", "ing", "ist", "iso", "lat", "lan",
  "lib", "min", "nan", "non", "para", "pst", "ref", "rep", "sec", "sep",
  "sri", "sur", "tri", "tue", "vol", "pee", "zzz",
  // verb-only inflected forms (their lemma base is common, the form itself
  // has no independent noun/adjective sense). Forms with real independent
  // senses (rose, saw, left, bit, felt, shot, bent, lit, lost) stay in.
  "went", "gone", "ate", "eaten", "ran", "swam", "swum", "began", "begun",
  "drank", "drunk", "sang", "sung", "sank", "sunk", "rang", "rung",
  "spoke", "spoken", "broke", "broken", "chose", "chosen", "froze",
  "frozen", "stole", "stolen", "woke", "woken", "wore", "worn", "tore",
  "torn", "swore", "sworn", "flew", "flown", "grew", "grown", "knew",
  "known", "threw", "thrown", "blew", "blown", "drew", "drawn", "seen",
  "gave", "given", "took", "taken", "shook", "shaken", "fell", "fallen",
  "wrote", "written", "drove", "driven", "rode", "ridden", "risen", "hid",
  "hidden", "bitten", "meant", "met", "held", "kept", "paid", "said",
  "sent", "sold", "spent", "told", "won", "fed", "led", "stood", "slid",
  "hung", "bought", "brought", "thought",
  "caught", "taught", "fought", "sought", "dug", "spun", "stung", "swung",
  "sped", "bred", "dealt", "dreamt", "learnt", "built",
  "lent", "laid", "struck", "swept", "got", "gotten", "came", "became",
  "made", "sat", "understood",
  "forgotten", "shown", "lying", "dying", "tying", "hanging", "coming",
  "getting", "going", "doing", "making", "taking", "saying", "telling",
  "asking", "looking", "putting", "having", "being",
]);
const ANSWER_STOP = new Set([
  "a", "i", "an", "as", "at", "be", "by", "do", "go", "he", "if", "in", "is",
  "it", "me", "my", "no", "of", "on", "or", "so", "to", "up", "us", "we",
  "the", "and", "but", "for", "nor", "not", "too", "yet", "was", "were",
  "has", "had", "have", "did", "does", "its", "his", "her", "him", "our",
  "your", "their", "who", "whom", "which", "what", "when", "how", "why",
  "all", "any", "can", "may", "will", "shall", "must", "get", "got", "oh",
  "yeah", "okay", "ok", "hey", "hi", "hello", "erm", "hmm", "um",
]);

const g10 = await readRanked(G10K);
const g20 = await readRanked(G20K);
const f50 = await readCounts(F50K);
const dictLower = await readDictLower(DICT);

console.log(`sources: g10k=${g10.size} g20k=${g20.size} f50k=${f50.size} dict-lower=${dictLower.size}`);

// Union candidates with best rank across sources.
const bestRank = new Map();
function consider(w, rank) {
  const cur = bestRank.get(w);
  if (cur === undefined || rank < cur) bestRank.set(w, rank);
}
for (const [w, r] of g10) consider(w, r);
for (const [w, r] of g20) consider(w, r + 100); // slight penalty vs g10k
for (const [w, r] of f50) consider(w, r + 100);

// Agreement filter: real-dictionary lowercase entries (proper-noun filter)
// from a curated corpus (g10k/g20k) or a frequent-enough subtitle source.
const F50_MAX_RANK = 30000;
const kept = [];
for (const [w, rank] of bestRank) {
  if (!dictLower.has(w)) continue; // proper noun / subtitle junk
  const commonEnough = g10.has(w) || g20.has(w) || (f50.get(w) ?? Infinity) <= F50_MAX_RANK;
  if (!commonEnough) continue;
  kept.push({ w, rank });
}
kept.sort((a, b) => a.rank - b.rank);
console.log(`after agreement+proper-noun filters: ${kept.length}`);

// Guessable dictionary: top N by frequency rank.
const dictWords = kept.slice(0, TARGET_DICT_SIZE).map((k) => k.w);
const dictSet = new Set(dictWords);
dictWords.sort();
console.log(`dictionary: ${dictWords.length}`);

// Answer pool: common (g10k), 3-12 letters, base-form preference, no
// stopwords. Rank-based trim FIRST (so the pool spans the whole alphabet),
// alphabetical sort after.
const g10Set = new Set(g10.keys());
const g20Set = new Set(g20.keys());
const answerRanked = [];
for (const { w, rank } of kept) {
  if (!dictSet.has(w)) continue;
  if (!g10Set.has(w)) continue;
  if (w.length < 3 || w.length > 12) continue;
  if (ANSWER_STOP.has(w)) continue;
  // Skip inflected forms whose base is itself a common word (g10k/g20k).
  // Morphology rules only — irregular verb forms are handled by ANSWER_BLOCK
  // so dual-sense forms like rose/saw/left survive as answers.
  const bases = lemmaCandidates(w, false);
  const hasCommonBase = bases.some((b) => b !== w && b.length >= 2 && (g10Set.has(b) || g20Set.has(b)) && dictSet.has(b));
  if (hasCommonBase) continue;
  if (ANSWER_BLOCK.has(w)) continue;
  answerRanked.push({ w, rank });
}
answerRanked.sort((a, b) => a.rank - b.rank);
const answersTrimmed = answerRanked.slice(0, TARGET_ANSWER_SIZE).map((k) => k.w).sort();
console.log(`answers: ${answersTrimmed.length} (raw ${answerRanked.length})`);

// Letter spread sanity: every starting letter needs enough answers so daily
// brackets stay varied.
const perLetter = {};
for (const w of answersTrimmed) {
  const c = w[0];
  perLetter[c] = (perLetter[c] || 0) + 1;
}
console.log("answers per letter:", JSON.stringify(perLetter));

await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "words.json"), JSON.stringify({ v: 1, words: dictWords.join(" ") }));
await writeFile(path.join(OUT, "answers.json"), JSON.stringify({ v: 1, answers: answersTrimmed.join(" ") }));
console.log(`wrote ${path.join(OUT, "words.json")} and answers.json`);

// QA: coverage metrics against third-party lists (metrics only, never merged).
// Accepts either a plain whitespace-separated list or a JSON array/object.
async function readQaSet(file) {
  const text = await readFile(file, "utf8");
  try {
    const parsed = JSON.parse(text);
    const arr = Array.isArray(parsed) ? parsed : Object.values(parsed).flat();
    return new Set(arr.map((w) => String(w).toLowerCase()));
  } catch {
    return new Set(text.trim().split(/\s+/).map((w) => w.toLowerCase()));
  }
}
if (QA_WORDS) {
  const qa = await readQaSet(QA_WORDS);
  const ours = new Set(dictWords);
  let hit = 0;
  for (const w of qa) if (ours.has(w)) hit += 1;
  console.log(`QA dict coverage vs third-party (${qa.size}): ${hit} (${((hit / qa.size) * 100).toFixed(1)}%)`);
}
if (QA_ANSWERS) {
  const qa = await readQaSet(QA_ANSWERS);
  const ours = new Set(answersTrimmed);
  let hit = 0;
  for (const w of qa) if (ours.has(w)) hit += 1;
  console.log(`QA answer coverage vs third-party (${qa.size}): ${hit} (${((hit / qa.size) * 100).toFixed(1)}%)`);
}
