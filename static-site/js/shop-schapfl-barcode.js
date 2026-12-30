(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.dlSchapflBarcode = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  var plus5 = [0, 5, 1, 6, 2, 7, 3, 8, 4, 9];
  var minus2 = [0, 2, 4, 6, 8, 9, 1, 3, 5, 7];
  var minus5 = [0, 5, 9, 4, 8, 3, 7, 2, 6, 1];

  function valueCheckDigit(value) {
    if (typeof value !== 'string' || !/^\d{5}$/.test(value)) {
      throw new Error('Das Mengenfeld muss genau fünf Ziffern enthalten.');
    }
    // GS1 General Specifications 26.0.0, 7.9.2/7.9.4: inverse 5- of the complement.
    var sum = plus5[+value[0]] + minus2[+value[1]] + minus5[+value[2]]
      + plus5[+value[3]] + minus2[+value[4]];
    return String(minus5.indexOf((10 - sum % 10) % 10));
  }

  function eanCheckDigit(value) {
    if (typeof value !== 'string' || !/^\d{12}$/.test(value)) {
      throw new Error('Vor der Endprüfziffer sind genau zwölf Ziffern erforderlich.');
    }
    var sum = 0;
    for (var i = 0; i < value.length; i++) sum += Number(value[i]) * (i % 2 ? 3 : 1);
    return String((10 - sum % 10) % 10);
  }

  function encode(prefix, article, value) {
    if (!/^(25|26|28|29)$/.test(prefix) || typeof prefix !== 'string') {
      throw new Error('Dieser Schapfl-Präfix ist nicht für Artikelstückzahlen oder Artikelmengen vorgesehen.');
    }
    if (typeof article !== 'string' || !/^\d{4}$/.test(article)) {
      throw new Error('Die zugeordnete Schapfl-Artikelkennung muss vier Ziffern enthalten.');
    }
    var body = prefix + article + valueCheckDigit(value) + value;
    return body + eanCheckDigit(body);
  }

  function quantityField(quantity, unit, prefix) {
    var piece = prefix === '25' || prefix === '26';
    var normalizedUnit = typeof unit === 'string' ? unit.trim().toLowerCase() : '';
    var scale;
    if (piece && /^(stk|stück|stueck)$/.test(normalizedUnit)) scale = 0;
    else if (!piece && normalizedUnit === 'g') scale = 0;
    else if (!piece && /^(kg|l|m)$/.test(normalizedUnit)) scale = 3;
    else throw new Error('Schapfl-Präfix und Einheit der gepackten Menge passen nicht zusammen.');

    if ((typeof quantity !== 'number' && typeof quantity !== 'string')
      || (typeof quantity === 'number' && !Number.isFinite(quantity))) {
      throw new Error('Die gepackte Menge fehlt oder ist keine gültige Zahl.');
    }
    var text = String(quantity).trim();
    if (!/^\d+(?:[.,]\d+)?$/.test(text)) {
      throw new Error('Die gepackte Menge muss eine gültige positive Zahl sein.');
    }
    var parts = text.replace(',', '.').split('.');
    var decimals = parts[1] || '';
    if (/[1-9]/.test(decimals.slice(scale))) {
      throw new Error(piece
        ? 'Die gepackte Stückzahl muss ganzzahlig sein.'
        : 'Die gepackte Menge ist im Barcode nicht exakt darstellbar. Es wird nicht gerundet.');
    }
    var digits = (parts[0] + (decimals + '000').slice(0, scale)).replace(/^0+/, '') || '0';
    if (digits === '0') throw new Error('Die gepackte Menge muss größer als null sein.');
    if (digits.length > 5) throw new Error('Die gepackte Menge überschreitet das fünfstellige Barcodefeld.');
    return ('00000' + digits).slice(-5);
  }

  function forPosition(position, quantity, unit) {
    var code = position && typeof position.strichcode === 'string' ? position.strichcode.trim() : '';
    if (!code) throw new Error('Für diesen Artikel fehlt die Schapfl-Barcodezuordnung.');
    if (!/^(25|26|28|29)\d{4}(?:\d|\d{7})?$/.test(code)) {
      throw new Error('Keine passende Schapfl-Artikelzuordnung: Ein Stück- oder Mengenartikelcode ist erforderlich. Die Katalognummer wird nicht gekürzt.');
    }
    if (code.length === 13 && (eanCheckDigit(code.slice(0, 12)) !== code[12]
      || valueCheckDigit(code.slice(7, 12)) !== code[6])) {
      throw new Error('Der zugeordnete Schapfl-Barcode hat ungültige Prüfziffern. Bitte die Artikelzuordnung prüfen.');
    }
    var prefix = code.slice(0, 2);
    return encode(prefix, code.slice(2, 6), quantityField(quantity, unit, prefix));
  }

  return {
    valueCheckDigit: valueCheckDigit,
    eanCheckDigit: eanCheckDigit,
    encode: encode,
    forPosition: forPosition
  };
});
