/**
 * Google Apps Script — receives website enquiries from /api/enquiry and appends
 * them to the "Enquiries" tab of the spreadsheet this script is bound to.
 *
 * Setup (once):
 *  1. Open the Google Sheet → Extensions → Apps Script. Paste this file in, save.
 *  2. Optional but recommended: Project Settings → Script properties → add
 *     SHARED_SECRET = <a long random string>. Put the same value in the website's
 *     ENQUIRY_LEADS_SECRET env var so only the website can add rows.
 *  3. Deploy → New deployment → type "Web app".
 *       Execute as: Me      Who has access: Anyone
 *     Copy the Web app URL (ends in /exec) into ENQUIRY_LEADS_WEBHOOK_URL.
 *  4. After editing this script later: Deploy → Manage deployments → Edit →
 *     Version "New version" → Deploy (the URL stays the same).
 */

var SHEET_NAME = 'Enquiries';

var COLUMNS = [
  ['Submitted At', 'submittedAt'],
  ['Full Name', 'fullName'],
  ['Country Code', 'countryCode'],
  ['Mobile No.', 'mobile'],
  ['Email Id', 'email'],
  ['State', 'state'],
  ['City', 'city'],
  ['Course', 'course'],
  ['Agreed', 'agree'],
  ['Form Placement', 'placement'],
  ['Page URL', 'pageUrl'],
  ['Landing URL', 'landingUrl'],
  ['UTM Source', 'utmSource'],
  ['UTM Medium', 'utmMedium'],
  ['UTM Campaign', 'utmCampaign'],
  ['UTM Term', 'utmTerm'],
  ['UTM Content', 'utmContent'],
];

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    var secret = PropertiesService.getScriptProperties().getProperty('SHARED_SECRET');
    if (secret && data.secret !== secret) return json_({ ok: false, error: 'unauthorized' });

    lock.waitLock(20000);
    var sheet = getSheet_();
    var row = COLUMNS.map(function (c) {
      var v = data[c[1]];
      if (c[1] === 'submittedAt') return v ? new Date(v) : new Date();
      if (c[1] === 'agree') return v ? 'Yes' : 'No';
      if (c[1] === 'mobile' || c[1] === 'countryCode') return "'" + String(v || ''); // keep leading zeros / no sci-notation
      v = String(v == null ? '' : v);
      return /^[=+\-@]/.test(v) ? "'" + v : v; // block spreadsheet formula injection
    });
    sheet.appendRow(row);
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(COLUMNS.map(function (c) { return c[0]; }));
    sheet.getRange(1, 1, 1, COLUMNS.length).setFontWeight('bold').setBackground('#FF0000').setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
