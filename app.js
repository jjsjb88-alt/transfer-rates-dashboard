"use strict";

const byId = (id) => document.getElementById(id);
const data = window.TRANSFER_DATA;
const current = window.TRANSFER_2027;
const filters = byId("filters");
const search = byId("keyword");
const school = byId("school");
const field = byId("field");
const sort = byId("sort");
const year = byId("year");
const results = byId("results");
const frame = byId("table-frame");
const pagination = byId("pagination");
const detail = byId("detail");
const number = new Intl.NumberFormat("ko-KR");
const decimal = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const korean = new Intl.Collator("ko-KR", { numeric: true });
const trackName = { general: "일반편입", bachelor: "학사편입" };
const pageSize = 24;
const currentRate = (row) => row.y26?.[2] ?? null;
const previousRate = (row) => row.y25?.[2] ?? null;
const historicalSeats = (row,key) => row[key+'Text'] ||
  (row.pool?.[key]?'공동 추정 · ':row.check?.includes(key)?'선발 방식 미확인 · ':'')+peopleText(row[key]?.[0]);
const fold = (text) => text.normalize("NFC").toLocaleLowerCase("ko-KR").replace(/\s/g, "");
const rateText = (value) => value == null ? "—" : decimal.format(value);
const peopleText = (value) => value == null ? "—" : number.format(value) + "명";
const escape = (text) => String(text).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);
const isCurrentYear = () => year.value === "2027";
const sameUnitKey = (row) => [row.school, row.track, fold(row.major).replace(/[·ㆍ]/g, "")].join("|");
const historicalUnits = new Map();
const currentUnits = new Map();
const labels = new WeakMap();
for (const [records, index] of [[data?.records, historicalUnits], [current?.records, currentUnits]]) {
  for (const row of records || []) {
    const year = index === currentUnits ? 2027 : row.y26 ? 2026 : 2025;
    const info = admissionLabels.describe(row.school, row.major, year, row.track);
    if (year === 2026 && row.school === '가천대') {
      info.tags = info.tags.map(tag => '2026 ' + tag);
      if (info.detail) info.detail = '2026학년도 ' + info.detail;
    }
    labels.set(row, info);
    const key = sameUnitKey(row);
    index.set(key, index.has(key) ? null : row);
  }
}

let page = 1;
let rowsOnPage = [];
let totalPages = 1;

function change(row) {
  if(row.pool || row.check?.length || /공동|최대|미확인/.test(row.y25Text+row.y26Text))return null;
  const oldValue = previousRate(row);
  const newValue = currentRate(row);
  return oldValue == null || newValue == null ? null : Math.round((newValue - oldValue) * 100) / 100;
}

function deltaText(value) {
  if (value == null) return "—";
  if (value > 0) return "+" + decimal.format(value);
  return decimal.format(value);
}

function provinceSort(a, b) {
  return korean.compare(a.school, b.school) || korean.compare(a.major, b.major) || korean.compare(a.field, b.field);
}

function metricSort(values, descending) {
  return (a, b) => {
    const x = values(a);
    const y = values(b);
    if (x == null && y == null) return provinceSort(a, b);
    if (x == null) return 1;
    if (y == null) return -1;
    return (descending ? y - x : x - y) || provinceSort(a, b);
  };
}

const comparators = {
  school: provinceSort,
  high: metricSort(currentRate, true),
  low: metricSort(currentRate, false),
  change: metricSort(change, true)
};

function setOptions(select, values) {
  const selected = select.value;
  select.length = 1;
  for (const value of [...new Set(values)].sort(korean.compare)) {
    if (value) select.add(new Option(value, value));
  }
  if ([...select.options].some(option => option.value === selected)) select.value = selected;
}

const majorText = (row) => [labels.get(row).name, row.label].filter(Boolean).join(" · ");
function majorTags(row) {
  return labels.get(row).tags.map(tag => '<span class="major-tag' + (tag.includes('필수') ? ' requirement' : '') + '">' + escape(tag) + '</span>').join('');
}
function majorHeading(row) {
  byId("detail-title").innerHTML = escape(majorText(row)) + majorTags(row);
}

function rateTag(row, key) {
  if (row[key+'Text']?.includes('공동')) return '<span class="rate-tag">'+(row[key+'Text'].includes('추정')?'공동 추정':'공동')+'</span>';
  if (row.pool?.[key]) return '<span class="rate-tag">공동 추정</span>';
  return row.check?.includes(key) ? '<span class="rate-tag">확인 필요</span>' : "";
}

function showTable(row, index) {
  const delta = change(row);
  const deltaClass = delta == null ? "missing" : delta < 0 ? "delta-down" : delta > 0 ? "delta-up" : "";
  const former = row.comparison ? '<span class="former-name">2025 ' + escape(row.comparison.previousName) +
    '</span>' : row.review ? '<span class="former-name">모집단위 확인 중</span>' : '';
  return '<tr><td><span class="school-name">' + escape(row.school) +
    '</span><button class="major-link" type="button" data-index="' + index + '">' + escape(majorText(row)) +
    '</button>' + majorTags(row) + former + '</td><td data-label="계열"><span class="field-badge">' + escape(row.field || "—") +
    '</span></td><td data-label="2025 경쟁률">' + rateText(previousRate(row)) + rateTag(row, "y25") +
    '</td><td data-label="2026 경쟁률" class="current">' + rateText(currentRate(row)) + rateTag(row, "y26") +
    '</td><td data-label="증감" class="' + deltaClass + '">' + deltaText(delta) +
    '</td><td data-label="2026 모집" class="seat-info">' + escape(historicalSeats(row,'y26')) +
    '</td><td data-label="2026 전형요소" class="factor-cell">' + factorPreview(row) + (row.school === '가천대' && row.major === '간호학과' ? '' : noticePreview(row)) + '</td></tr>';
}

function previousCurrentUnit(row) {
  if (row.kind || row.units || currentUnits.get(sameUnitKey(row)) !== row) return null;
  const previous = historicalUnits.get(sameUnitKey(row));
  if (!previous?.y26 || previous.label || previous.review || /공동|최대|미확인/.test(previous.y26Text) || previous.pool?.y26 || previous.check?.includes("y26")) return null;
  if (row.field && previous.field && fold(row.field) !== fold(previous.field)) return null;
  return previous.y26;
}

function currentSeatsText(row) {
  return row.seatText || [row.kind, peopleText(row.seats)].filter(Boolean).join(" ");
}

function currentRateStatus(info) {
  return info.asOf ? info.rateStatus + " · " + info.asOf : info.notice || "경쟁률 미공개";
}

function currentLink(label, url) {
  return url ? '<a href="' + escape(url) + '" target="_blank" rel="noopener">' + label + ' ↗</a>' : "";
}

function showCurrentTable(row, index) {
  const info = current.schools[row.school];
  const prior = previousCurrentUnit(row);
  return '<tr><td><span class="school-name">' + escape(row.school) +
    '</span><button class="major-link" type="button" data-index="' + index + '">' + escape(majorText(row)) +
    '</button>' + majorTags(row) + '</td><td data-label="계열"><span class="field-badge">' + escape(row.field || "—") +
    '</span></td><td data-label="2026 경쟁률">' + rateText(prior?.[2]) +
    '</td><td data-label="2027 경쟁률" class="current">' + rateText(row.rate) +
    '</td><td data-label="2027 지원">' + peopleText(row.apps) +
    '</td><td data-label="2027 모집" class="seat-info">' + escape(currentSeatsText(row)) +
    '</td><td data-label="2027 지원현황" class="factor-cell">' + escape(currentRateStatus(info)) +
    '</td></tr>';
}

function renderYearLabels(track) {
  const latest = isCurrentYear();
  const headers = latest
    ? ["2026 경쟁률", "2027 경쟁률", "2027 지원", "2027 모집", "2027 지원현황"]
    : ["2025 경쟁률", "2026 경쟁률", "증감", "2026 모집", "2026 전형요소"];
  ["previous", "current", "extra", "seats", "last"].forEach((key, i) => {
    byId("head-" + key).textContent = headers[i];
  });
  byId("table-caption").textContent = headers.join(" · ");
  sort.options[1].textContent = (latest ? "2027" : "2026") + " 경쟁률 높은 순";
  sort.options[2].textContent = (latest ? "2027" : "2026") + " 경쟁률 낮은 순";
  sort.options[3].disabled = latest;
  if (latest && sort.value === "change") sort.value = "school";
  const status = byId("year-status");
  status.hidden = !latest;
  if (!latest) return;
  const info = current.schools[school.value];
  if (!info) {
    status.textContent = "공식 모집인원을 확인한 대학부터 표시합니다. 접수 중 경쟁률에는 집계 시각을 표시합니다.";
    return;
  }
  const total = info.totals[track];
  const summary = info.snapshot?.[track];
  status.innerHTML = '<strong>' + escape(school.value) + ' ' + trackName[track] + '</strong> · 전체 모집 ' +
    escape(typeof total === "number" ? peopleText(total) : total) +
    (summary ? ' · 지원 ' + peopleText(summary[1]) + ' · ' + rateText(summary[2]) + ' 대 1' : '') +
    ' · ' + escape(currentRateStatus(info)) + ' ' +
    currentLink("모집요강", info.guide) + (info.rates ? ' · ' + currentLink("최신 지원현황", info.rates) : '');
}

function render() {
  const latest = isCurrentYear();
  const track = filters.elements.track.value;
  const keywords = search.value.trim().split(/\s+/).filter(Boolean).map(fold);
  const candidates = (latest ? current.records : data.records).filter(row => row.track === track);
  setOptions(school, candidates.map(row => row.school));
  const atSchool = candidates.filter(row => !school.value || row.school === school.value);
  setOptions(field, atSchool.map(row => row.field));
  const filtered = atSchool.filter(row => {
    if (field.value && row.field !== field.value) return false;
    if (byId("only-rates").checked && (latest ? row.rate : currentRate(row)) == null) return false;
    if (!keywords.length) return true;
    const {name, tags} = labels.get(row);
    const text = fold([row.school, row.major, row.label, row.comparison?.previousName, row.division, row.field, ...(row.units || []), name, ...tags].join(" "));
    return keywords.every(keyword => text.includes(keyword));
  });
  renderYearLabels(track);
  const metric = latest && (sort.value === "high" || sort.value === "low");
  filtered.sort(metric ? metricSort(row => row.rate, sort.value === "high") : comparators[sort.value]);

  totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  page = Math.min(page, totalPages);
  const start = (page - 1) * pageSize;
  rowsOnPage = filtered.slice(start, start + pageSize);
  results.innerHTML = rowsOnPage.map(latest ? showCurrentTable : showTable).join("");
  frame.hidden = !filtered.length;
  byId("empty").hidden = Boolean(filtered.length);
  pagination.hidden = totalPages <= 1;
  byId("previous").disabled = page <= 1;
  byId("next").disabled = page >= totalPages;
  byId("page-label").textContent = number.format(page) + " / " + number.format(totalPages);
  const comparable = filtered.filter(row => latest ? row.rate != null : change(row) != null).length;
  byId("result-summary").textContent = trackName[track] + " · " +
    number.format(filtered.length) + "개 결과 · " + (latest ? "경쟁률 공개 " : "두 해 비교 ") + number.format(comparable) + "개";
}

const matchNames = {
  exact_major: "모집단위 일치", text_major: "모집단위 문구", dept: "학부·단과대",
  series: "계열", common: "대학 공통"
};

function plansFor(row) {
  return data.admissions[row.admission] || [];
}

const noticeFor = (row) => data.notices?.[row.notice];
const noteTopics = [
  [/동일계/, "동일계 관련"],
  [/포트폴리오/, "포트폴리오"],
  [/실기/, "실기"],
  [/가산점/, "가산점"],
  [/자격실적|경기실적|회원증명|단증|체력검사/, "자격·실적"]
];

function noticePreview(row) {
  const notice = noticeFor(row);
  if (notice) return '<span class="notice-badge">' + escape(notice.badge) + '</span>';
  const notes = plansFor(row).flatMap(plan => plan.stages.map(stage => stage.note));
  const topics = noteTopics.filter(([pattern]) => notes.some(note => note && pattern.test(note)));
  return topics.length ? '<span class="notice-hint">전형표 비고 · ' + topics.map(([, label]) => label).join(' · ') + '</span>' : '';
}

function detailNotice(row) {
  const notice = noticeFor(row);
  if (!notice) return "";
  return '<section class="admission-notice"><h3>2026학년도 지원자격·특이사항</h3><strong>' +
    escape(notice.badge) + '</strong><p>' + escape(notice.text) + '</p><a href="' + escape(notice.source) +
    '" target="_blank" rel="noopener noreferrer">' + escape(notice.sourceLabel) + '</a></section>';
}

function factorNumber(value) {
  return escape(value.replace(/^(\d+)\.0+$/, "$1"));
}

function factorValues(stage) {
  return stage.factors.map(([name, value]) => escape(name) + " " + factorNumber(value)).join(" · ");
}

function factorPreview(row) {
  const plans = plansFor(row);
  if (!plans.length) {
    return '<span class="missing">' + (row.y26 ? "연결 자료 없음" : "2026 경쟁률 행 없음") + '</span>';
  }

  const standard = plans.filter(plan => plan.label !== "우선선발");
  const priorityCount = plans.length - standard.length;
  if (standard.length !== 1) {
    const names = [...new Set(plans.flatMap(plan => plan.stages.flatMap(stage => stage.factors.map(([name]) => name))))];
    const summary = names.length ? names.map(escape).join(" · ") : "전형 안내";
    return '<span>' + summary + '</span><span class="factor-caption">' +
      (standard.length ? '반영 방식 ' + standard.length + '개' : '우선선발') + '</span>';
  }

  const plan = standard[0];
  const stages = plan.stages.filter(stage => stage.factors.length);
  const values = stages.map(stage => '<span class="factor-stage">' +
    (stages.length > 1 || stage.label === "1단계" ? '<span class="factor-caption">' + escape(stage.label) + '</span>' : '') +
    factorValues(stage) + '</span>').join("");
  return (values || '<span>전형 안내 있음</span>') +
    (priorityCount ? '<span class="factor-caption">우선선발 ' + priorityCount + '개</span>' : '');
}

function detailPlans(row) {
  const plans = plansFor(row);
  if (!plans.length) {
    return '<p class="detail-note">이 모집단위에 연결된 2026학년도 전형요소가 없습니다.</p>';
  }

  return '<p class="detail-note">반영비율·배점은 원본 표기 기준입니다.</p>' + plans.map(plan => {
    const stages = plan.stages.map(stage => {
      const weights = stage.factors.map(([name, value]) =>
        '<div><dt>' + escape(name) + '</dt><dd>' + factorNumber(value) + '</dd></div>').join("");
      const note = stage.note ? '<p class="detail-note factor-note"><strong>전형표 비고</strong> ' + escape(stage.note) + '</p>' : "";
      return '<div class="plan-stage"><h5>' + escape(stage.label) + '</h5>' +
        (weights ? '<dl class="factor-weights">' + weights + '</dl>' : '') +
        note + (weights || note ? '' : '<p class="detail-note">배점 미기재</p>') + '</div>';
    }).join("");
    return '<section class="admission-plan"><div class="plan-heading"><h4>' + escape(plan.label) +
      '</h4><span class="match-label">' + escape(matchNames[plan.match] || plan.match) + ' 연결</span></div>' +
      '<p class="plan-source">' + escape(plan.source) + '</p>' + stages + '</section>';
  }).join("");
}



function comparisonNote(row) {
  if (!row.comparison) {
    return row.review ? '<p class="detail-note">연도별 모집 범위를 확인 중이라 경쟁률 증감은 표시하지 않습니다.</p>' : "";
  }
  const { previousName, note, sources } = row.comparison;
  const links = sources.map((url, index) =>
    '<a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">근거 ' + (index + 1) + '</a>').join(" ");
  return '<p class="detail-note"><strong>2025학년도 모집단위 ' + escape(previousName) +
    '</strong><br>' + escape(note) + (links ? ' ' + links : '') + '</p>';
}

function fixedNote(row) {
  if (!row.fixed) return "";
  return Object.entries(row.fixed).map(([key, fix]) => '<p class="detail-note"><strong>20' + key.slice(1) +
    '학년도 수치 보정</strong><br>원본 엑셀에 비어 있거나 0으로 들어가 ' + escape(fix.source) + ' 값을 넣었습니다.</p>').join("");
}

function showDetail(row) {
  const older = previousRate(row);
  const newer = currentRate(row);
  const max = Math.max(older ?? 0, newer ?? 0, 1);
  byId("detail-meta").textContent = [row.school, row.field, trackName[row.track]].filter(Boolean).join(" · ");
  majorHeading(row);
  const years = [[2025, row.y25, row.pool?.y25], [2026, row.y26, row.pool?.y26]];
  const comparison = years.map(([year, values, pool]) => {
    const rate = values?.[2] ?? null;
    const current = year === 2026;
    const width = rate == null ? 0 : rate / max * 100;
    return '<div class="detail-year' + (current ? ' current-year' : '') + '"><div class="year-heading"><strong>' + year +
      '학년도</strong><span class="year-rate">' + rateText(rate) + (rate == null ? '' : '<small>대 1</small>') +
      '</span></div><div class="bar-track" aria-hidden="true"><div class="bar' + (current ? ' new' : '') +
      '" style="width:' + width + '%"></div></div><p>' + escape(historicalSeats(row,current?'y26':'y25')) +
      '<br>지원 ' + peopleText(values?.[1]) + (pool ? ' (이 모집단위) · 묶음 전체 ' + peopleText(pool[1]) : '') + '</p></div>';
  }).join("");
  const poolNote = Object.entries(row.pool || {}).map(([key, [units, applicants]]) => '<p class="detail-note"><strong>20' +
    key.slice(1) + '학년도 공동 집계</strong><br>지원자 수와 경쟁률을 대조하면 모집인원과 경쟁률은 ' + units + '개 모집단위를 묶어 뽑은 전체 값이고, 지원인원만 이 모집단위 값입니다. 묶음 전체 지원 ' +
    number.format(applicants) + '명 ÷ 모집 ' + number.format(row[key][0]) + '명 = ' + rateText(row[key][2]) + '</p>').join("");
  const checkNote = (row.check || []).map(key => '<p class="detail-note"><strong>20' + key.slice(1) +
    '학년도 수치 확인 필요</strong><br>원본 엑셀의 경쟁률이 지원÷모집과 맞지 않고, 묶음 모집으로도 설명되지 않습니다. 원문 확인 전까지 원본 값을 그대로 보여 줍니다.</p>').join("");
  const typeNote = row.label ? '<p class="detail-note"><strong>' + escape(row.label) + '</strong><br>같은 모집단위를 전형 유형별로 따로 뽑았습니다. 유형명은 ' +
    escape(row.labelSource) + '에서 모집·지원인원이 같은 행을 찾아 붙였습니다.</p>' : "";
  const warning = row.blocked ? '<p class="detail-note">같은 대학·계열·모집단위가 원본에 여러 행으로 있어 연도별 행을 개별 표시합니다.</p>' : "";
  const note = labels.get(row).detail;
  byId("detail-content").innerHTML = (detailNotice(row) || (note ? '<p class="detail-note">' + escape(note) + '</p>' : '')) + '<h3 class="detail-label">경쟁률 비교</h3><div class="detail-values">' +
    comparison + '</div>' + comparisonNote(row) + typeNote + poolNote + checkNote + fixedNote(row) + warning +
    '<h3 class="detail-label">2026학년도 전형요소</h3>' + detailPlans(row);
  detail.showModal();
}

function showCurrentDetail(row) {
  const info = current.schools[row.school];
  byId("detail-meta").textContent = [row.school, row.division, row.field, trackName[row.track]].filter(Boolean).join(" · ");
  majorHeading(row);
  const note = labels.get(row).detail || admissionLabels.note(row.note);
  const schoolNote = admissionLabels.note(info.note);
  const previous = historicalUnits.get(sameUnitKey(row));
  const older = previous && !previous.review && !previous.label && !previous.blocked &&
    (!row.field || !previous.field || fold(row.field)===fold(previous.field)) && !row.units && currentUnits.get(sameUnitKey(row))===row
    ? ['y25','y26'].map(k=>{
        const values=previous[k];
        if(!values || k==='y25' && previous.comparison)return '';
        return '<div class="detail-year"><div class="year-heading"><strong>20'+k.slice(1)+'학년도</strong>'+
          '<span class="year-rate">'+rateText(values[2])+(values[2]==null?'':'<small>대 1</small>')+'</span></div><p>'+escape(historicalSeats(previous,k))+
          '<br>지원 '+peopleText(values[1])+(previous.pool?.[k]?' (해당 단위) · 경쟁률은 공동 집계':'')+'</p></div>';
      }).join('') : '';
  byId("detail-content").innerHTML = '<h3 class="detail-label">모집 및 지원 현황</h3><div class="detail-values">' +
    older + '<div class="detail-year current-year"><div class="year-heading"><strong>2027학년도</strong>' +
    '<span class="year-rate">' + rateText(row.rate) + (row.rate == null ? "" : "<small>대 1</small>") +
    '</span></div><p>' + escape(currentSeatsText(row)).replace(/ · (학과|전공|학부) 최대 /,'<br>$1 최대 ') + '<br>지원 ' + peopleText(row.apps) +
    '<br>' + escape(currentRateStatus(info)) + '</p></div></div>' +
    (row.kind?.includes('최대')?'<p class="detail-note"><strong>2027학년도 선발 기준</strong><br>최대 인원은 선발 상한입니다. 실제 선발은 이보다 적거나 0명일 수 있습니다. 선발 단위가 달라진 해는 증감을 직접 비교하기 어렵습니다.</p>':'')+
    (row.units ? '<p class="detail-note"><strong>공동 모집 범위</strong><br>' + escape(row.units.join(" · ")) + '</p>' : "") +
    (note ? '<p class="detail-note">' + escape(note) + '</p>' : "") +
    (schoolNote ? '<p class="detail-note">' + escape(schoolNote) + '</p>' : "") +
    '<p class="detail-note">' + currentLink("2027 모집요강", info.guide) +
    (info.rates ? ' · ' + currentLink("최신 지원현황", info.rates) : "") + '</p>';
  detail.showModal();
}

function resetPage() {
  page = 1;
  render();
}

if (data) {
  if (!current) year.querySelector('option[value="2027"]').disabled = true;
  if (!current || new URLSearchParams(location.search).get("year") === "2026") year.value = "2026";
  byId("source").textContent = "2025·2026학년도는 " + data.title + "을 사용했습니다. 2027학년도는 대학별 모집요강과 공식 지원현황을 사용했습니다.";
  filters.addEventListener("submit", (event) => event.preventDefault());
  filters.addEventListener("change", (event) => {
    if (event.target !== search) resetPage();
  });
  search.addEventListener("input", resetPage);
  byId("only-rates").addEventListener("change", resetPage);
  document.addEventListener("keydown", event => {
    if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.isComposing ||
        event.target.matches("input, select, textarea") || document.querySelector("dialog[open]")) return;
    event.preventDefault();
    search.focus();
    search.select();
  });
  byId("reset-filters").addEventListener("click", () => {
    const selectedYear = year.value;
    filters.reset();
    year.value = selectedYear;
    resetPage();
  });
  byId("previous").addEventListener("click", () => {
    if (page > 1) {
      page--;
      render();
      byId("result-summary").scrollIntoView({block:"start"});
    }
  });
  byId("next").addEventListener("click", () => {
    if (page < totalPages) {
      page++;
      render();
      byId("result-summary").scrollIntoView({block:"start"});
    }
  });
  results.addEventListener("click", (event) => {
    if (window.getSelection().toString() || event.target.closest("a")) return;
    const button = event.target.closest("tr")?.querySelector("button[data-index]");
    if (button) (isCurrentYear() ? showCurrentDetail : showDetail)(rowsOnPage[Number(button.dataset.index)]);
  });
  detail.addEventListener("click", (event) => {
    if (event.target === detail) {
      const bounds = detail.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) detail.close();
    }
  });
  render();
} else {
  byId("result-summary").textContent = "경쟁률 데이터를 불러오지 못했습니다. data.js가 같은 폴더에 있는지 확인해 주세요.";
}



