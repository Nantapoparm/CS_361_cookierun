// calendar.js — ปฏิทินคาบสอน (Figma I2 อาจารย์ · I3 แก้ไขคาบ · T2 TA หลายวิชา · ST2 ปฏิทินว่าง) และปฏิทินงาน (S2 นักศึกษาช่วยงาน)
// Input : อาจารย์ / TA → GET /schedule?month=YYYY-MM ; นักศึกษาช่วยงาน → GET /schedule?month=YYYY-MM เช่นกัน (api.getWorkDays แปลงเป็นวันทำงาน) ; ?sessionId=1|2 (ภาคปกติ / ภาคพิเศษ) เลือกที่ปุ่มบนแถบเครื่องมือ
// Output: ปฏิทินเดือน / สัปดาห์ (มือถือแสดงเป็นรายการรายวัน), กล่องสรุปเดือนนี้ที่ใช้ autofill คำขอ
// เพิ่ม/แก้คาบ → POST /schedule body = { courseId, sessionId, startTime, endTime (ISO 8601), room, description, repeatUntil? }
//              description = ประเภทคาบ regular | cancelled | makeup (teaching_histories ไม่มีคอลัมน์ kind)
//              PUT /schedule/{id} (ช่องเดียวกัน ไม่มี repeatUntil) · DELETE /schedule/{id}
// วันทำงาน   → POST /schedule · PUT /schedule/{id} · DELETE /schedule/{id} ผ่าน api.*WorkDay (หมายเหตุเก็บใน description ; ลงเวลาวันนี้ใช้ route เดียวกัน)

let user, period, rates = [];
let view = 'month';
let month;          // เดือนที่แสดง 'YYYY-MM'
let weekStart;      // วันจันทร์ของสัปดาห์ที่แสดง (Date)
const cache = {};   // 'sessionId|month' → ข้อมูลของเดือน
// โครงการที่แสดง (1 ภาคปกติ / 2 ภาคพิเศษ) — GET /schedule แสดงทีละ session ; จำค่าล่าสุดไว้ในเครื่อง
const SESSION_KEY = 'calendarSessionId';
let sessionId = Number(localStorage.getItem(SESSION_KEY)) || SESSIONS[0].id;
const cacheKey = (ym) => `${sessionId}|${ym}`;
// รายวิชาในตัวเลือกของหน้าต่างเพิ่ม/แก้คาบ (เปลี่ยนตามช่อง "ภาค" ในหน้าต่าง)
let pickCourses = [];
const sessionField = (sid, locked) => `<div class="field"><label for="fSession">ภาค</label>
  <select id="fSession"${locked ? ' disabled' : ''}>${SESSIONS.map((x) => `<option value="${x.id}"${x.id === sid ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select></div>`;
const courseOptions = (list, ci, label) => list.length
  ? list.map((x, i) => `<option value="${i}"${i === ci ? ' selected' : ''}>${esc(label(x))}</option>`).join('')
  : '<option value="">ไม่มีรายวิชาในภาคนี้</option>';
const periodLabel = (x) => (user.role === 'ta' ? courseSec(x) : courseFull(x));
// นศ.ช่วยงาน: แสดงรหัสวิชาคู่ชื่อวิชาเหมือนอาจารย์ (งานที่ไม่มีรหัสวิชาแสดงแค่ชื่อ)
const workLabel = (x) => courseFull(x) || x.courseName;
// รายวิชาของ session ในเดือนที่เลือก (ใช้ cache เดียวกับปฏิทิน)
async function sessionCourses(sid, ym) {
  const d = await fetchMonth(ym, false, sid);
  return d.allCourses?.length ? d.allCourses : (d.courses || []);
}
const student = () => user.role === 'student_helper';

/* ---------- ข้อมูล ---------- */

async function fetchMonth(ym, force = false, sid = sessionId) {
  const k = `${sid}|${ym}`;
  if (!cache[k] || force) cache[k] = student() ? await api.getWorkDays(ym, sid) : await api.getSchedule(ym, sid);
  return cache[k];
}
// เหตุการณ์ของช่วงวันที่ที่แสดง (สัปดาห์อาจคร่อม 2 เดือน)
function eventsOf(data) {
  return student()
    ? data.items.map((w) => ({ ...w, id: w.workId, date: w.workDate, kind: 'work' }))
    : data.periods.map((p) => ({ ...p, id: p.historyId }));
}
// courses = วิชาของผู้ใช้ (สรุป / สี) ; allCourses = ทุกวิชาที่เปิดในภาค ใช้ในตัวเลือกวิชาตอนเพิ่มคาบ
// (Lambda เก่าไม่ส่ง allCourses → ใช้ courses แทน)
let events = [], courses = [], allCourses = [], holidays = {};

async function load(force = false) {
  $('msg').innerHTML = '';
  $('cal').innerHTML = `<div class="cal-loading">${skeleton(['w40', '', '', 'lg', 'lg'])}<p class="loading-text">กำลังโหลดปฏิทิน…</p></div>`;
  try {
    const months = view === 'week' ? [...new Set(weekDays().map((d) => d.slice(0, 7)))] : [month];
    const list = await Promise.all(months.map((m) => fetchMonth(m, force)));
    events = list.flatMap(eventsOf);
    holidays = Object.assign({}, ...list.map(holidayMap));
    courses = list.find((d) => d.courses?.length)?.courses || (list.some((d) => d.allCourses) ? [] : courses);
    allCourses = list.find((d) => d.allCourses?.length)?.allCourses || courses;
    render();
  } catch (err) {
    $('cal').innerHTML = '';
    showErrorState($('cal'), 'โหลดปฏิทินไม่สำเร็จ', err, () => load(true));
  }
}

/* ---------- ช่วงวันที่ ---------- */

const mondayOf = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
function monthDays() {
  const first = parseMonth(month), start = mondayOf(first), out = [];
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  for (const d = new Date(start); d <= last || d.getDay() !== 1; d.setDate(d.getDate() + 1)) out.push(isoDate(d));
  return out;
}
function weekDays() {
  const out = [];
  for (let i = 0; i < 7; i++) { const d = new Date(weekStart); d.setDate(d.getDate() + i); out.push(isoDate(d)); }
  return out;
}

/* ---------- วาดปฏิทิน ---------- */

// สีประจำวิชาของ TA (หลายวิชา) ; อาจารย์ใช้สีตามประเภทคาบ
const courseIdx = (e) => Math.max(0, courses.findIndex((c) => sameOffering(c, e)));
const pickIdx = (e) => Math.max(0, allCourses.findIndex((c) => sameOffering(c, e)));
const shortName = (s) => String(s || '').replace(/^(ศ\.|รศ\.|ผศ\.|อ\.)?(ดร\.)?/, (m) => (m ? 'อ.' : '')).replace(/\s.*$/, '');

function evHtml(e) {
  const t = timeRange(e.startTime, e.endTime);
  const attrs = `type="button" data-id="${esc(e.id)}"`;
  if (e.kind === 'work') {
    return `<button ${attrs} class="ev"><b>${esc((e.courseName || 'งาน').split(' ')[0])}</b>${esc(t)} · ${num(e.hours)} ชม.</button>`;
  }
  if (e.kind === 'cancelled') {
    // FB-01: ชดเชยจากคาบที่งดได้เลย + บอกชั่วโมงที่ยังชดเชยได้
    const left = Number(e.remainingMakeupHours ?? 0);
    const mk = user.role !== 'instructor' || e.remainingMakeupHours == null ? ''
      : left > 0 ? `<a class="ev-link" href="#" data-makeup-for="${esc(e.id)}">+ สอนชดเชย (เหลือ ${num(left)} ชม.)</a>`
        : '<span class="ev-note">ชดเชยครบแล้ว</span>';
    return `<button ${attrs} class="ev off"><b>${esc(e.description ? 'งดการเรียนการสอน' : 'งดสอน')}</b>${esc(e.description || courseSec(e))}
      <span class="orig">${esc(courseSec(e))} ${esc(t)}</span>${mk}</button>`;
  }
  if (e.kind === 'makeup') {
    const of = e.cancelledStartTime ? `<span class="ev-note">ชดเชยคาบ ${esc(thDate(String(e.cancelledStartTime).slice(0, 10), false))}</span>` : '';
    return `<button ${attrs} class="ev makeup"><b>สอนชดเชย ${esc(courseShort(e))}</b>${esc(t)}${e.room ? ` · ${esc(e.room)}` : ''}${of}
      <a class="ev-link" href="makeup.html?month=${esc(e.date.slice(0, 7))}&makeup=${esc(e.id)}">แบบฟอร์ม →</a></button>`;
  }
  const who = user.role === 'ta' && e.instructorName ? ` · ${shortName(e.instructorName)}` : (e.room ? ` · ${e.room}` : '');
  const color = user.role === 'ta' ? ` c${courseIdx(e) % 3}` : '';
  // FB-05: คาบตามตารางที่ตรงวันหยุด ไม่นับชั่วโมง
  const hol = e.kind === 'regular' && holidays[e.date];
  return `<button ${attrs} class="ev${color}${hol ? ' hol' : ''}"><b>${esc(courseSec(e))}</b>${esc(t)}${esc(who)}${e.kind === 'regular' && e.description ? `<span class="orig">${esc(e.description)}</span>` : ''}${hol ? '<span class="ev-note">วันหยุด · ไม่นับชั่วโมง</span>' : ''}</button>`;
}

// FB-05: ป้ายวันหยุด — หลายวันหยุดในวันเดียว (คั่นด้วย " / ") แยกบรรทัดละชื่อ แสดงเต็มไม่ตัด
const holHtml = (d) => (holidays[d]
  ? `<span class="cal-hol">${String(holidays[d]).split(/\s*\/\s*/).filter(Boolean).map((n) => `<span>${esc(n)}</span>`).join('')}</span>` : '');

function render() {
  $('title').textContent = view === 'month' ? thMonthLong(month) : weekTitle();
  const days = view === 'month' ? monthDays() : weekDays();
  const byDay = {};
  events.forEach((e) => (byDay[e.date] ||= []).push(e));
  const today = todayIso();

  {
    const head = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'].map((d) => `<div class="cal-dow">${d}</div>`).join('');
    const cells = days.map((d) => {
      const out = view === 'month' && d.slice(0, 7) !== month;
      return `<div class="cal-cell${out ? ' out' : ''}${d === today ? ' today' : ''}${holidays[d] ? ' holiday' : ''}" data-date="${d}">
        <span class="cal-num">${parseDay(d).getDate()}</span>${holHtml(d)}
        ${(byDay[d] || []).map(evHtml).join('')}
      </div>`;
    }).join('');
    // มือถือ: รายการรายวันเฉพาะวันที่มีคาบ (และวันนี้)
    const listDays = days.filter((d) => (view === 'week' || d.slice(0, 7) === month) && (byDay[d] || d === today || holidays[d]));
    const list = listDays.map((d) => `<li class="cal-day${d === today ? ' today' : ''}${holidays[d] ? ' holiday' : ''}" data-date="${d}">
        <div class="cal-day-h"><b>${esc(thDate(d))}</b>${d === today ? '<span class="tag">วันนี้</span>' : ''}${holHtml(d)}</div>
        ${(byDay[d] || []).map(evHtml).join('') || '<p class="cal-none">ยังไม่มีรายการ</p>'}
        <button type="button" class="cal-add" data-add="${d}">+ เพิ่มในวันนี้</button>
      </li>`).join('') || `<li class="cal-none">เดือนนี้ยังไม่มีรายการ</li>`;
    // ยังไม่มีคาบ: แสดงคำแนะนำเหนือปฏิทิน แต่ยังวาดตารางเดือนเพื่อให้เห็นวันหยุด
    const hint = !events.length && !courses.length ? emptyHint() : '';
    $('cal').innerHTML = `${hint}<div class="cal-grid ${view}">${head}${cells}</div><ul class="cal-list">${list}</ul>`;
  }
  renderSide();
}

function weekTitle() {
  const d = weekDays();
  const a = parseDay(d[0]), b = parseDay(d[6]);
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${TH_MONTH[b.getMonth()]} ${be(b.getFullYear())}`
    : `${a.getDate()} ${TH_MON[a.getMonth()]} – ${b.getDate()} ${TH_MON[b.getMonth()]} ${be(b.getFullYear())}`;
}

// ST2 — ยังไม่มีคาบ (และไม่รู้รายวิชา): บอกให้เพิ่มคาบแรกแล้วติ๊กทุกสัปดาห์
function emptyHint() {
  const what = student() ? 'วันทำงาน' : 'คาบสอน';
  const tip = student() ? 'เพิ่มวันทำงานหรือลงเวลาวันนี้ ระบบจะรวมชั่วโมงให้ตอนสร้างคำขอ'
    : 'เพิ่มคาบแรกของแต่ละวิชาแล้วติ๊ก “ใช้กับทุกสัปดาห์ถัดไปในภาค” ระบบจะสร้างคาบรายสัปดาห์ให้ทั้งภาค';
  return `<div class="cal-empty-hint"><b>ยังไม่มี${what}ในปฏิทิน</b> ${tip}</div>`;
}

/* ---------- กล่องด้านข้าง ---------- */

function usualSlot(c) {
  const wd = c.weekdays?.length ? c.weekdays : [...new Set(events.filter((e) => e.kind === 'regular' && sameOffering(e, c)).map((e) => parseDay(e.date).getDay()))];
  const any = events.find((e) => sameOffering(e, c) && e.kind !== 'cancelled');
  const t = c.startTime ? timeRange(c.startTime, c.endTime) : any ? timeRange(any.startTime, any.endTime) : '';
  return [wd.map((d) => TH_DAY[d]).join('/'), t].filter(Boolean).join(' ');
}

function renderSide() {
  // สรุปเฉพาะเดือนที่แสดง (คาบที่ไม่ใช่งดสอน)
  const ym = view === 'month' ? month : weekDays()[3].slice(0, 7);
  const inMonth = (cache[cacheKey(ym)] ? eventsOf(cache[cacheKey(ym)]) : events).filter((e) => e.date.startsWith(ym) && countsHours(e, holidays));
  const sumOf = (c) => {
    const list = inMonth.filter((e) => sameOffering(e, c));
    return { n: list.length, h: sumHours(list.map((e) => ({ hours: e.hours ?? hoursBetween(e.startTime, e.endTime) }))) };
  };
  const unit = student() ? 'วัน' : 'คาบ';
  const rows = courses.map((c) => {
    const s = sumOf(c);
    const sub = student()
      ? [usualSlot(c), c.instructorName ? `ผู้ดูแล ${c.instructorName}` : ''].filter(Boolean).join(' · ')
      : [c.section ? `sec ${c.section}` : '', user.role === 'ta' ? shortName(c.instructorName) : TYPE_TH[c.type]?.replace('ภาค', ''), usualSlot(c)].filter(Boolean).join(' · ');
    return `<li><b>${esc(student() ? c.courseName : user.role === 'ta' ? courseShort(c) : courseFull(c))}</b>
      <small>${esc(sub)}</small><span class="tag">${s.n} ${unit} · ${num(s.h)} ชม.</span></li>`;
  }).join('');
  const nCourses = courses.length;
  // FB-03: รวมทุกวิชาของเดือนที่แสดง + ยอดเบิกโดยประมาณ (นศ.ช่วยงานคิดต่อวันไม่เกิน maxAmountPerDay)
  const r = rateOf(rates, user.role);
  const all = inMonth.filter((e) => courses.some((c) => sameOffering(e, c)));
  const hOf = (e) => Number(e.hours ?? hoursBetween(e.startTime, e.endTime));
  const amount = all.reduce((t, e) => t + Math.min(hOf(e) * (r.ratePerHour || 0), r.maxAmountPerDay || Infinity), 0);
  const total = nCourses > 1 ? `<div class="side-total"><span>รวมทุกวิชา</span>
      <b>${all.length} ${unit} · ${num(sumHours(all.map((e) => ({ hours: hOf(e) }))))} ชม.</b>
      ${r.ratePerHour ? `<small>ยอดเบิกโดยประมาณ ${num(amount)} บาท</small>` : ''}</div>` : '';
  const summary = `<section class="card side-sum">
    <h3>สรุปเดือนนี้${user.role === 'ta' && nCourses > 1 ? ` (${nCourses} วิชา)` : ''}</h3>
    ${student() ? '' : '<p class="muted">ข้อมูลที่จะใช้ autofill คำขอ</p>'}
    <ul class="side-courses">${rows || '<li><small>ยังไม่มีรายวิชา</small></li>'}</ul>
    ${total}
    <a class="btn block" href="form.html?month=${esc(ym)}">สร้างคำขอจากเดือนนี้</a>
    ${user.role === 'ta' ? '<p class="muted center">ระบบสร้างให้ 1 ใบต่อวิชา</p>' : ''}
    ${student() ? '<p class="muted center">ระบบสร้างให้ 1 ใบต่องาน</p>' : ''}
  </section>`;

  let extra = '';
  if (user.role === 'instructor') {
    extra = `<ul class="cal-key">
      <li><i class="k reg"></i>คาบตามตาราง</li><li><i class="k mk"></i>สอนชดเชย / เพิ่มเอง</li><li><i class="k off"></i>วันหยุด / งดสอน (ไม่นับ)</li></ul>`;
  } else if (student()) {
    extra = clockCard();
  }
  $('side').innerHTML = summary + extra;
  if (student()) bindClock();

  // ป้ายสีวิชาของ TA บนหัวหน้า
  $('legend').hidden = user.role !== 'ta' || !courses.length;
  $('legend').innerHTML = courses.map((c, i) => `<span><i class="k c${i % 3}"></i>${esc(courseShort(c))}</span>`).join('');
}

/* ---------- ลงเวลาวันนี้ (S2) ---------- */

function clockCard() {
  const today = todayIso();
  const w = events.find((e) => e.date === today);
  const c = courses[0] || allCourses[0] || {};
  const r = rateOf(rates, 'student_helper');
  return `<section class="card clock">
    <h3>ลงเวลาวันนี้</h3>
    <p class="muted">${esc(thDate(today))}</p>
    <div class="clock-row">
      <div class="field"><label for="cIn">เข้า</label><input type="time" id="cIn" value="${esc(w?.startTime || c.startTime || '')}"></div>
      <div class="field"><label for="cOut">ออก</label><input type="time" id="cOut" value="${esc(w?.endTime || c.endTime || '')}"></div>
    </div>
    <button type="button" class="btn block" id="cSave">${w ? 'แก้เวลาวันนี้' : 'บันทึกเวลา'}</button>
    ${r.ratePerHour ? `<p class="muted">คิดชั่วโมงละ ${num(r.ratePerHour)} บาท${r.maxAmountPerDay ? ` ไม่เกิน ${num(r.maxAmountPerDay)} บาท/วัน` : ''}</p>` : ''}
  </section>`;
}

function bindClock() {
  $('cSave')?.addEventListener('click', async () => {
    const today = todayIso();
    const w = events.find((e) => e.date === today);
    const c = courses[0] || allCourses[0];
    const body = { offeringId: w?.offeringId ?? c?.offeringId, workDate: today, startTime: $('cIn').value, endTime: $('cOut').value, Remark: w?.Remark || '' };
    if (!body.startTime || !body.endTime || hoursBetween(body.startTime, body.endTime) <= 0) { toast('กรุณาใส่เวลาเข้าและออกให้ถูกต้อง', true); return; }
    $('cSave').disabled = true;
    try {
      if (w) await api.updateWorkDay(w.id, body); else await api.createWorkDay(body);
      toast(`บันทึกเวลา ${timeRange(body.startTime, body.endTime)} แล้ว`);
      await load(true);
    } catch (err) { toast(errorText(err), true); $('cSave').disabled = false; }
  });
}

/* ---------- Modal เพิ่ม / แก้ไข ---------- */

// วันสุดท้ายของภาคโดยประมาณ (DB ไม่มีวันเริ่ม/จบภาค ผู้ใช้แก้ได้): ภาค 1 = 15 ธ.ค., ภาค 2 = 15 พ.ค., ฤดูร้อน = 31 ก.ค.
function termEndGuess() {
  const y = (period?.academicYear || be(new Date().getFullYear())) - 543;
  return { 1: `${y}-12-15`, 2: `${y + 1}-05-15`, 3: `${y + 1}-07-31` }[period?.semester || 1];
}

const radio = (name, value, label, checked) => `<label class="opt"><input type="radio" name="${name}" value="${value}"${checked ? ' checked' : ''}> ${esc(label)}</label>`;

function periodForm(e, date, preset) {
  const isNew = !e;
  // เพิ่มคาบใหม่ = ตามตาราง ; สอนชดเชย เฉพาะเมื่อกด "+ สอนชดเชย" จากคาบงดสอน
  const kind = e?.kind || (preset?.cancelled ? 'makeup' : 'regular');
  // TA ไม่มีการสอนชดเชย (สัมภาษณ์เจ้าหน้าที่ 9 ต.ค.) → ซ่อนตัวเลือก เว้นแต่คาบเดิมเป็นสอนชดเชยอยู่แล้ว
  const canMakeup = user.role !== 'ta' || kind === 'makeup';
  const ci = e ? pickIdx(e) : preset?.cancelled ? pickIdx(preset.cancelled) : 0;
  const c = pickCourses[ci] || {};
  return `<div class="form-2">
    ${sessionField(sessionId, !isNew)}
    <div class="field"><label for="fCourse">วิชา</label>
      <select id="fCourse">${courseOptions(pickCourses, ci, periodLabel)}</select></div>
    <div class="field sys"><label for="fSec">Section</label><input id="fSec" value="${esc(c.section || '-')}" readonly></div>
    <div class="field"><label for="fRoom">ห้อง</label><input id="fRoom" value="${esc(e?.room ?? c.room ?? '')}" maxlength="50"></div>
    <div class="field"><label for="fDate">วันที่</label><input type="date" id="fDate" value="${esc(e?.date || date || todayIso())}" required>
      <span class="hint warn-text" id="fDateHol" role="status" hidden></span></div>
    <div class="field"><span class="lbl">เวลา</span>
      <div class="time2"><input type="time" id="fStart" aria-label="เวลาเริ่ม" value="${esc(e?.startTime || c.startTime || '09:00')}"><span>–</span><input type="time" id="fEnd" aria-label="เวลาสิ้นสุด" value="${esc(e?.endTime || c.endTime || '12:00')}"></div>
      <span class="hint" id="fHours"></span><span class="hint warn-text" id="fOverlap" role="status" hidden></span></div>
    <div class="field full"><span class="lbl">ประเภทคาบ</span>
      <div class="opts">${radio('fKind', 'regular', 'ตามตาราง', kind === 'regular')}${canMakeup ? radio('fKind', 'makeup', 'สอนชดเชย', kind === 'makeup') : ''}${radio('fKind', 'cancelled', 'งดสอน (ไม่นับชั่วโมง)', kind === 'cancelled')}</div>
      ${e?.kind === 'cancelled' ? `<span class="hint">คาบงดสอนแก้วิชา วัน และเวลาไม่ได้ — ถ้าสอนตามปกติ ให้เลือก “ตามตาราง” เพื่อยกเลิกการงด${Number(e.makeupHours) > 0 ? ` (ชดเชยไปแล้ว ${num(e.makeupHours)} ชม. ต้องลบคาบชดเชยก่อนจึงยกเลิกการงดได้)` : ''}</span>` : ''}</div>
    <div class="field full" id="fMakeupWrap" hidden><label for="fCancelled">ชดเชยคาบที่งดสอน</label>
      <select id="fCancelled"><option value="">กำลังโหลด…</option></select>
      <span class="hint" id="fCancelledHint"></span></div>
    ${isNew ? `<div class="field full repeat">
      <label class="check"><input type="checkbox" id="fRepeat"> ใช้กับคาบนี้และทุกสัปดาห์ถัดไปในภาค</label>
      <div class="repeat-until" hidden><label for="fUntil">ถึงวันที่</label><input type="date" id="fUntil" value="${esc(termEndGuess())}">
        <span class="hint">ระบบสร้างคาบวันและเวลาเดียวกันทุก 7 วันจนถึงวันนี้</span></div></div>` : ''}
  </div>`;
}

function workForm(e, date) {
  const ci = e ? pickIdx(e) : 0;
  const c = pickCourses[ci] || {};
  return `<div class="form-2">
    ${sessionField(sessionId, !!e)}
    <div class="field"><label for="fCourse">งาน</label>
      <select id="fCourse">${courseOptions(pickCourses, ci, workLabel)}</select></div>
    <div class="field"><label for="fDate">วันที่</label><input type="date" id="fDate" value="${esc(e?.date || date || todayIso())}"></div>
    <div class="field"><span class="lbl">เวลาเข้า – ออก</span>
      <div class="time2"><input type="time" id="fStart" aria-label="เวลาเข้า" value="${esc(e?.startTime || c.startTime || '13:00')}"><span>–</span><input type="time" id="fEnd" aria-label="เวลาออก" value="${esc(e?.endTime || c.endTime || '17:00')}"></div>
      <span class="hint" id="fHours"></span><span class="hint warn-text" id="fOverlap" role="status" hidden></span></div>
    <div class="field full"><label for="fDesc">หมายเหตุ (พิมพ์ลงแบบฟอร์ม ไม่เกิน 50 ตัวอักษร)</label>
      <input id="fDesc" maxlength="50" value="${esc(e?.Remark || '')}"></div>
  </div>`;
}

// FB-05: ชื่อวันหยุดของวันที่ (เดือนอื่นอ่านจาก GET /schedule ของเดือนนั้น) ; ไม่ใช่วันหยุด = ''
async function holidayOf(date) {
  if (!date) return '';
  if (holidays[date]) return holidays[date];
  try { return holidayMap(await fetchMonth(date.slice(0, 7)))[date] || ''; } catch { return ''; }
}
// กดวันหยุดในปฏิทิน → บอกว่าเป็นวันหยุดอะไร และเพิ่มคาบในวันนี้ไม่ได้
function showHoliday(date) {
  openModal({ eyebrow: `วันหยุด · ${thDateLong(date)}`, title: holidays[date],
    lead: 'วันหยุดนักขัตฤกษ์ — เพิ่มคาบสอนหรือสอนชดเชยในวันนี้ไม่ได้', okText: 'ตกลง', noCancel: true });
}

// FB-01: คาบงดสอนของวิชานี้ (ภาคเดียวกัน ย้อน 3 เดือนถึงเดือนถัดไปจากวันที่เลือก) ที่ยังชดเชยได้
// ชั่วโมงที่เหลือ = remainingMakeupHours จาก GET /schedule (แก้คาบชดเชยเดิม → บวกชั่วโมงของคาบนั้นคืน)
async function cancelledOptions(sid, course, date, current) {
  const ym = (date || todayIso()).slice(0, 7);
  const lists = await Promise.all([-3, -2, -1, 0, 1].map((n) => fetchMonth(addMonths(ym, n), false, sid).catch(() => null)));
  const own = current?.kind === 'makeup' ? current.cancelledHistoryId : null;
  const seen = new Set();
  return lists.filter(Boolean).flatMap((d) => d.periods || [])
    .filter((p) => p.kind === 'cancelled' && sameOffering(p, course) && !seen.has(p.historyId) && seen.add(p.historyId))
    .map((p) => {
      const back = String(p.historyId) === String(own) ? hoursBetween(current.startTime, current.endTime) : 0;
      const left = Math.round((Number(p.remainingMakeupHours ?? hoursBetween(p.startTime, p.endTime)) + back) * 100) / 100;
      return { id: p.historyId, left, label: `${thDate(p.date)} ${timeRange(p.startTime, p.endTime)} · เหลือชดเชย ${num(left)} ชม.` };
    })
    .filter((o) => o.left > 0 || String(o.id) === String(own))
    .sort((a, b) => a.label.localeCompare(b.label));
}
// ข้อความจาก Lambda บางข้อมีชื่อ field / historyId → แปลงให้ผู้ใช้อ่านเข้าใจ
const friendlyError = (err) => errorText(err).replace(/\s*\(?historyId \d+\)?/g, '').replace(/cancelledHistoryId/g, 'คาบที่งดสอน');

// FB-02: หาคาบ/วันทำงานอื่นของผู้ใช้ที่เวลาทับกัน (ทุกภาค เดือนเดียวกัน ไม่นับคาบงดสอนและรายการที่กำลังแก้)
async function findOverlap(date, start, end, exceptId) {
  if (!date || hoursBetween(start, end) <= 0) return null;
  const ym = date.slice(0, 7);
  const lists = await Promise.all(SESSIONS.map((s) => fetchMonth(ym, false, s.id).catch(() => null)));
  return lists.filter(Boolean).flatMap(eventsOf).find((x) => x.date === date && x.kind !== 'cancelled' &&
    String(x.id) !== String(exceptId ?? '') && hhmm(x.startTime) < hhmm(end) && hhmm(start) < hhmm(x.endTime)) || null;
}

let savedSession = null;
async function openEditor(e, date, preset) {
  savedSession = null;
  const isNew = !e;
  // เพิ่มใหม่: ภาคที่แสดงอยู่ไม่มีวิชาก็เปิดได้ เลือกภาคอื่นในหน้าต่าง ; แก้ไข: ภาคเดิมของคาบ (ล็อกไว้)
  if (!isNew && !allCourses.length) { toast('ยังไม่พบรายวิชาของภาคนี้ กรุณาติดต่อเจ้าหน้าที่', true); return; }
  pickCourses = allCourses;
  const c0 = e || pickCourses[0] || {};
  let mkOpts = [], skippedHol = [];
  const what = student() ? 'วันทำงาน' : 'คาบสอน';
  const res = await openModal({
    wide: true,
    eyebrow: `${isNew ? 'เพิ่ม' : 'แก้ไข'}${what}`,
    title: `${student() ? (c0.courseId || c0.courseName ? courseShort(c0) : 'งาน') : courseShort(preset?.cancelled || c0)} · ${thDateLong(e?.date || date || todayIso())}`,
    body: student() ? workForm(e, date) : periodForm(e, date, preset),
    okText: 'บันทึก',
    extra: isNew ? null : { text: student() ? 'ลบวันนี้' : 'ลบคาบนี้' },
    onOpen: (el) => {
      const q = (s) => el.querySelector(s);
      const hours = () => { const h = hoursBetween(q('#fStart').value, q('#fEnd').value); q('#fHours').textContent = h > 0 ? `ระบบคำนวณ ${num(h)} ชั่วโมง` : 'เวลาสิ้นสุดต้องหลังเวลาเริ่ม'; };
      ['#fStart', '#fEnd'].forEach((s) => q(s).addEventListener('input', hours));
      hours();
      // เตือน (ไม่บล็อก) เมื่อเวลาทับกับคาบอื่นในวันเดียวกัน
      let seq = 0;
      const overlap = async () => {
        const n = ++seq;
        const hit = await findOverlap(q('#fDate').value, q('#fStart').value, q('#fEnd').value, e?.id);
        if (n !== seq) return;
        q('#fOverlap').hidden = !hit;
        if (hit) q('#fOverlap').innerHTML = icon('warn') + esc(`เวลาชนกับ${student() ? (hit.courseName || 'งาน') : courseShort(hit)} ${timeRange(hit.startTime, hit.endTime)} ในวันเดียวกัน — ตรวจสอบก่อนบันทึก`);
      };
      ['#fDate', '#fStart', '#fEnd'].forEach((s) => q(s).addEventListener('change', overlap));
      overlap();
      // FB-05: วันที่เลือกเป็นวันหยุด → บอกชื่อวันหยุด (บันทึกไม่ได้ ยกเว้นงดสอน)
      if (q('#fDateHol')) {
        let hSeq = 0;
        const holHint = async () => {
          const n = ++hSeq, name = await holidayOf(q('#fDate').value);
          if (n !== hSeq) return;
          q('#fDateHol').hidden = !name;
          q('#fDateHol').textContent = name ? `วันหยุด: ${name} — เพิ่มคาบสอนหรือสอนชดเชยไม่ได้` : '';
        };
        q('#fDate').addEventListener('change', holHint);
        holHint();
      }
      const syncCourse = () => {
        const c = pickCourses[q('#fCourse').value] || {};
        if (q('#fSec')) q('#fSec').value = c.section || '-';
        if (q('#fRoom') && !q('#fRoom').value) q('#fRoom').value = c.room || '';
      };
      q('#fCourse').addEventListener('change', syncCourse);
      // เปลี่ยนภาค → โหลดรายวิชาของภาคนั้น (เดือนตามวันที่ที่เลือก)
      q('#fSession').addEventListener('change', async () => {
        const sel = q('#fCourse');
        sel.disabled = true;
        try {
          pickCourses = await sessionCourses(Number(q('#fSession').value), (q('#fDate').value || todayIso()).slice(0, 7));
        } catch (err) {
          pickCourses = [];
          toast(`โหลดรายวิชาไม่สำเร็จ: ${errorText(err)}`, true);
        }
        sel.innerHTML = courseOptions(pickCourses, 0, student() ? workLabel : periodLabel);
        sel.disabled = false;
        syncCourse();
        el.dispatchEvent(new Event('courses-loaded'));
      });
      q('#fRepeat')?.addEventListener('change', () => { q('.repeat-until').hidden = !q('#fRepeat').checked; });
      // "ทุกสัปดาห์" ใช้ได้เฉพาะคาบตามตาราง (งดสอน / ชดเชย เป็นรายคาบ)
      const syncRepeat = () => { if (q('.repeat')) q('.repeat').hidden = el.querySelector('input[name="fKind"]:checked')?.value !== 'regular'; };
      el.querySelectorAll('input[name="fKind"]').forEach((r) => r.addEventListener('change', syncRepeat));
      syncRepeat();
      // FB-01: คาบงดสอนเดิม → ล็อกวิชา / วัน / เวลา (Lambda ไม่ให้แก้)
      if (e?.kind === 'cancelled') ['#fCourse', '#fDate', '#fStart', '#fEnd'].forEach((s) => { q(s).disabled = true; });
      // FB-01: สอนชดเชย → เลือกคาบที่งดสอน
      const wrap = q('#fMakeupWrap');
      if (wrap) {
        let mkSeq = 0;
        const kindNow = () => el.querySelector('input[name="fKind"]:checked')?.value;
        const showLeft = () => {
          const o = mkOpts.find((x) => String(x.id) === q('#fCancelled').value);
          const h = hoursBetween(q('#fStart').value, q('#fEnd').value);
          const over = !!o && h > o.left;
          q('#fCancelledHint').innerHTML = over ? icon('warn') + esc(`ชดเชยได้อีก ${num(o.left)} ชม. แต่คาบนี้ ${num(h)} ชม.`) : esc(!mkOpts.length
            ? `ยังไม่มีคาบงดสอนของวิชานี้ที่ชดเชยได้ — คลิกคาบที่ไม่ได้สอนในปฏิทินแล้วเลือก “งดสอน” ก่อน`
            : !o ? 'เลือกคาบที่ไม่ได้สอน ชั่วโมงชดเชยรวมต้องไม่เกินชั่วโมงที่งด'
              : `ชดเชยได้อีก ${num(o.left)} ชม.`);
          q('#fCancelledHint').classList.toggle('warn-text', over);
        };
        const syncMakeup = async () => {
          wrap.hidden = kindNow() !== 'makeup';
          if (wrap.hidden) return;
          const n = ++mkSeq, sel = q('#fCancelled');
          const want = sel.value || preset?.cancelled?.id || e?.cancelledHistoryId;
          sel.disabled = true;
          const c = pickCourses[q('#fCourse').value];
          let list = [];
          try { list = c ? await cancelledOptions(Number(q('#fSession').value), c, q('#fDate').value, e) : []; } catch (err) { console.warn(err); }
          if (n !== mkSeq) return;
          mkOpts = list;
          sel.innerHTML = list.length
            ? '<option value="">— เลือกคาบที่งดสอน —</option>' + list.map((o) => `<option value="${esc(o.id)}"${String(o.id) === String(want) ? ' selected' : ''}>${esc(o.label)}</option>`).join('')
            : '<option value="">ไม่มีคาบงดสอนที่ชดเชยได้</option>';
          sel.disabled = !list.length;
          showLeft();
        };
        el.querySelectorAll('input[name="fKind"]').forEach((r) => r.addEventListener('change', syncMakeup));
        ['#fCourse', '#fDate'].forEach((s) => q(s).addEventListener('change', syncMakeup));
        q('#fCancelled').addEventListener('change', showLeft);
        ['#fStart', '#fEnd'].forEach((s) => q(s).addEventListener('input', showLeft));
        el.addEventListener('courses-loaded', syncMakeup);
        syncMakeup();
      }
    },
    onOk: async (el) => {
      const q = (s) => el.querySelector(s);
      const c = pickCourses[q('#fCourse').value];
      if (!c) throw new Error('กรุณาเลือกวิชา');
      savedSession = Number(q('#fSession').value);
      const d = q('#fDate').value, a = q('#fStart').value, b = q('#fEnd').value;
      if (!d) throw new Error('กรุณาเลือกวันที่');
      if (hoursBetween(a, b) <= 0) throw new Error('เวลาสิ้นสุดต้องหลังเวลาเริ่ม');
      if (student()) {
        const body = { offeringId: c.offeringId, workDate: d, startTime: a, endTime: b, Remark: q('#fDesc').value.trim() };
        try { if (isNew) await api.createWorkDay(body); else await api.updateWorkDay(e.id, body); } catch (err) { throw new Error(errorText(err)); }
      } else {
        // ตรงกับคอลัมน์ของ teaching_histories: ประเภทคาบ (regular / cancelled / makeup) เก็บในคอลัมน์ description
        const body = {
          courseId: c.courseId,
          // session (โครงการ) ของวิชา จาก courses ใน GET /schedule — teaching_histories.sessionId บังคับมีค่า
          ...(c.sessionId != null ? { sessionId: c.sessionId } : e?.sessionId != null ? { sessionId: e.sessionId } : {}),
          startTime: `${d}T${a}:00`,
          endTime: `${d}T${b}:00`,
          room: q('#fRoom').value.trim(),
          description: el.querySelector('input[name="fKind"]:checked').value
        };
        // FB-05: ไม่ให้เพิ่ม / ย้ายคาบไปวันหยุด ตรงกับ postSchedule / putSchedule (คาบที่ตรงวันหยุดอยู่แล้ว ยังแก้หรือตั้งเป็นงดสอนได้)
        // "ทุกสัปดาห์" ไม่บล็อกถ้าวันแรกไม่ใช่วันหยุด — Lambda ข้ามสัปดาห์ที่ตรงวันหยุดให้
        if (isNew || d !== e.date) {
          const hol = await holidayOf(d);
          if (hol) throw new Error(`${thDate(d)} เป็นวันหยุด (${hol}) — เพิ่มคาบสอนหรือสอนชดเชยในวันหยุดไม่ได้`);
        }
        if (body.description === 'makeup') {
          const cid = q('#fCancelled')?.value;
          if (!cid) throw new Error(mkOpts.length ? 'กรุณาเลือกคาบที่งดสอนที่จะชดเชย' : 'ยังไม่มีคาบงดสอนของวิชานี้ — ตั้งคาบที่ไม่ได้สอนเป็น “งดสอน” ก่อนเพิ่มคาบชดเชย');
          const o = mkOpts.find((x) => String(x.id) === cid);
          if (o && hoursBetween(a, b) > o.left) throw new Error(`ชั่วโมงชดเชยเกินชั่วโมงที่งด — คาบนี้ชดเชยได้อีก ${num(o.left)} ชม.`);
          body.cancelledHistoryId = Number(cid);
        }
        if (isNew && body.description === 'regular' && q('#fRepeat')?.checked) {
          if (!q('#fUntil').value || q('#fUntil').value < d) throw new Error('วันที่สิ้นสุดต้องไม่ก่อนวันของคาบแรก');
          body.repeatUntil = q('#fUntil').value;
        }
        let res;
        try { if (isNew) res = await api.createSchedule(body); else await api.updateSchedule(e.id, body); } catch (err) { throw new Error(friendlyError(err)); }
        // FB-05: postSchedule ข้ามวันหยุดของ "ทุกสัปดาห์" ให้เอง และส่ง skippedHolidays [{ date, name }] กลับมา
        skippedHol = (res?.skippedHolidays || []).map((h) => String(h.date).slice(0, 10));
      }
    }
  });
  if (res === true) {
    toast(isNew ? `เพิ่ม${what}แล้ว${skippedHol.length ? ` · ข้ามวันหยุด ${skippedHol.map((x) => thDate(x, false)).join(', ')}` : ''}` : `บันทึก${what}แล้ว`);
    clearCache();
    // บันทึกในอีกภาค → สลับปฏิทินไปภาคนั้น ให้เห็นคาบที่เพิ่งบันทึก
    if (savedSession && savedSession !== sessionId) setSession(savedSession); else load(true);
  }
  if (res === 'extra') removeEvent(e);
}

async function removeEvent(e) {
  const what = student() ? 'วันทำงาน' : 'คาบ';
  const ok = await openModal({
    title: `ลบ${what}นี้?`,
    lead: `${student() ? e.courseName : courseSec(e)} · ${thDateLong(e.date)} ${timeRange(e.startTime, e.endTime)} — ถ้าต้องการไม่นับชั่วโมงแต่ยังเก็บไว้เป็นหลักฐาน ให้เลือก “งดสอน” แทน`,
    okText: 'ลบ',
    okClass: 'danger',
    onOk: async () => {
      try { if (student()) await api.deleteWorkDay(e.id); else await api.deleteSchedule(e.id); } catch (err) { throw new Error(errorText(err)); }
    }
  });
  if (ok) { toast(`ลบ${what}แล้ว`); clearCache(); load(true); }
}

const clearCache = () => Object.keys(cache).forEach((k) => delete cache[k]);

/* ---------- เริ่มหน้า ---------- */

function setView(v) {
  view = v;
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  if (v === 'week') {
    const t = new Date();
    weekStart = mondayOf(isoMonth(t) === month ? t : parseMonth(month));
  }
  load();
}

function setSession(id) {
  sessionId = id;
  localStorage.setItem(SESSION_KEY, String(id));
  document.querySelectorAll('[data-session]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.session) === id)));
  load();
}

function step(n) {
  if (view === 'month') month = addMonths(month, n);
  else { weekStart.setDate(weekStart.getDate() + 7 * n); month = isoDate(new Date(weekStart.getTime() + 3 * 86400000)).slice(0, 7); }
  history.replaceState(null, '', `?month=${month}`);
  load();
}

async function initCalendar() {
  user = await initPage();
  if (!user) return;
  const qm = new URLSearchParams(location.search).get('month');
  month = /^\d{4}-\d{2}$/.test(qm || '') ? qm : isoMonth(new Date());
  weekStart = mondayOf(new Date());

  const role = user.role;
  $('eyebrow').textContent = role === 'student_helper' ? 'ปฏิทินงาน' : `ปฏิทินคาบสอน (${role === 'ta' ? 'TA' : 'อาจารย์'})`;
  $('lead').textContent = { instructor: 'คลิกคาบเพื่อแก้ไข หรือคลิกช่องว่างเพื่อเพิ่มคาบสอน ส่วนสอนชดเชยให้กดจากคาบที่งดสอน', ta: 'คาบ Lab ดึงจากรายวิชาที่ได้รับมอบหมาย · คลิกช่องว่างเพื่อเพิ่มชั่วโมง', student_helper: 'บันทึกชั่วโมงทำงานรายวัน' }[role];
  $('btnAdd').textContent = { instructor: '+ เพิ่มคาบสอน', ta: '+ เพิ่มชั่วโมง', student_helper: '+ เพิ่มวันทำงาน' }[role];
  $('btnMakeup').hidden = role !== 'instructor';
  $('btnMakeup').href = `makeup.html?month=${month}`;

  if (!SESSIONS.some((x) => x.id === sessionId)) sessionId = SESSIONS[0].id;
  $('sessionSeg').innerHTML = SESSIONS.map((x) =>
    `<button type="button" data-session="${x.id}" aria-pressed="${x.id === sessionId}">${esc(x.label)}</button>`).join('');
  document.querySelectorAll('[data-session]').forEach((b) => b.addEventListener('click', () => setSession(Number(b.dataset.session))));
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  $('prev').addEventListener('click', () => step(-1));
  $('next').addEventListener('click', () => step(1));
  $('today').addEventListener('click', () => { month = isoMonth(new Date()); weekStart = mondayOf(new Date()); history.replaceState(null, '', `?month=${month}`); load(); });
  $('btnAdd').addEventListener('click', () => openEditor(null, null));

  // คลิกคาบ = แก้ไข ; คลิกช่องว่างของวัน / ปุ่ม + = เพิ่ม (ลิงก์ "แบบฟอร์ม →" ไปหน้าสอนชดเชย)
  $('cal').addEventListener('click', (ev) => {
    const mkf = ev.target.closest('[data-makeup-for]');
    if (mkf) {
      ev.preventDefault();
      const off = events.find((x) => String(x.id) === mkf.dataset.makeupFor);
      if (off) openEditor(null, null, { cancelled: off });
      return;
    }
    if (ev.target.closest('a')) return;
    const b = ev.target.closest('.ev');
    if (b) { const e = events.find((x) => String(x.id) === b.dataset.id); if (e) openEditor(e); return; }
    const add = ev.target.closest('[data-add]');
    const cell = !add && ev.target.closest('.cal-cell:not(.out)');
    const day = add?.dataset.add || cell?.dataset.date;
    if (!day) return;
    // FB-05: วันหยุด → บอกชื่อวันหยุดแทนการเปิดฟอร์มเพิ่มคาบ (นศ.ช่วยงานยังเพิ่มวันทำงานได้)
    if (holidays[day] && !student()) { showHoliday(day); return; }
    openEditor(null, day);
  });

  try { [period, rates] = await Promise.all([api.getCurrentPeriod(), api.getRates()]); } catch (err) { console.warn(err); }
  load();
}

document.addEventListener('DOMContentLoaded', initCalendar);
