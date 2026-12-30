(function () {
  'use strict';

  var dienstFehler = 'Der Kontodienst ist gerade nicht verf\u00fcgbar. Bitte versuchen Sie es sp\u00e4ter erneut.';

  function problem(message, detail) {
    var error = new Error(detail);
    error.userMessage = message;
    return error;
  }

  window.dlKontoAntragsschluessel = function () {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    var bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(bytes, function (value) {
      return value.toString(16).padStart(2, '0');
    }).join('');
  };

  window.dlKontoAnfrage = function (url, options) {
    return fetch(url, options)
      .catch(function (error) {
        console.error('[Konto] Verbindung fehlgeschlagen', error);
        throw problem('Keine Verbindung zum Kontodienst. Bitte pr\u00fcfen Sie Ihre Internetverbindung und versuchen Sie es erneut.', 'Kontoanfrage fehlgeschlagen');
      })
      .then(async function (response) {
        var data;
        try {
          data = await response.json();
        } catch (error) {
          console.error('[Konto] Antwort ist kein JSON', response.status);
          throw problem(dienstFehler, 'Ungueltige Kontoantwort');
        }
        if (response.status >= 500) {
          console.error('[Konto] Dienstfehler', response.status);
          throw problem(dienstFehler, 'Kontodienst nicht verfuegbar');
        }
        if (!data || typeof data.success !== 'boolean' || (!response.ok && data.success)) {
          console.error('[Konto] Unerwartete Antwort', response.status);
          throw problem(dienstFehler, 'Unerwartete Kontoantwort');
        }
        return data;
      });
  };

  window.dlKontoFehlertext = function (error) {
    return error.userMessage || 'Die Aktion konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut.';
  };
})();
