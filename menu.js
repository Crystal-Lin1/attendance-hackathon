// Menu only appears if the script is bound to the sheet.
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('Room Forms')
      .addItem('1. Create + publish forms', 'createRoomForms')
      .addItem('2. Update club choices', 'updateClubChoices')
      .addItem('3. Make QR docs (individual + master)', 'makeQrDocs')
      .addItem('Refresh responses now', 'syncResponses')
      .addItem('Rebuild responses from all forms', 'rebuildResponses')
      .addItem('Turn on auto-refresh (every 5 min, 6 AM-7 PM)', 'enableAutoRefresh')
      .addToUi();
  } catch (e) {}
}