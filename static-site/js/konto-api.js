(function () {
  'use strict';

  var dienstFehler = 'Der Kontodienst ist gerade nicht verf\u00fcgbar. Bitte versuchen Sie es sp\u00e4ter erneut.';

  function problem(message, detail) {
    var error = new Error(detail);
    error.userMessage = message;
    return error;
  }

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
