function getScriptProperty(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value || !value.trim()) {
    throw new Error(`Missing required Script Property: ${name}`);
  }
  return value.trim();
}

function getConfiguredSheet(ss, propertyName) {
  const sheetName = getScriptProperty(propertyName);
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    throw new Error(`No sheet named "${sheetName}" (from Script Property "${propertyName}")`);
  }
  return sheet;
}

function getOrCreateConfiguredSheet(ss, propertyName) {
  const sheetName = getScriptProperty(propertyName);
  return ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
}

function getSS() {
  return SpreadsheetApp.openById(getScriptProperty('SPREADSHEET_ID'));
}
