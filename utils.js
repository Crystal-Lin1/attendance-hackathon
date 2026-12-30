function getScriptProperty(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value || !value.trim()) {
    throw new Error(`Missing required Script Property: ${name}`);
  }
  return value.trim();
}

function getConfiguredSheet(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    throw new Error(`No sheet named "${sheetName}" (check config.js)`);
  }
  return sheet;
}

function getOrCreateConfiguredSheet(ss, sheetName) {
  return ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
}

function getSS() {
  return SpreadsheetApp.openById(getScriptProperty('SPREADSHEET_ID'));
}
