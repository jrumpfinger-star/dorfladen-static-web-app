(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.dlShopCalendar = api;
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';
  function day(date) {
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  }
  function holiday(date) {
    var year = date.getFullYear(), a = year % 19, b = Math.floor(year / 100), c = year % 100;
    var d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    var l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    var easter = new Date(year, Math.floor((h + l - 7 * m + 114) / 31) - 1, (h + l - 7 * m + 114) % 31 + 1);
    var fixed = ['01-01', '01-06', '05-01', '08-15', '10-03', '11-01', '12-25', '12-26'];
    return fixed.indexOf(day(date).slice(5)) !== -1 || [-2, 1, 39, 50, 60].some(function (offset) {
      var movable = new Date(easter); movable.setDate(movable.getDate() + offset);
      return day(movable) === day(date);
    });
  }
  function time(value) {
    if (!value) return null;
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(String(value))) throw new Error('Öffnungszeiten sind unvollständig. Bitte erneut laden.');
    var text = String(value).slice(0, 5);
    return Number(text.slice(0, 2)) + Number(text.slice(3)) / 60;
  }
  function parseHours(records) {
    if (!Array.isArray(records)) throw new Error('Öffnungszeiten konnten nicht geladen werden.');
    var hours = [null, null, null, null, null, null, null], seen = {};
    records.forEach(function (record) {
      var name = record.name || record.dl_name;
      if (name && name !== 'Dorfladen') return;
      var code = Number(record.wochentag || record.dl_wochentag), index = (code - 101000 + 1) % 7;
      if (!Number.isInteger(code) || code < 101000 || code > 101006 || seen[index]) throw new Error('Öffnungszeiten sind nicht eindeutig. Bitte erneut laden.');
      seen[index] = true;
      if (record.geschlossen || record.dl_geschlossen) return;
      hours[index] = ['vormittag_von', 'vormittag_bis', 'nachmittag_von', 'nachmittag_bis'].map(function (key) {
        return time(record[key] || record['dl_' + key]);
      });
      [0, 2].forEach(function (start) {
        if ((hours[index][start] == null) !== (hours[index][start + 1] == null) ||
          hours[index][start] != null && hours[index][start] >= hours[index][start + 1]) {
          throw new Error('Öffnungszeiten sind unvollständig. Bitte erneut laden.');
        }
      });
    });
    if (!Object.keys(seen).length) throw new Error('Öffnungszeiten konnten nicht geladen werden.');
    return hours;
  }
  function hoursFor(calendar, date) {
    return calendar && !holiday(date) ? calendar.hours[date.getDay()] : null;
  }
  function load(base) {
    function json(path) {
      return fetch((base || '/api') + path).then(function (response) {
        if (!response.ok) throw new Error('Öffnungszeiten konnten nicht geladen werden.');
        return response.json();
      }).then(function (data) {
        if (!data.success) throw new Error('Öffnungszeiten konnten nicht geladen werden.');
        return data.data;
      });
    }
    return Promise.all([json('/hours'), json('/cms-config')]).then(function (values) {
      var offset = values[1] && values[1].shop_abhol_offset_h;
      offset = offset == null ? 1 : Number(offset);
      if (!Number.isFinite(offset) || offset < 0) throw new Error('Abholzeiten konnten nicht geladen werden.');
      return { hours: parseHours(values[0]), offset: offset };
    });
  }
  return { day: day, holiday: holiday, parseHours: parseHours, hoursFor: hoursFor, load: load };
});
