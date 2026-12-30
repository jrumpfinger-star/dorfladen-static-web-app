/* Passwort anzeigen/verbergen für Kundenseiten.
   Spec: specs/kunden-passwort-abholtag/spec.md (F1)
   Jedes input[type=password] erhält einen Schalter im Feld. Das Feld selbst
   wird nur umgehängt, nie ersetzt: id, autocomplete, Listener und Wert bleiben. */
(function () {
  'use strict';
  if (window.dlPasswordToggle) return;

  var SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
  var ICON_EYE = SVG + '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>';
  var ICON_EYE_OFF = SVG + '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>';
  var SHOW = 'Passwort anzeigen';
  var HIDE = 'Passwort verbergen';
  var fields = [];

  function addStyle() {
    if (document.getElementById('dl-pw-style')) return;
    var style = document.createElement('style');
    style.id = 'dl-pw-style';
    // !important nur hier: Seitenregeln wie ".mk-feld input" setzen padding selbst.
    style.textContent =
      '.dl-pw{position:relative;display:block}' +
      '.dl-pw>input[data-dl-pw]{display:block;padding-right:48px!important;box-sizing:border-box}' +
      '.dl-pw>button.dl-pw-toggle{position:absolute;top:50%;right:0;transform:translateY(-50%);width:44px;height:44px;min-width:44px;min-height:44px;margin:0;padding:0;border:0;border-radius:8px;background:transparent;color:var(--mut,#5b6b62);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;box-shadow:none}' +
      '.dl-pw>button.dl-pw-toggle:hover{color:var(--gr,#2e7d4f)}' +
      '.dl-pw>button.dl-pw-toggle:focus-visible{outline:2px solid var(--gr,#2e7d4f);outline-offset:-2px}' +
      '.dl-pw>button.dl-pw-toggle[aria-pressed="true"]{color:var(--gr,#2e7d4f)}';
    document.head.appendChild(style);
  }

  function render(entry) {
    var visible = entry.input.type === 'text';
    entry.button.setAttribute('aria-pressed', visible ? 'true' : 'false');
    entry.button.setAttribute('aria-label', visible ? HIDE : SHOW);
    entry.button.title = visible ? HIDE : SHOW;
    entry.button.innerHTML = visible ? ICON_EYE_OFF : ICON_EYE;
    if (visible) {
      entry.input.setAttribute('autocapitalize', 'off');
      entry.input.setAttribute('autocorrect', 'off');
      entry.input.setAttribute('spellcheck', 'false');
    } else {
      entry.input.removeAttribute('autocapitalize');
      entry.input.removeAttribute('autocorrect');
      entry.input.removeAttribute('spellcheck');
    }
  }

  function setVisible(entry, visible) {
    var input = entry.input;
    var focused = document.activeElement === input;
    var start = focused ? input.selectionStart : null;
    var end = focused ? input.selectionEnd : null;
    input.type = visible ? 'text' : 'password';
    render(entry);
    if (focused && start !== null) {
      try { input.setSelectionRange(start, end); } catch (error) { /* Cursor bleibt wie vom Browser gesetzt */ }
    }
  }

  function enhance(input) {
    if (input.dataset.dlPw || input.type !== 'password' || !input.parentNode) return;
    input.dataset.dlPw = '1';
    var wrap = document.createElement('span');
    wrap.className = 'dl-pw';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'dl-pw-toggle';
    wrap.appendChild(button);
    var entry = { input: input, button: button };
    fields.push(entry);
    // Ein Klick darf den Fokus und die Cursorposition des Feldes nicht verschieben.
    button.addEventListener('mousedown', function (event) { event.preventDefault(); });
    button.addEventListener('click', function () { setVisible(entry, input.type === 'password'); });
    // Bestehender Code setzt den Typ selbst zurück (z. B. Formular leeren).
    new MutationObserver(function () { render(entry); }).observe(input, { attributes: true, attributeFilter: ['type'] });
    render(entry);
  }

  function scan(root) {
    if (!root.querySelectorAll) return;
    if (root.matches && root.matches('input[type="password"]')) enhance(root);
    Array.prototype.forEach.call(root.querySelectorAll('input[type="password"]'), enhance);
  }

  function hideAll() {
    fields.forEach(function (entry) { if (entry.input.type === 'text') setVisible(entry, false); });
  }

  function start() {
    addStyle();
    scan(document);
    new MutationObserver(function (mutations) {
      mutations.forEach(function (mutation) { Array.prototype.forEach.call(mutation.addedNodes, scan); });
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  window.addEventListener('pagehide', hideAll);
  document.addEventListener('visibilitychange', function () { if (document.hidden) hideAll(); });
  window.dlPasswordToggle = { scan: scan };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
