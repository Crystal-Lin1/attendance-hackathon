// After-school attendance: one Form per room. Setup and sheet layout: see README.

// Creates any missing room forms and publishes them all. Safe to re-run.
function createRoomForms() {
  const ss = getSS();
  const sheet = getConfiguredSheet(ss, 'ROOMS_TAB');
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const rows = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  const templateFile = DriveApp.getFileById(getScriptProperty('TEMPLATE_FORM_ID'));
  const titlePrefix = getScriptProperty('TITLE_PREFIX');

  rows.forEach((row, i) => {
    const room = String(row[0]).trim();
    if (!room) return;

    const r = i + 2;
    let form;

    if (row[2]) {
      form = FormApp.openByUrl(row[2]);
    } else {
      const title = `${titlePrefix} - Room ${room}`;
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

// Rebuilds RESPONSES_TAB from all room forms. Manual edits to that tab are lost.
function syncResponses() {
  const ss = getSS();
  const rooms = getConfiguredSheet(ss, 'ROOMS_TAB');
  const lastRow = rooms.getLastRow();
  if (lastRow < 2) return;
  const hour = Number(Utilities.formatDate(new Date(), 'America/New_York', 'H'));
  if (hour < 6 || hour >= 19) return; // saves daily trigger quota

  const COLUMNS = [
    'Timestamp',
    'Email Address',
    'Room Number',
    'Activity/Club',
  ];
  const norm = s => String(s).trim().toLowerCase();

  const list = rooms.getRange(2, 1, lastRow - 1, 3).getValues();
  const records = [];

  list.forEach(row => {
    const room = String(row[0]).trim();
    const editUrl = row[2];
    if (!room || !editUrl) return;

    FormApp.openByUrl(editUrl).getResponses().forEach(resp => {
      const answers = {};
      resp.getItemResponses().forEach(ir => {
        const val = ir.getResponse();
        answers[norm(ir.getItem().getTitle())] = Array.isArray(val) ? val.join(', ') : val;
      });

      const rec = COLUMNS.map(col => {
        if (col === 'Timestamp') return resp.getTimestamp();
        if (col === 'Room Number') return room;
        if (col === 'Email Address') {
          return resp.getRespondentEmail() || answers[norm(col)] || '';
        }
        if (col === 'Activity/Club') {
          const pick = String(answers[norm('Activity/Club')] || '');
          const other = String(answers[norm('If other, which club?')] || '');
          return pick.toLowerCase().startsWith('other') ? other : pick;
        }
        const v = answers[norm(col)];
        return v === undefined ? '' : v;
      });
      records.push(rec);
    });
  });

  records.sort((a, b) => a[0] - b[0]);

  const out = [COLUMNS].concat(records);
  const sheet = getOrCreateConfiguredSheet(ss, 'RESPONSES_TAB');
  sheet.clear();
  sheet.getRange(1, 1, out.length, COLUMNS.length).setValues(out);
  sheet.setFrozenRows(1);
}

// Run once to sync every 5 minutes. Safe to re-run.
function enableAutoRefresh() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'syncResponses')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncResponses').timeBased().everyMinutes(5).create();
}

// Sets each form's club choices from the Clubs tab. Re-run after editing it.
function updateClubChoices() {
  const ss = getSS();
  const clubsSheet = getConfiguredSheet(ss, 'CLUBS_TAB');
  const clubRows = clubsSheet.getRange(2, 1, clubsSheet.getLastRow() - 1, 2).getValues();

  const byRoom = {};
  clubRows.forEach(([room, club]) => {
    room = String(room).trim();
    club = String(club).trim();
    if (!room || !club) return;
    (byRoom[room] = byRoom[room] || []).push(club);
  });

  const rooms = getConfiguredSheet(ss, 'ROOMS_TAB');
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