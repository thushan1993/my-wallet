/**
 * MY WALLET <-> Google Sheet sync.
 * Paste this whole file into your Google Sheet: Extensions > Apps Script.
 * 1. Change SECRET below to your own secret word.
 * 2. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 * 3. Copy the Web app URL into MY WALLET > Settings > Google Sheet sync.
 */
const SECRET = 'change-this-word';
const SHEET_NAME = '';   // leave empty to use the first tab
const HEAD = ['Date','Type','Amount','Currency','Account','To account','Category','Person','LKR received','Note','Interest','Installments','ID'];

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return SHEET_NAME ? ss.getSheetByName(SHEET_NAME) : ss.getSheets()[0];
}
function header_(s) {
  const lastCol = Math.max(s.getLastColumn(), 1);
  const h = s.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  if (!h[0]) { s.getRange(1, 1, 1, HEAD.length).setValues([HEAD]); return HEAD.slice(); }
  HEAD.forEach(k => { if (h.indexOf(k) < 0) { s.getRange(1, h.length + 1).setValue(k); h.push(k); } });
  return h;
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function doGet(e) {
  if ((e.parameter.key || '') !== SECRET) return json_({ error: 'bad key' });
  const s = sheet_(), h = header_(s), idc = h.indexOf('ID'), n = s.getLastRow();
  if (n < 2) return json_({ rows: [] });
  const tz = Session.getScriptTimeZone();
  const values = s.getRange(2, 1, n - 1, h.length).getValues();
  const rows = [];
  values.forEach((r, i) => {
    if (!r.some(x => x !== '' && x !== null)) return;
    if (!r[idc]) { r[idc] = Utilities.getUuid(); s.getRange(i + 2, idc + 1).setValue(r[idc]); }
    const o = {};
    h.forEach((k, j) => { let x = r[j]; if (x instanceof Date) x = Utilities.formatDate(x, tz, 'yyyy-MM-dd'); o[k] = x; });
    rows.push(o);
  });
  return json_({ rows });
}
function doPost(e) {
  const b = JSON.parse(e.postData.contents);
  if (b.key !== SECRET) return json_({ error: 'bad key' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const s = sheet_(), h = header_(s), idc = h.indexOf('ID'), en = b.entry || {};
    const find = id => {
      const n = s.getLastRow(); if (n < 2) return -1;
      const ids = s.getRange(2, idc + 1, n - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
      return -1;
    };
    const fill = old => h.map((k, j) => (k in en ? en[k] : (old ? old[j] : '')));
    if (b.action === 'add') {
      if (find(en.ID) < 0) s.appendRow(fill(null));
    } else if (b.action === 'update') {
      const r = find(en.ID);
      if (r > 0) { const old = s.getRange(r, 1, 1, h.length).getValues()[0]; s.getRange(r, 1, 1, h.length).setValues([fill(old)]); }
      else s.appendRow(fill(null));
    } else if (b.action === 'delete') {
      const r = find(b.id);
      if (r > 0) s.deleteRow(r);
    }
    return json_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}
