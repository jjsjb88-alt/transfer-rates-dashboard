const fs = require("node:fs");
const path = require("node:path");
const { matchAdmission } = require("./admission-rules.cjs");
const nameReview = require("./major-matches.json");
const admissionNotices = require("./admission-notices.json");
const competitionFixes = require("./competition-fixes.json");
const selectionTypes = require("./selection-types.json");

const sheets = JSON.parse(fs.readFileSync(process.argv[2], "utf8").replace(/^\uFEFF/, ""));
const admissions = matchAdmission(sheets["전형정보"]);
const tracks = { general: "", bachelor: "_학사" };
const counts = {};
const records = [];
const profiles = [];
const profileKeys = new Map();

function keyOf(record) {
  return [record.school, record.field, record.major, record.label || ""].map(item => item.normalize("NFC").replace(/\s+/g, "")).join("|");
}

const noticeKey = (track, school, major) => JSON.stringify([track, school.normalize("NFC"), major.normalize("NFC")]);
const noticeIndex = new Map();
const matchedNotices = new Set();
const notices = admissionNotices.map(({ school, majors, tracks, ...notice }, index) => {
  for (const track of tracks) {
    for (const major of majors) {
      const key = noticeKey(track, school, major);
      if (noticeIndex.has(key)) throw new Error("Duplicate admission notice: " + key);
      noticeIndex.set(key, index);
    }
  }
  return notice;
});

function count(raw, absolute = false) {
  const value = raw.trim().replace(/,/g, "");
  if (!/^-?\d+(?:\.0+)?$/.test(value)) return null;
  const quantity = Number(value);
  return absolute ? Math.abs(quantity) : quantity >= 0 ? quantity : null;
}

function rate(raw) {
  const value = raw.trim().replace(/,/g, "");
  const match = value.match(/^(\d+(?:\.\d+)?)(?:\s*:\s*1(?:\.0+)?)?$/);
  return match ? Number(match[1]) : null;
}

// 원본 엑셀에 비어 있거나 0으로 들어간 경쟁률을 대학알리미 공시값으로 채운다. 원래 값은 fix.from에 남긴다.
const fixKey = (track, year, school, field, major) =>
  JSON.stringify([track, year, ...[school, field, major].map(item => item.normalize("NFC").replace(/\s+/g, ""))]);
const fixIndex = new Map(competitionFixes.map(fix => [fixKey(fix.track, fix.year, fix.school, fix.field, fix.major), fix]));
if (fixIndex.size !== competitionFixes.length) throw new Error("Duplicate competition fix");
const appliedFixes = new Set();

// 같은 모집단위가 유형1·유형2처럼 따로 뽑힌 행은 진학어플라이 마감표에서 (모집, 지원)이 같은 행의 유형명을 붙인다.
const typeKey = (track, year, school, field, major, [capacity, applicants]) =>
  JSON.stringify([track, year, ...[school, field, major].map(item => item.normalize("NFC").replace(/\s+/g, "")), capacity, applicants]);
const typeIndex = new Map(selectionTypes.map(type => [typeKey(type.track, type.year, type.school, type.field, type.major, type.value), type]));
if (typeIndex.size !== selectionTypes.length) throw new Error("Duplicate selection type");
const appliedTypes = new Set();

// 원본에 값 있는 행과 같은 모집단위·모집인원으로 지원·경쟁률만 빈 행이 하나 더 있으면 빈 행을 뺀다(한국외대(글로벌)·명지대).
let droppedBlank = 0;
function dropBlankTwins(rows) {
  const blank = row => row.applicants == null && row.rate == null;
  const byKey = indexYear(rows);
  return rows.filter(row => {
    if (!blank(row)) return true;
    const twins = byKey.get(keyOf(row)).filter(other => !blank(other) && other.capacity === row.capacity);
    if (!twins.length) return true;
    droppedBlank++;
    return false;
  });
}

// 모집인원·경쟁률이 여러 모집단위 묶음 값이고 지원인원만 학과 값인 행: 같은 대학·모집인원·경쟁률 행의 지원 합 ÷ 모집 = 경쟁률이면 묶음으로 본다.
function markPools(rows) {
  const off = row => row.capacity > 0 && row.applicants != null && row.rate != null && Math.abs(row.rate - row.applicants / row.capacity) > 0.011;
  const pools = new Map();
  for (const row of rows) {
    if (!(row.capacity > 0) || row.rate == null) continue;
    const key = JSON.stringify([row.school, row.capacity, row.rate]);
    if (!pools.has(key)) pools.set(key, []);
    pools.get(key).push(row);
  }
  for (const row of rows.filter(off)) {
    const members = pools.get(JSON.stringify([row.school, row.capacity, row.rate]));
    const sum = members.reduce((total, member) => total + (member.applicants ?? NaN), 0);
    if (members.length > 1 && Math.abs(sum / row.capacity - row.rate) < 0.011) row.pool = [members.length, sum];
    else row.check = true;
  }
  return rows;
}

function readTrack(name, track, year) {
  const header = sheets[name].findIndex(row => row[0].trim() === "대학" && row[3].trim() === "모집단위");
  if (header < 0) throw new Error("Missing competition header in " + name);
  return markPools(dropBlankTwins(sheets[name].slice(header + 1).flatMap((row) => {
    const [school, field, division, major, capacity, applicants, competition] = row.map(value => value.trim());
    if (!school || !major) return [];
    const record = {
      school, field, division: division === "-" ? "" : division, major,
      capacity: count(capacity, true), applicants: count(applicants), rate: rate(competition)
    };
    const key = fixKey(track, year, school, field, major);
    const fix = fixIndex.get(key);
    if (fix) {
      if (appliedFixes.has(key)) throw new Error("Competition fix matches several rows: " + key);
      appliedFixes.add(key);
      record.fix = { from: [record.capacity, record.applicants, record.rate], source: fix.source };
      [record.capacity, record.applicants, record.rate] = fix.value;
    }
    const tKey = typeKey(track, year, school, field, major, [record.capacity, record.applicants]);
    const type = typeIndex.get(tKey);
    if (type) {
      if (appliedTypes.has(tKey)) throw new Error("Selection type matches several rows: " + tKey);
      appliedTypes.add(tKey);
      record.label = type.label;
      record.labelSource = type.source;
    }
    return [record];
  })));
}

function indexYear(yearRows) {
  const index = new Map();
  for (const row of yearRows) {
    const key = keyOf(row);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(row);
  }
  return index;
}

function reviewedNames(track, past, current) {
  const matched = new Map();
  const usedOldNames = new Set();
  const underReview = new Set();

  for (const entry of nameReview.matches) {
    if (!entry.tracks.includes(track)) continue;
    const oldKey = keyOf({ ...entry, major: entry.old });
    const newKey = keyOf({ ...entry, major: entry.new });
    const previous = past.get(oldKey) || [];
    const next = current.get(newKey) || [];
    if (previous.length !== 1 || next.length !== 1 || past.has(newKey) || current.has(oldKey)) {
      console.warn("Skipped confirmed name pair with changed or ambiguous rows:", entry.school, entry.old, entry.new, track);
      continue;
    }
    if (matched.has(newKey) || usedOldNames.has(oldKey)) {
      throw new Error("Reviewed name pairs overlap: " + entry.school + " " + entry.new);
    }
    matched.set(newKey, { previous: previous[0], note: entry.note, sources: entry.sources });
    usedOldNames.add(oldKey);
  }

  for (const entry of nameReview.review) {
    if (!entry.tracks.includes(track)) continue;
    const oldKey = keyOf({ ...entry, major: entry.old });
    const newKey = keyOf({ ...entry, major: entry.new });
    if (past.has(oldKey) && current.has(newKey) && !usedOldNames.has(oldKey) && !matched.has(newKey)) {
      underReview.add(oldKey);
      underReview.add(newKey);
    }
  }

  return { matched, usedOldNames, underReview };
}


function facts(row) {
  return row ? [row.capacity, row.applicants, row.rate] : null;
}

function append(track, older, newer, blocked = false, decision = null, review = false) {
  const row = newer || older;
  const plans = newer ? admissions(track, row.school, row.major, row.field, row.division) : [];
  const key = noticeKey(track, row.school, row.major);
  const notice = newer ? noticeIndex.get(key) : undefined;
  if (notice !== undefined) matchedNotices.add(key);
  let admission = null;
  if (plans.length) {
    const key = JSON.stringify(plans);
    if (!profileKeys.has(key)) {
      profileKeys.set(key, profiles.length);
      profiles.push(plans);
    }
    admission = profileKeys.get(key);
  }
  records.push({
    track, school: row.school, field: row.field, division: row.division, major: row.major,
    ...(row.label ? { label: row.label, labelSource: [...new Set([older?.labelSource, newer?.labelSource].filter(Boolean))].join(", ") } : {}),
    y25: facts(older), y26: facts(newer), blocked, admission,
    ...(older?.pool || newer?.pool ? { pool: { ...(older?.pool ? { y25: older.pool } : {}), ...(newer?.pool ? { y26: newer.pool } : {}) } } : {}),
    ...(older?.check || newer?.check ? { check: [...(older?.check ? ["y25"] : []), ...(newer?.check ? ["y26"] : [])] } : {}),
    ...(older?.fix || newer?.fix ? { fixed: { ...(older?.fix ? { y25: older.fix } : {}), ...(newer?.fix ? { y26: newer.fix } : {}) } } : {}),
    ...(notice !== undefined ? { notice } : {}),
    ...(decision ? { comparison: { previousName: older.major, note: decision.note, sources: decision.sources } } : {}),
    ...(review ? { review: true } : {})
  });
}

for (const [track, suffix] of Object.entries(tracks)) {
  const older = readTrack("경쟁률2025" + suffix, track, 2025);
  const newer = readTrack("경쟁률2026" + suffix, track, 2026);
  const past = indexYear(older);
  const current = indexYear(newer);
  const names = reviewedNames(track, past, current);
  let paired = 0;
  let ambiguous = 0;
  for (const key of new Set([...current.keys(), ...past.keys()])) {
    if (names.usedOldNames.has(key)) continue;
    const a = past.get(key) || [];
    const b = current.get(key) || [];
    const approved = names.matched.get(key);
    if (approved) {
      append(track, approved.previous, b[0], false, approved);
      paired++;
      continue;
    }
    if (a.length === 1 && b.length === 1) {
      append(track, a[0], b[0]);
      paired++;
      continue;
    }
    const blocked = a.length > 1 || b.length > 1;
    const pending = names.underReview.has(key);
    if (blocked) ambiguous++;
    for (const row of b) append(track, null, row, blocked, null, pending);
    for (const row of a) append(track, row, null, blocked, null, pending);
  }
  counts[track] = { y25: older.length, y26: newer.length, paired, ambiguous, renamed: names.matched.size };
}

const schools = new Set(records.map(row => row.school));
const totalSources = Object.values(counts).reduce((sum, count) => sum + count.y25 + count.y26, 0) + droppedBlank;
const pairedTotal = Object.values(counts).reduce((sum, count) => sum + count.paired, 0);

if (totalSources !== records.length + pairedTotal + droppedBlank) throw new Error("Competition rows did not reconcile");
const unusedTypes = [...typeIndex.keys()].filter(key => !appliedTypes.has(key));
if (unusedTypes.length) throw new Error("Selection types without a workbook row: " + unusedTypes.join(", "));
if (records.some(row => row.y25?.some(value => value != null && !Number.isFinite(value)) || row.y26?.some(value => value != null && !Number.isFinite(value)))) {
  throw new Error("Non-finite competition metric");
}
const unusedFixes = [...fixIndex.keys()].filter(key => !appliedFixes.has(key));
if (unusedFixes.length) throw new Error("Competition fixes without a workbook row: " + unusedFixes.join(", "));
const unmatchedNotices =[...noticeIndex.keys()].filter(key => !matchedNotices.has(key));
if (unmatchedNotices.length) throw new Error("Admission notices without a current competition row: " + unmatchedNotices.join(", "));
const data = { title: "2026 편입통합검색.xlsx", schools: schools.size, totalSources, counts, records, admissions: profiles, notices };
const payload = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
fs.writeFileSync(path.join(__dirname, "..", "data.js"), "window.TRANSFER_DATA = " + payload + ";\n");
console.log(JSON.stringify({ schools: schools.size, sourceRows: totalSources, records: records.length, counts, linkedRows: records.filter(row => row.admission != null).length, profiles: profiles.length, noticeRows: records.filter(row => row.notice != null).length, fixedValues: appliedFixes.size, droppedBlank, typedRows: appliedTypes.size, blocked: records.filter(row => row.blocked).length, pooledValues: records.reduce((n, row) => n + Object.keys(row.pool || {}).length, 0), checkValues: records.reduce((n, row) => n + (row.check?.length || 0), 0) }));


