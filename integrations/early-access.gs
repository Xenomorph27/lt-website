const LEAD_COLUMNS = ["Name", "Firm", "Role", "Team size", "Day-to-day challenge", "Email", "Phone or WhatsApp"];
const LEAD_FIELDS = ["name", "firm", "role", "teamSize", "challenge", "email", "phone"];
const MEETING_LABEL = "Preferred meeting time";

function doPost(event) {
  const result = (ok) => ContentService.createTextOutput(JSON.stringify({ ok }))
    .setMimeType(ContentService.MimeType.JSON);
  try {
    const properties = PropertiesService.getScriptProperties();
    const secret = properties.getProperty("EARLY_ACCESS_SECRET");
    const spreadsheetId = properties.getProperty("EARLY_ACCESS_SHEET_ID");
    if (!secret || !spreadsheetId || !event.postData || event.postData.length > 16384) return result(false);

    const { payload, signature } = JSON.parse(event.postData.contents);
    if (typeof payload !== "string" || !/^[0-9a-f]{64}$/.test(signature)) return result(false);
    const expected = Utilities.computeHmacSha256Signature(payload, secret, Utilities.Charset.UTF_8)
      .map((byte) => (byte & 255).toString(16).padStart(2, "0")).join("");
    let mismatch = 0;
    for (let index = 0; index < expected.length; index++) {
      mismatch |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
    }
    if (mismatch) return result(false);

    const { requestId, time, fields } = JSON.parse(payload);
    if (!/^[0-9a-f-]{36}$/i.test(requestId) || !Number.isFinite(time) || Math.abs(Date.now() - time) > 300000) {
      return result(false);
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      const workbook = SpreadsheetApp.openById(spreadsheetId);
      const sheet = workbook.getSheetByName("Early access") || workbook.insertSheet("Early access");
      const mailColumn = LEAD_COLUMNS.length + 4;
      const meetingColumn = mailColumn + 1;
      if (!sheet.getLastRow()) {
        sheet.appendRow(["Request ID", "Received", ...LEAD_COLUMNS, "Consent", "Email sent", MEETING_LABEL]);
        sheet.setFrozenRows(1);
      } else {
        const meetingHeader = sheet.getRange(1, meetingColumn);
        if (!meetingHeader.getValue()) meetingHeader.setValue(MEETING_LABEL);
      }

      let lead = sheet.getRange(1, 1, sheet.getLastRow(), 1).createTextFinder(requestId)
        .matchEntireCell(true).findNext();
      const values = LEAD_FIELDS.map((field) => fields[field] || "");
      const meetingTime = fields.meetingTime || "";
      if (!lead) {
        const safeValues = values.map((value) => value ? "'" + value : "");
        sheet.appendRow([requestId, new Date(time), ...safeValues, "Yes", "", meetingTime ? "'" + meetingTime : ""]);
        lead = sheet.getRange(sheet.getLastRow(), 1);
        SpreadsheetApp.flush();
      } else {
        const savedValues = sheet.getRange(lead.getRow(), 3, 1, LEAD_COLUMNS.length).getDisplayValues()[0];
        const savedMeetingTime = sheet.getRange(lead.getRow(), meetingColumn).getDisplayValue();
        if (savedValues.some((value, index) => value !== values[index]) || savedMeetingTime !== meetingTime) {
          return result(false);
        }
      }

      const mailStatus = sheet.getRange(lead.getRow(), mailColumn);
      if (!mailStatus.getValue()) {
        const lines = LEAD_COLUMNS.map((label, index) => values[index] && label + ": " + values[index]);
        if (meetingTime) lines.push(MEETING_LABEL + ": " + meetingTime);
        MailApp.sendEmail({
          to: "ceo@lambtech.in",
          replyTo: fields.email,
          subject: "LambTech inquiry",
          body: lines.filter(Boolean).join("\n"),
        });
        mailStatus.setValue(new Date());
        SpreadsheetApp.flush();
      }
      return result(true);
    } finally {
      lock.releaseLock();
    }
  } catch {
    return result(false);
  }
}
