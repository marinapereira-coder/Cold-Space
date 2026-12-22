/** Calendário institucional: disponibilizar a arte original só após autenticação. */
function getConectaHomeImportantCalendar(){
  getCurrentAuthContext_();
  return conectaHomeCalendarDec2026_();
}
function getStoreConectaHomeImportantCalendar(accessToken){
  getStoreAuthContext_(accessToken);
  return conectaHomeCalendarDec2026_();
}
function conectaHomeCalendarDec2026_(){
  return {month:'2026-12',dataUri:'data:image/png;base64,'+
    conectaHomeCalendarDec2026Part1_()+conectaHomeCalendarDec2026Part2_()+
    conectaHomeCalendarDec2026Part3_()+conectaHomeCalendarDec2026Part4_()};
}
