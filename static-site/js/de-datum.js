/* Deutsche Datumsanzeige (TT.MM.JJJJ) für alle <input type="date">.
   Chrome zeigt Datumsfelder im Format der Browsersprache (z. B. 12/14/2026). Der Feldwert bleibt ISO (JJJJ-MM-TT),
   damit alle Auswertungen unverändert funktionieren; nur die Anzeige wird durch eine deutsche Beschriftung ersetzt. */
(function () {
  'use strict';
  if (window.DeDatum) return;
  var STYLE = '.de-datum{position:relative;display:inline-block;max-width:100%;vertical-align:middle;font:inherit!important;margin:0!important}'
    + '.an-field>.de-datum,.de-datum.de-datum-voll{display:block}'
    + '.de-datum>input[type=date]{width:100%;box-sizing:border-box}'
    + '.de-datum>input[type=date]::-webkit-datetime-edit{opacity:0}'
    + '.de-datum>input[type=date]::-moz-datetime-edit{opacity:0}'
    + '.de-datum-anzeige{position:absolute;left:0;top:0;bottom:0;right:2.2em;display:flex;align-items:center;overflow:hidden;'
    + 'white-space:nowrap;pointer-events:none;color:#1f2521}'
    + '.de-datum-anzeige.de-leer{color:#7a8680}'
    + '.de-datum>input:disabled+.de-datum-anzeige{opacity:.55}';
  var descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

  function german(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? m[3] + '.' + m[2] + '.' + m[1] : '';
  }
  function refresh(input) {
    var label = input._deDatum; if (!label) return;
    var text = german(descriptor.get.call(input));
    label.textContent = text || 'TT.MM.JJJJ';
    label.classList.toggle('de-leer', !text);
    var style = getComputedStyle(input);
    if (style.fontSize) {
      label.style.font = style.font; label.style.letterSpacing = style.letterSpacing;
      label.style.paddingLeft = (parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth)) + 'px';
    }
    if (input.getAttribute('aria-label') == null && !input.labels.length) input.setAttribute('aria-label', 'Datum (Tag.Monat.Jahr)');
  }
  function enhance(input) {
    if (input._deDatum || input.type !== 'date') return;
    var wrapper = document.createElement('span'); wrapper.className = 'de-datum';
    var label = document.createElement('span'); label.className = 'de-datum-anzeige'; label.setAttribute('aria-hidden', 'true');
    input.before(wrapper); wrapper.append(input, label);
    input._deDatum = label; input.lang = 'de';
    if (window.ResizeObserver) new ResizeObserver(function () { refresh(input); }).observe(input);
    input.addEventListener('click', function (event) {
      if (!event.isTrusted || input.disabled || input.readOnly || !input.showPicker) return;
      try { input.showPicker(); } catch (error) { /* Ohne Nutzeraktion nicht möglich; das Feld bleibt bedienbar. */ }
    });
    refresh(input);
  }
  function scan(root) {
    if (root.nodeType !== 1) return;
    if (root.matches && root.matches('input[type=date]')) enhance(root);
    if (root.querySelectorAll) root.querySelectorAll('input[type=date]').forEach(enhance);
  }
  Object.defineProperty(HTMLInputElement.prototype, 'value', {
    configurable: true, enumerable: descriptor.enumerable, get: descriptor.get,
    set: function (value) { descriptor.set.call(this, value); if (this._deDatum) refresh(this); }
  });
  ['input', 'change'].forEach(function (name) {
    document.addEventListener(name, function (event) { if (event.target && event.target._deDatum) refresh(event.target); }, true);
  });
  var style = document.createElement('style'); style.textContent = STYLE; document.head.appendChild(style);
  new MutationObserver(function (records) {
    records.forEach(function (record) {
      record.addedNodes.forEach(scan);
      if (record.type === 'attributes' && record.target._deDatum) refresh(record.target);
    });
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'value', 'style', 'class'] });
  scan(document.documentElement);
  window.DeDatum = { format: german, refresh: refresh };
})();
