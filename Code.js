function myFunction() {
  
}

function doGet() {
  return HtmlService.createTemplateFromFile("index")
    .evaluate()
    .setTitle("Attendance Dashboard")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function getDashboardData() {
  const properties = PropertiesService.getScriptProperties();
  const spreadsheetId = properties.getProperty("SPREADSHEET_ID");
  if (!spreadsheetId) {
    throw new Error("Set the SPREADSHEET_ID script property before loading dashboard data.");
  }

  const responseSheetName =
    properties.getProperty("FORM_RESPONSES_SHEET_NAME") || "Form Responses 1";
  const studentsSheetName = properties.getProperty("STUDENTS_SHEET_NAME") || "Students";
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  const responseSheet = spreadsheet.getSheetByName(responseSheetName);
  const studentsSheet = spreadsheet.getSheetByName(studentsSheetName);
  if (!responseSheet) {
    throw new Error(`Could not find the "${responseSheetName}" response tab.`);
  }
  if (!studentsSheet) {
    throw new Error(`Could not find the "${studentsSheetName}" students tab.`);
  }

  const studentValues = studentsSheet.getDataRange().getDisplayValues();
  const responseValues = responseSheet.getDataRange().getValues();
  if (!studentValues.length || !responseValues.length) {
    throw new Error("The Students or Form Responses tab is missing its header row.");
  }

  const studentEmailColumn = getRequiredColumns_(
    studentValues[0],
    ["email"],
    studentsSheetName
  ).email;
  const studentIdColumn = studentValues[0].indexOf("id");
  const studentNameColumn = studentValues[0].indexOf("name");
  const studentOsisColumn = studentValues[0].indexOf("osis");
  const responseColumns = getRequiredColumns_(
    responseValues[0],
    ["Timestamp", "Email Address", "Activity/Club"],
    responseSheetName
  );
  const responseNameColumn = responseValues[0].indexOf("Name (First Name Last Name)");
  const responseOsisColumn = responseValues[0].indexOf("OSIS");

  const studentsByEmail = new Map();
  studentValues.slice(1).forEach((row) => {
    if (row.every((value) => value === "" || value === null)) return;

    const email = normalizeEmail_(row[studentEmailColumn]);
    if (!email) return;
    if (studentsByEmail.has(email)) {
      throw new Error(`The Students tab contains duplicate email "${email}".`);
    }

    const id = studentIdColumn < 0 ? "" : String(row[studentIdColumn] || "").trim();
    const name = studentNameColumn < 0 ? "" : String(row[studentNameColumn] || "").trim();
    const osis = studentOsisColumn < 0 ? "" : String(row[studentOsisColumn] || "").trim();
    const student = { id: id || email, name, email, osis };
    studentsByEmail.set(email, student);
  });

  const timezone = Session.getScriptTimeZone();
  const attendanceRows = [];
  let rejectedCount = 0;
  responseValues.slice(1).forEach((row, index) => {
    if (row.every((value) => value === "" || value === null)) return;

    const email = normalizeEmail_(row[responseColumns["Email Address"]]);
    const student = studentsByEmail.get(email);
    if (!student) {
      rejectedCount += 1;
      return;
    }

    const activity = String(row[responseColumns["Activity/Club"]] || "").trim();
    const responseName =
      responseNameColumn < 0 ? "" : String(row[responseNameColumn] || "").trim();
    const responseOsis =
      responseOsisColumn < 0 ? "" : String(row[responseOsisColumn] || "").trim();
    const submittedAt = row[responseColumns.Timestamp];
    if (!activity || !(submittedAt instanceof Date) || isNaN(submittedAt.getTime())) {
      throw new Error(`Form response row ${index + 2} has an invalid timestamp or activity.`);
    }
    if (!student.name) student.name = responseName;
    if (!student.osis) student.osis = responseOsis;
    if (!student.name) {
      throw new Error(`Form response row ${index + 2} has no student name in either sheet.`);
    }

    attendanceRows.push({
      studentId: student.id,
      activity,
      date: Utilities.formatDate(submittedAt, timezone, "yyyy-MM-dd"),
      timestamp: Utilities.formatDate(submittedAt, timezone, "yyyy-MM-dd'T'HH:mm:ss")
    });
  });

  return {
    students: Array.from(studentsByEmail.values()),
    attendanceRows,
    rejectedCount
  };
}

function getRequiredColumns_(headers, requiredNames, sheetName) {
  const columns = {};
  requiredNames.forEach((name) => {
    const index = headers.indexOf(name);
    if (index < 0) {
      throw new Error(`The "${sheetName}" tab is missing the "${name}" column.`);
    }
    columns[name] = index;
  });
  return columns;
}

function normalizeEmail_(value) {
  return String(value || "").trim().toLowerCase();
}
