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
  const ss = getSS();
  const responseSheet = getConfiguredSheet(ss, CONFIG.RESPONSES_TAB);
  const studentsSheet = findStudentRosterSheet_(ss);
  const responseValues = responseSheet.getDataRange().getValues();
  const studentValues = studentsSheet.getDataRange().getDisplayValues();

  if (responseValues.length < 1 || studentValues.length < 1) {
    throw new Error("The response or student roster tab is missing its header row.");
  }

  const responseColumns = getHeaderColumns_(
    responseValues[0],
    ["Timestamp", "Email Address", "Room Number", "Activity/Club"],
    responseSheet.getName()
  );
  const studentColumns = getHeaderColumns_(
    studentValues[0],
    ["LastName", "FirstName", "Student DOE Email"],
    studentsSheet.getName()
  );

  const studentsByEmail = new Map();
  studentValues.slice(1).forEach((row, index) => {
    if (row.every((value) => value === "" || value === null)) return;

    const email = normalizeEmail_(row[studentColumns["Student DOE Email"]]);
    if (!email) return;
    if (studentsByEmail.has(email)) {
      throw new Error(`The student roster has a duplicate email on row ${index + 2}.`);
    }

    const firstName = String(row[studentColumns.FirstName] || "").trim();
    const lastName = String(row[studentColumns.LastName] || "").trim();
    const name = [firstName, lastName].filter(Boolean).join(" ");
    if (!name) {
      throw new Error(`The student roster has no name on row ${index + 2}.`);
    }

    studentsByEmail.set(email, {
      id: `student-${index + 2}`,
      name,
    });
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

    const submittedAt = row[responseColumns.Timestamp];
    if (!(submittedAt instanceof Date) || isNaN(submittedAt.getTime())) {
      throw new Error(`Response row ${index + 2} has an invalid timestamp.`);
    }

    attendanceRows.push({
      studentId: student.id,
      room: String(row[responseColumns["Room Number"]] || "").trim(),
      activity:
        String(row[responseColumns["Activity/Club"]] || "").trim() ||
        "No activity selected",
      date: Utilities.formatDate(submittedAt, timezone, "yyyy-MM-dd"),
      timestamp: Utilities.formatDate(
        submittedAt,
        timezone,
        "yyyy-MM-dd'T'HH:mm:ss"
      ),
    });
  });

  return {
    students: Array.from(studentsByEmail.values()),
    attendanceRows,
    rejectedCount,
  };
}

function findStudentRosterSheet_(ss) {
  const requiredHeaders = ["lastname", "firstname", "student doe email"];
  const matches = ss.getSheets().filter((sheet) => {
    const lastColumn = sheet.getLastColumn();
    if (!lastColumn) return false;
    const headers = sheet
      .getRange(1, 1, 1, lastColumn)
      .getDisplayValues()[0]
      .map(normalizeHeader_);
    return requiredHeaders.every((header) => headers.includes(header));
  });

  if (matches.length !== 1) {
    throw new Error(
      matches.length
        ? "More than one tab matches the student roster headers."
        : 'Could not find a student roster tab with LastName, FirstName, and Student DOE Email headers.'
    );
  }
  return matches[0];
}

function getHeaderColumns_(headers, requiredNames, sheetName) {
  const normalizedHeaders = headers.map(normalizeHeader_);
  const columns = {};
  requiredNames.forEach((name) => {
    const index = normalizedHeaders.indexOf(normalizeHeader_(name));
    if (index < 0) {
      throw new Error(`The "${sheetName}" tab is missing the "${name}" column.`);
    }
    columns[name] = index;
  });
  return columns;
}

function normalizeHeader_(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeEmail_(value) {
  return String(value || "").trim().toLowerCase();
}
