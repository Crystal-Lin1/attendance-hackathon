// After-school attendance: one Form per room. Setup and sheet layout: see README.

const RESPONSE_SYNC_HEADERS = [
  'Timestamp',
  'Email Address',
  'Room Number',
  'Activity/Club',
  'Response ID',
];
const RESPONSE_SYNC_CURSOR_PREFIX = 'RESPONSE_SYNC_CURSOR_';
const AUTO_REFRESH_TRIGGER_PROPERTY = 'SYNC_RESPONSES_TRIGGER_REGISTERED';

// Creates any missing room forms and publishes them all. Safe to re-run.
function createRoomForms() {
  const ss = getSS();
  const sheet = getConfiguredSheet(ss, CONFIG.ROOMS_TAB);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const rows = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  const templateFile = DriveApp.getFileById(getScriptProperty('TEMPLATE_FORM_ID'));

  rows.forEach((row, i) => {
    const room = String(row[0]).trim();
    if (!room) return;

    const r = i + 2;
    let form;

    if (row[2]) {
      form = FormApp.openByUrl(row[2]);
    } else {
      const title = `${CONFIG.TITLE_PREFIX} - Room ${room}`;
      const copy = templateFile.makeCopy(title);
      form = FormApp.openById(copy.getId());

      sheet.getRange(r, 2, 1, 2).setValues([[
        form.getPublishedUrl(),
        form.getEditUrl()
      ]]);
    }

    try {
      // Checked first because not every form supports publish settings.
      if (typeof form.setPublished === 'function' && !form.isPublished()) {
        form.setPublished(true);
      }
      form.setAcceptingResponses(true);
    } catch (err) {
      Logger.log(`Room ${room}: could not publish - ${err.message}`);
    }

    // Save links as we go, so a later failure doesn't lose them.
    SpreadsheetApp.flush();
  });
}

// Syncs new responses from every room form. The first run imports the full history.
function syncResponses() {
  const hour = Number(Utilities.formatDate(new Date(), 'America/New_York', 'H'));
  if (hour < 6 || hour >= 19) return; // saves daily trigger quota

  runResponseSync_(false);
}

// Rebuilds RESPONSES_TAB from all room forms. Manual edits to that tab are lost.
function rebuildResponses() {
  runResponseSync_(true);
}

function runResponseSync_(rebuildAll) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = getSS();
    const rooms = getConfiguredSheet(ss, CONFIG.ROOMS_TAB);
    const lastRow = rooms.getLastRow();
    if (lastRow < 2) return;

    const list = rooms.getRange(2, 1, lastRow - 1, 3).getValues();
    const forms = list
      .map(row => ({
        room: String(row[0]).trim(),
        editUrl: row[2],
      }))
      .filter(entry => entry.room && entry.editUrl)
      .map(entry => ({
        room: entry.room,
        form: FormApp.openByUrl(entry.editUrl),
      }));

    const sheet = getOrCreateConfiguredSheet(ss, CONFIG.RESPONSES_TAB);
    const sheetLastRow = sheet.getLastRow();
    const header = sheetLastRow
      ? sheet.getRange(1, 1, 1, RESPONSE_SYNC_HEADERS.length).getValues()[0]
      : [];
    const hasExpectedHeader = RESPONSE_SYNC_HEADERS.every(
      (name, index) => header[index] === name
    );
    const shouldRebuild = rebuildAll || !hasExpectedHeader || sheetLastRow === 1;
    const norm = s => String(s).trim().toLowerCase();
    const properties = PropertiesService.getScriptProperties();
    const records = [];
    const cursorUpdates = {};

    if (shouldRebuild) {
      forms.forEach(({ room, form }) => {
        const responses = form.getResponses();
        responses.forEach(resp => records.push(responseToRow_(resp, room, form.getId(), norm)));
        cursorUpdates[RESPONSE_SYNC_CURSOR_PREFIX + form.getId()] =
          String(latestResponseTimestamp_(responses));
      });

      records.sort((a, b) => a[0] - b[0]);
      writeResponseRows_(sheet, records, true);

      Object.keys(properties.getProperties()).forEach(key => {
        if (key.startsWith(RESPONSE_SYNC_CURSOR_PREFIX)) {
          properties.deleteProperty(key);
        }
      });
      properties.setProperties(cursorUpdates);
      return;
    }

    const existingIds = new Set();
    if (sheetLastRow > 1) {
      sheet.getRange(2, RESPONSE_SYNC_HEADERS.length, sheetLastRow - 1, 1)
        .getValues()
        .forEach(([id]) => {
          if (id) existingIds.add(String(id));
        });
    }

    forms.forEach(({ room, form }) => {
      const cursorKey = RESPONSE_SYNC_CURSOR_PREFIX + form.getId();
      const savedCursor = properties.getProperty(cursorKey);
      let responses;
      if (savedCursor === null) {
        // A newly added form needs a one-time history import.
        responses = form.getResponses();
      } else {
        const cursor = Number(savedCursor);
        if (!Number.isFinite(cursor) || cursor < 0) {
          throw new Error(`Invalid response sync cursor for form ${form.getId()}`);
        }
        responses = form.getResponses(new Date(Math.max(0, cursor - 1000)));
      }

      let latestTimestamp = savedCursor === null ? 0 : Number(savedCursor);
      responses.forEach(resp => {
        const row = responseToRow_(resp, room, form.getId(), norm);
        const responseId = String(row[RESPONSE_SYNC_HEADERS.length - 1]);
        latestTimestamp = Math.max(latestTimestamp, row[0].getTime());
        if (existingIds.has(responseId)) return;
        existingIds.add(responseId);
        records.push(row);
      });
      cursorUpdates[cursorKey] = String(latestTimestamp);
    });

    records.sort((a, b) => a[0] - b[0]);
    writeResponseRows_(sheet, records, false);
    properties.setProperties(cursorUpdates);
  } finally {
    lock.releaseLock();
  }
}

function responseToRow_(resp, room, formId, norm) {
  const answers = {};
  resp.getItemResponses().forEach(ir => {
    const val = ir.getResponse();
    answers[norm(ir.getItem().getTitle())] = Array.isArray(val) ? val.join(', ') : val;
  });

  const pick = String(answers[norm('Activity/Club')] || '');
  const other = String(answers[norm('If other, which club?')] || '');
  return [
    resp.getTimestamp(),
    resp.getRespondentEmail() || answers[norm('Email Address')] || '',
    room,
    pick.toLowerCase().startsWith('other') ? other : pick,
    `${formId}:${resp.getId()}`,
  ];
}

function latestResponseTimestamp_(responses) {
  return responses.reduce(
    (latest, resp) => Math.max(latest, resp.getTimestamp().getTime()),
    0
  );
}

function writeResponseRows_(sheet, records, replace) {
  if (replace) {
    sheet.clear();
    sheet.getRange(1, 1, 1, RESPONSE_SYNC_HEADERS.length)
      .setValues([RESPONSE_SYNC_HEADERS]);
  }
  if (records.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, records.length, RESPONSE_SYNC_HEADERS.length)
      .setValues(records);
  }
  sheet.setFrozenRows(1);
  sheet.hideColumns(RESPONSE_SYNC_HEADERS.length);
}

// Creates one project-wide sync trigger. Only one account should own the trigger.
function enableAutoRefresh() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const properties = PropertiesService.getScriptProperties();
    if (properties.getProperty(AUTO_REFRESH_TRIGGER_PROPERTY) === 'true') {
      Logger.log('Auto-refresh is already registered for this project; no trigger created.');
      return;
    }

    const alreadyExists = ScriptApp.getProjectTriggers()
      .some(t => t.getHandlerFunction() === 'syncResponses');
    if (alreadyExists) {
      properties.setProperty(AUTO_REFRESH_TRIGGER_PROPERTY, 'true');
      Logger.log('This account already has an auto-refresh trigger; no trigger created.');
      return;
    }

    ScriptApp.newTrigger('syncResponses').timeBased().everyMinutes(5).create();
    properties.setProperty(AUTO_REFRESH_TRIGGER_PROPERTY, 'true');
  } finally {
    lock.releaseLock();
  }
}

// Sets each form's club choices from the Clubs tab. Re-run after editing it.
function updateClubChoices() {
  const ss = getSS();
  const clubsSheet = getConfiguredSheet(ss, CONFIG.CLUBS_TAB);
  const clubRows = clubsSheet.getRange(2, 1, clubsSheet.getLastRow() - 1, 2).getValues();

  const byRoom = {};
  clubRows.forEach(([room, club]) => {
    room = String(room).trim();
    club = String(club).trim();
    if (!room || !club) return;
    (byRoom[room] = byRoom[room] || []).push(club);
  });

  const rooms = getConfiguredSheet(ss, CONFIG.ROOMS_TAB);
  const lastRow = rooms.getLastRow();
  if (lastRow < 2) return;

  rooms.getRange(2, 1, lastRow - 1, 3).getValues().forEach(row => {
    const room = String(row[0]).trim();
    const editUrl = row[2];
    if (!room || !editUrl) return;

    const clubs = byRoom[room];
    if (!clubs || !clubs.length) {
      Logger.log(`Room ${room}: no clubs in Clubs tab, skipped`);
      return;
    }
    const choices = clubs.slice().sort((a, b) => a.localeCompare(b));

    const form = FormApp.openByUrl(editUrl);
    const items = form.getItems();
    const idx = items.findIndex(i =>
      i.getTitle().replace(/\s+/g, '').toLowerCase() === 'activity/club');

    if (idx < 0) {
      Logger.log(`Room ${room}: NO Activity/Club question. Found: ` +
        items.map(i => `"${i.getTitle()}" (${i.getType()})`).join(', '));
      return;
    }

    const type = items[idx].getType();
    let mc;
    if (type === FormApp.ItemType.MULTIPLE_CHOICE) {
      mc = items[idx].asMultipleChoiceItem();
    } else if (type === FormApp.ItemType.LIST) {
      // Replace the dropdown, keeping the question in the same position.
      form.deleteItem(idx);
      mc = form.addMultipleChoiceItem();
      mc.setTitle('Activity/Club');
      form.moveItem(form.getItems().length - 1, idx);
    } else {
      Logger.log(`Room ${room}: Activity/Club is type ${type}, not handled`);
      return;
    }

    mc.setChoiceValues(choices);
    mc.showOtherOption(true);
    mc.setRequired(true);
    Logger.log(`Room ${room}: updated (${choices.length} clubs, was ${type})`);
  });
}