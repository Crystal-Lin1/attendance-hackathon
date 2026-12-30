// Makes a printable QR Doc per room plus a master Doc (link in G1). See README.
function makeQrDocs() {
  const ss = getSS();
  const sheet = getConfiguredSheet(ss, CONFIG.ROOMS_TAB);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const rows = sheet.getRange(2, 1, lastRow - 1, 4).getValues();

  // Reuse the master Doc if it can be opened, so its link stays the same.
  const props = PropertiesService.getScriptProperties();
  let master;
  const masterId = props.getProperty('MASTER_DOC_ID');
  if (masterId) {
    try { master = DocumentApp.openById(masterId); } catch (e) { master = null; }
  }
  if (!master) {
    master = DocumentApp.create('Room QR Codes - MASTER');
    props.setProperty('MASTER_DOC_ID', master.getId());
  }
  const masterBody = master.getBody();
  masterBody.clear();

  let masterCount = 0;

  rows.forEach((row, i) => {
    const room = String(row[0]).trim();
    const formUrl = String(row[1]).trim();
    const existingDoc = row[3];
    if (!room || !formUrl) return;

    const qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=600x600&margin=10&data='
      + encodeURIComponent(formUrl);
    const blob = UrlFetchApp.fetch(qrUrl).getBlob().setName('room-' + room + '.png');

    if (!existingDoc) {
      const doc = DocumentApp.create(`QR - Room ${room}`);
      addRoomPage(doc.getBody(), room, blob, false);
      removeLeadingBlank(doc.getBody());
      doc.saveAndClose();
      sheet.getRange(i + 2, 4).setValue(doc.getUrl());
      SpreadsheetApp.flush();
    }

    addRoomPage(masterBody, room, blob, masterCount > 0);
    masterCount++;
  });

  removeLeadingBlank(masterBody);
  master.saveAndClose();
  sheet.getRange(1, 6).setValue('Master QR Doc');
  sheet.getRange(1, 7).setValue(master.getUrl());
}

// Appends one room's page: title, QR image, caption.
function addRoomPage(body, room, blob, pageBreakFirst) {
  if (pageBreakFirst) body.appendPageBreak();

  const title = body.appendParagraph('Room ' + room);
  title.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  title.setFontSize(60);
  title.setBold(true);

  const imgPara = body.appendParagraph('');
  imgPara.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  const img = imgPara.appendInlineImage(blob);
  img.setWidth(380).setHeight(380);

  const caption = body.appendParagraph('Scan to fill out the form');
  caption.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  caption.setFontSize(20);
  caption.setBold(false);
}

// Removes the empty first paragraph left in a new or cleared Doc.
function removeLeadingBlank(body) {
  const first = body.getChild(0);
  if (first.getType() === DocumentApp.ElementType.PARAGRAPH &&
      first.asParagraph().getText() === '' &&
      body.getNumChildren() > 1) {
    body.removeChild(first);
  }
}