// Thema meteen toepassen, nog voor de rest laadt (geen witte flits).
// Latte = oorspronkelijke opmaak (licht); Flat White en Espresso = opmaak uit css/regenboog.css; auto volgt het toestel.
try {
  var inst = JSON.parse(localStorage.getItem("coffee_instellingen") || "{}");
  var t = inst.thema || "auto";
  if (t === "licht") t = inst.stijl === "regenboog" ? "flatwhite" : "latte";   // oude keuze
  if (t === "donker") t = "espresso";
  var html = document.documentElement;
  if (t === "latte") html.setAttribute("data-thema", "licht");
  else {
    html.setAttribute("data-stijl", "regenboog");
    if (t === "espresso") html.setAttribute("data-thema", "donker");
    else if (t === "flatwhite") html.setAttribute("data-thema", "licht");
  }
} catch (e) {}
