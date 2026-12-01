// Thema (en proefstijl) meteen toepassen, nog voor de rest laadt (geen witte flits)
try {
  var inst = JSON.parse(localStorage.getItem("coffee_instellingen") || "{}");
  var t = inst.thema || "auto";
  if (t !== "auto") document.documentElement.setAttribute("data-thema", t);
  if (inst.stijl === "regenboog") document.documentElement.setAttribute("data-stijl", "regenboog");
} catch (e) {}
