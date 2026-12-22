/* Shop nur auf TEST: Auf der Live-Seite wird der Inhalt sofort durch einen Hinweis ersetzt. */
(function(){
  if(/witty-island|proud-dune|dorfladen-test|localhost|127\.0\.0\.1/.test(location.hostname)) return;
  window.stop && window.stop();
  document.documentElement.innerHTML='<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nicht verf\u00fcgbar</title></head>'
    +'<body style="font-family:system-ui,sans-serif;text-align:center;padding:60px 20px;color:#1f2d24"><h1 style="font-size:20px">Dieser Bereich ist noch nicht freigeschaltet.</h1>'
    +'<p><a href="/" style="color:#2d5016;font-weight:700">Zur Startseite</a></p></body>';
})();