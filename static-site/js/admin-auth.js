// admin-auth.js — Admin-/CMS-Auth (SEC-2)
//
// 1) fetch-Wrapper: hängt `X-CMS-Auth` an mutierende und geschützte lesende API-Requests.
// 2) dlAdminLogin(password): holt das Token via /api/cms-auth.
// 3) 401-Fallback: fragt einmalig nach dem Passwort und wiederholt den Request.
// 4) dlCheckAdminSession(): prüft die gespeicherte Serversitzung ohne Passwortdialog.
(function () {
  var TOKEN_KEY = 'cms_auth_token';
  var MUT = ['POST', 'PUT', 'PATCH', 'DELETE'];
  var _fetch = window.fetch;

  // localStorage: Login bleibt ueber Browser-/Tab-Neustarts erhalten
  // (sessionStorage wurde beim Schliessen geloescht -> staendiges Neu-Anmelden).
  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }
  function setToken(t) {
    try { localStorage.setItem(TOKEN_KEY, t); } catch (e) {}
  }
  function headersToObj(h) {
    if (!h) return {};
    if (typeof Headers !== 'undefined' && h instanceof Headers) {
      var o = {}; h.forEach(function (v, k) { o[k] = v; }); return o;
    }
    return h;
  }

  function loginError(status) {
    var error = new Error('CMS-Anmeldung fehlgeschlagen: ' + status);
    error.userMessage = status === 401
      ? 'Das Passwort stimmt nicht. Bitte erneut versuchen.'
      : 'Die CMS-Anmeldung ist gerade nicht erreichbar. Bitte erneut versuchen.';
    return error;
  }
  window.dlCheckAdminSession = function () {
    var token = getToken();
    if (!token) return Promise.resolve(false);
    return _fetch.call(window, '/api/cms-auth', {
      cache: 'no-store', headers: { 'X-CMS-Auth': token },
    }).then(function (r) {
      if (r.status === 401) { setToken(''); return false; }
      if (!r.ok) throw loginError(r.status);
      return r.json().then(function (data) {
        if (data.authenticated !== true) throw loginError(r.status);
        return true;
      });
    });
  };
  window.dlAdminLogin = function (password) {
    return _fetch.call(window, '/api/cms-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: password }),
    }).then(function (r) {
      if (!r.ok) throw loginError(r.status);
      return r.json();
    }).then(function (d) {
      if (d && d.token) { setToken(d.token); return d.token; }
      throw new Error('no token');
    });
  };
  window.dlHasAdminToken = function () { return !!getToken(); };

  // Gestylter Passwort-Dialog (ersetzt window.prompt) – theme-fähig via --dl-* Tokens.
  var _pwDialog = null;
  function dlAdminPassword(errMsg) {
    if (_pwDialog) return _pwDialog; // Singleton: gleichzeitige 401 teilen sich einen Dialog.
    _pwDialog = new Promise(function (resolve) {
      var ov = document.createElement('div');
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'true');
      ov.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.5);backdrop-filter:blur(2px)';
      var card = document.createElement('div');
      card.style.cssText = 'background:var(--dl-surface,#fff);color:var(--dl-text,#1f2937);width:100%;max-width:360px;border:1px solid var(--dl-border,#e5e7eb);border-radius:var(--dl-radius,14px);box-shadow:0 20px 48px rgba(0,0,0,.28);padding:20px 22px;font-family:inherit';
      card.innerHTML =
        '<div style="font-size:16px;font-weight:600;margin-bottom:4px">Admin-Anmeldung</div>' +
        '<div style="font-size:13px;color:var(--dl-muted,#6b7280);margin-bottom:12px">CMS-Passwort für diese Aktion</div>' +
        '<input type="password" autocomplete="current-password" style="width:100%;box-sizing:border-box;padding:11px 12px;font-size:15px;border:2px solid var(--dl-border,#e5e7eb);border-radius:10px;background:var(--dl-surface2,#f9fafb);color:var(--dl-text,#1f2937);outline:none">' +
        '<div class="dl-pw-err" style="display:none;color:var(--dl-red,#dc2626);font-size:12px;font-weight:600;margin-top:8px"></div>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">' +
        '<button type="button" class="dl-pw-cancel" style="padding:9px 16px;font-size:14px;font-weight:600;border:1px solid var(--dl-border,#e5e7eb);border-radius:10px;background:transparent;color:var(--dl-text,#1f2937);cursor:pointer">Abbrechen</button>' +
        '<button type="button" class="dl-pw-ok" style="padding:9px 18px;font-size:14px;font-weight:600;border:none;border-radius:10px;background:var(--dl-green,#2d5016);color:#fff;cursor:pointer">Anmelden</button>' +
        '</div>';
      ov.appendChild(card);
      document.body.appendChild(ov);
      var input = card.querySelector('input');
      var okBtn = card.querySelector('.dl-pw-ok');
      var cancelBtn = card.querySelector('.dl-pw-cancel');
      var errEl = card.querySelector('.dl-pw-err');
      if (errMsg) { errEl.textContent = errMsg; errEl.style.display = ''; }

      function close(val) {
        document.removeEventListener('keydown', onKey, true);
        if (ov.parentNode) ov.parentNode.removeChild(ov);
        _pwDialog = null;
        resolve(val);
      }
      function submit() { close(input.value || ''); }
      function cancel() { close(null); }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); cancel(); }
        else if (e.key === 'Enter') { e.preventDefault(); submit(); }
      }
      okBtn.addEventListener('click', submit);
      cancelBtn.addEventListener('click', cancel);
      /* Kein Schliessen durch Klick daneben: Beim Anmeldedialog waere ein
         Fehlgriff besonders aergerlich - das halb eingetippte Kennwort ist
         weg, und der Vorgang, der danach fragte, bricht ab. "Abbrechen"
         und Escape bleiben. (Spec dialoge-modal, R1/R2) */
      document.addEventListener('keydown', onKey, true);
      setTimeout(function () { input.focus(); }, 30);
    });
    return _pwDialog;
  }
  window.dlAdminPassword = dlAdminPassword;

  window.fetch = function (input, init) {
    init = init || {};
    var method = ((init && init.method) ||
      (typeof input === 'object' && input && input.method) || 'GET')
      .toString().toUpperCase();
    var url = (typeof input === 'string') ? input : ((input && input.url) || '');
    var isAdminCall = url.indexOf('/api/') !== -1 && MUT.indexOf(method) !== -1;
    // Kalender ist rein intern: auch lesende GETs tragen den Admin-Token.
    var isKalenderRead = method === 'GET' && url.indexOf('/api/kalender') !== -1;
    /* Die Mittagstisch-LISTE ebenso: Sie liefert alle Bestellungen eines
       Tages mit Namen, Adressen und Telefonnummern.
       Ausgenommen bleiben die Kundenwege am selben Endpunkt — `mode=my`
       hängt am Anmeldezeichen oder an der Geräte-Kennung, die
       Statusseite an der Bestellnummer. Sie dürfen kein Kiosk-Token
       brauchen, sonst könnte eine Kundin ihre eigene Bestellung nicht
       mehr sehen. Diese Datei wird ohnehin nur im Kiosk und im CMS
       geladen, nicht auf den Kundenseiten.
       (Spec bestellliste-schuetzen) */
    var isLunchListe = method === 'GET'
      && url.indexOf('/api/lunch-order') !== -1
      && url.indexOf('mode=my') === -1
      && url.indexOf('nr=') === -1;
    var isAngeboteRead = method === 'GET'
      && /\/api\/angebote(?:-(?:verwaltung|bilder))?(?:[/?#]|$)/.test(url);
    var isShopAdminRead = method === 'GET' && (
      /\/api\/shop-(?:admin|freigabe|notify)(?:[/?#]|$)/.test(url)
      || /\/api\/shop-order\?(?:[^#]*&)?mode=(?:cms|pack)(?:&|#|$)/.test(url)
      || /\/api\/shop-account\?(?:[^#]*&)?scope=(?:staff|sepa_config|mandate|mandate_print)(?:&|#|$)/.test(url)
    );

    if (isAdminCall || isKalenderRead || isLunchListe || isAngeboteRead || isShopAdminRead) {
      var tok = getToken();
      if (tok) {
        var h = headersToObj(init.headers);
        h['X-CMS-Auth'] = tok;
        init.headers = h;
      }
    }

    var call = _fetch.call(this, input, init);
    // 401-Fallback (Login-Dialog + Retry) gilt auch für lesende Kalender-GETs,
    // damit reine Betrachter sich anmelden können und nicht nur bei Schreib-Aktionen.
    if (!isAdminCall && !isKalenderRead && !isLunchListe && !isAngeboteRead && !isShopAdminRead) return call;

    return call.then(function (resp) {
      if (resp.status !== 401) return resp;
      // Fallback: Passwort via gestyltem Dialog erfragen und wiederholen.
      function askAndRetry(errMsg) {
        return dlAdminPassword(errMsg).then(function (pw) {
          if (!pw) return resp;
          return window.dlAdminLogin(pw).then(function (tok) {
            var h = headersToObj(init.headers);
            h['X-CMS-Auth'] = tok;
            init.headers = h;
            return _fetch.call(window, input, init);
          }).catch(function () {
            return askAndRetry('Falsches Passwort – bitte erneut versuchen.');
          });
        });
      }
      return askAndRetry('');
    });
  };
})();
