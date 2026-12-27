function doPost(e) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  const d = JSON.parse(e.postData.contents);
  sheet.appendRow([
    new Date(),
    d.mode,
    d.arena,
    d.wrap,
    d.j1_score,
    d.bot_score,
    d.winner,
    d.scraps,
    d.kills,
    d.bites,
    d.wall_bonus,
    d.sprints_bot,
    d.device || "",
    d.run_id || "",
    d.player_id || "",
    d.game_version || "",
    d.match_number ?? 0,
    d.input || "",
    d.orientation || "",
    d.upgrades_total ?? 0,
    d.stun_hits ?? 0,
    d.cherries_j1 ?? 0,
    d.cherries_bot ?? 0,
    d.bot_scraps ?? 0,
    d.bot_kills ?? 0,
  ]);
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}