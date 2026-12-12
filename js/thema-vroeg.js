// Thema meteen toepassen, nog voor de rest laadt (geen witte flits).
// Flat White (licht) en Espresso (donker), opmaak uit css/regenboog.css; auto volgt het toestel. Latte is weg (dec. 2026).
try {
  var inst = JSON.parse(localStorage.getItem("coffee_instellingen") || "{}");
  var t = inst.thema || "auto";
  if (t === "licht" || t === "latte") t = "flatwhite";   // oude keuzes
  if (t === "donker") t = "espresso";
  var html = document.documentElement;
  html.setAttribute("data-stijl", "regenboog");
  if (t === "espresso") html.setAttribute("data-thema", "donker");
  else if (t === "flatwhite") html.setAttribute("data-thema", "licht");
} catch (e) {}
