// Opens the spreadsheet set in Script Properties. Requires the script be bound to the sheet (via Extensions > Apps Script)
function getSS() {
  return SpreadsheetApp.getActiveSpreadsheet();
}
