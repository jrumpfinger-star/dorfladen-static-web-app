(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.dlShopOrderFilters = api;
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';
  var calendarApi = typeof window !== 'undefined' ? window.dlShopCalendar : require('./shop-calendar.js');
  var labels = { 0: 'Neu', 1: 'In Bearbeitung', 6: 'Paketiert', 5: 'Fakturiert', 2: 'Abholbereit', 3: 'Abgeholt', 4: 'Storniert' };
  var dayLabels = { today: 'Heute', tomorrow: 'Morgen', all: 'Alle Tage', overdue: 'Überfällig' };
  var periodLabels = { all: 'Alle Zeiten', vm: 'Vormittag', nm: 'Nachmittag', unset: 'Ohne Abholfenster' };
  function localDay(date) {
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  }
  function dateOf(order) { return String(order.abholdatum || '').slice(0, 10); }
  function periodOf(order) {
    var period = (order.abhol_zeitslot || {}).period;
    return period === 'vm' || period === 'nm' ? period : 'unset';
  }
  function open(order) { return [0, 1, 6, 5, 2].indexOf(Number(order.status)) !== -1; }
  function unpacked(order) { return Number(order.status) === 0 || Number(order.status) === 1; }
  function terminal(order) { return Number(order.status) === 3 || Number(order.status) === 4; }
  function time(value) {
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value || '')) return null;
    return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  }
  function overdue(order, now) {
    var day = dateOf(order), today = localDay(now);
    var end = time((order.abhol_zeitslot || {}).bis);
    return open(order) && !!day && (day < today || (day === today && end !== null && now.getHours() * 60 + now.getMinutes() > end));
  }
  function dayName(day, now) {
    var tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1);
    if (day === localDay(now)) return 'Heute';
    if (day === localDay(tomorrow)) return 'Morgen';
    return day ? day.split('-').reverse().join('.') : 'Ohne Abholdatum';
  }
  function matchDay(order, value, now) {
    if (value === 'all') return true;
    if (value === 'overdue') return overdue(order, now);
    if (value === 'today') return dateOf(order) === localDay(now);
    if (value === 'tomorrow') { var next = new Date(now); next.setDate(next.getDate() + 1); return dateOf(order) === localDay(next); }
    return dateOf(order) === value;
  }
  function baseMatch(order, state, now, withPeriod, withSearch) {
    if (state.history) {
      if (!terminal(order)) return false;
      var cutoff = new Date(now); cutoff.setDate(cutoff.getDate() - Number(state.range));
      if (state.range !== 'all' && dateOf(order) < localDay(cutoff)) return false;
    } else if (!(open(order) || (state.status === '3' && Number(order.status) === 3)) || !matchDay(order, state.day, now)) return false;
    if (withPeriod !== false && state.period !== 'all' && periodOf(order) !== state.period) return false;
    var query = state.query.trim().toLocaleLowerCase('de-DE');
    return withSearch === false || !query || [order.kunde_name, order.bestellnummer, order.kunde_email].join(' ').toLocaleLowerCase('de-DE').indexOf(query) !== -1;
  }
  function filter(orders, state, now) {
    return orders.filter(function (order) {
      return baseMatch(order, state, now) && (state.status === 'open' || state.status === 'all' || String(order.status) === state.status);
    });
  }
  function shifts(orders, now, calendar) {
    var today = localDay(now), next = new Date(now); next.setDate(next.getDate() + 1);
    var days = [today, localDay(next)];
    orders.filter(open).forEach(function (order) { if (days.indexOf(dateOf(order)) === -1) days.push(dateOf(order)); });
    days.sort();
    var result = [];
    days.forEach(function (day) {
      ['vm', 'nm', 'unset'].forEach(function (period) {
        var matches = orders.filter(function (order) { return open(order) && dateOf(order) === day && periodOf(order) === period; });
        var date = new Date(day + 'T12:00:00');
        var hours = calendar && calendarApi.hoursFor(calendar, date);
        var index = period === 'nm' ? 2 : 0;
        var regular = period !== 'unset' && hours && hours[index] != null && hours[index + 1] > hours[index] + calendar.offset;
        if (!matches.length && (!regular || day !== today && day !== localDay(next))) return;
        var windows = orders.filter(function (order) { return dateOf(order) === day && periodOf(order) === period; }).map(function (order) {
          var slot = order.abhol_zeitslot || {};
          return { start: time(slot.von), end: time(slot.bis) };
        }).filter(function (slot) { return slot.start !== null && slot.end !== null && slot.end >= slot.start; });
        var minute = now.getHours() * 60 + now.getMinutes();
        var current = day === today && !!regular && windows.length > 0 &&
          minute >= Math.min.apply(null, windows.map(function (slot) { return slot.start; })) &&
          minute <= Math.max.apply(null, windows.map(function (slot) { return slot.end; }));
        result.push({ day: day, period: period, label: dayName(day, now) + ' ' + periodLabels[period] + (!regular ? ' · Ausnahme' : ''), open: matches.length, pack: matches.filter(unpacked).length, current: current, exception: !regular });
      });
    });
    return result;
  }
  function counts(orders, now, calendar) {
    var current = shifts(orders, now, calendar).filter(function (shift) { return shift.current; });
    return {
      current: orders.filter(function (order) { return open(order) && current.some(function (shift) { return dateOf(order) === shift.day && periodOf(order) === shift.period; }); }).length,
      pack: orders.filter(function (order) { return unpacked(order) && dateOf(order) === localDay(now); }).length,
      overdue: orders.filter(function (order) { return overdue(order, now); }).length,
      messages: orders.filter(function (order) { return open(order) && (order.kunde_kommentar || order.anmerkungen) && !order.kommentar_gelesen; }).length
    };
  }
  function bakery(orders, day, period, catalog) {
    var rows = new Map(), unclear = [];
    orders.filter(function (order) { return unpacked(order) && dateOf(order) === day && periodOf(order) === period; }).forEach(function (order) {
      (order.positionen || []).forEach(function (position) {
        var category = position.warengruppe;
        if (!category) {
          var candidates = catalog.filter(function (article) {
            return position.strichcode ? article.strichcode === position.strichcode : position.artikelnummer && article.artikelnummer === position.artikelnummer;
          });
          if (candidates.length === 1) category = candidates[0].warengruppe;
        }
        if (!category) { unclear.push({ order: order.bestellnummer, name: position.bezeichnung }); return; }
        if (category !== 'Backwaren') return;
        var quantity = Number(position.menge), unit = position.einheit || 'Stk';
        if (!Number.isFinite(quantity) || quantity <= 0) { unclear.push({ order: order.bestellnummer, name: position.bezeichnung }); return; }
        var code = position.strichcode || position.artikelnummer;
        if (!code) { unclear.push({ order: order.bestellnummer, name: position.bezeichnung }); return; }
        var key = JSON.stringify([code, unit]), row = rows.get(key);
        if (!row) { row = { code: position.artikelnummer || code, name: position.bezeichnung, quantity: 0, unit: unit, orders: [] }; rows.set(key, row); }
        row.quantity += quantity;
        if (row.orders.indexOf(order.bestellnummer) === -1) row.orders.push(order.bestellnummer);
      });
    });
    return { rows: Array.from(rows.values()).sort(function (a, b) { return a.name.localeCompare(b.name, 'de'); }), unclear: unclear };
  }
  function escape(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function badges(current, pack, root) {
    return (current ? '<span class="menu-badge" title="' + current + ' offene Bestellungen' + (root ? ' in der aktuellen Schicht' : '') + '">' + current + (root ? ' aktuell <span class="badge-word">offen</span>' : '') + '</span>' : '') +
      (pack ? '<span class="menu-badge pack" title="' + pack + ' noch nicht gepackte Bestellungen">' + pack + (root ? ' zu packen' : '') + '</span>' : '');
  }
  function mount(panel, options) {
    var state = { day: 'today', period: 'all', status: 'open', range: '7', history: false, query: '' };
    var savedActive, savedHistory = { period: 'all', status: 'all', query: '' }, source = [], calendar = null;
    var shell = document.createElement('div'); shell.className = 'staff-shell';
    shell.innerHTML = '<aside class="staff-nav" aria-label="Schichtnavigation">' +
      '<button class="nav-root" id="staff-nav-root" aria-expanded="false"><strong><i data-lucide="shopping-cart"></i>Online-Shop</strong><span class="menu-badges" id="staff-root-badges"></span></button>' +
      '<nav class="shift-links" id="staff-shifts" aria-label="Abholschichten"></nav><p class="nav-help">Offen = noch nicht abgeholt.<br>Zu packen = Neu / In Bearbeitung.</p></aside>' +
      '<div class="staff-app"><header class="staff-header"><div><h1>Shop-Bestellungen</h1><p class="subtitle">Abholungen für deine Schicht</p></div><div class="header-actions">' +
      '<button type="button" id="staff-bakery"><i data-lucide="croissant"></i>Aufbackliste</button>' +
      '<details class="staff-menu"><summary title="Weitere Aktionen" aria-label="Weitere Aktionen"><i data-lucide="ellipsis"></i><span class="menu-label">Weitere</span></summary><div class="menu-content">' +
      '<button id="staff-print">Kommissionierliste</button><button id="staff-expand">Alle aufklappen</button><button id="staff-collapse">Alle zuklappen</button>' +
      '<button id="staff-groups" aria-pressed="false">Tagesgruppen anzeigen</button><button id="staff-theme"><i data-lucide="moon"></i>Hell / Dunkel (System)</button>' +
      '<button id="staff-host-menu">Bereiche / Einstellungen</button></div></details></div></header>' +
      '<section class="staff-filters" aria-label="Bestellungen filtern"><div class="filter-line"><div class="band" id="day-band" role="group" aria-label="Abholtag"></div><span class="separator" aria-hidden="true"></span>' +
      '<div class="band" id="period-band" role="group" aria-label="Abholfenster"></div></div><div class="band status-band" id="status-band" role="group" aria-label="Bearbeitungsstatus"></div>' +
      '<div class="search-line"><label class="searchbox"><i data-lucide="search"></i></label><button class="history-switch" id="staff-history" aria-pressed="false"><i data-lucide="history"></i>Historie</button></div></section>' +
      '<p class="staff-error" role="alert" hidden>Bestellungen konnten nicht aktualisiert werden. Die angezeigten Daten sind möglicherweise veraltet. Bitte erneut aktualisieren.</p>' +
      '<div class="staff-context"><strong id="staff-selection" role="status" aria-live="polite"></strong><span id="sort-label">Abholzeit aufsteigend</span></div></div>';
    panel.before(shell);
    var app = shell.querySelector('.staff-app'), list = document.getElementById('orders');
    function $(selector) { return shell.querySelector(selector); }
    var actions = $('.header-actions'), menu = $('.menu-content'), search = document.getElementById('search');
    var scan = document.getElementById('scan-btn'), refresh = document.getElementById('refresh-btn'), csv = document.getElementById('export-csv');
    scan.className = 'staff-scan'; scan.setAttribute('aria-label', 'Abholscan');
    refresh.className = 'icon-button'; refresh.setAttribute('aria-label', 'Aktualisieren');
    refresh.querySelector('.btn-label').remove();
    var compactHeader = window.matchMedia('(max-width:640px)');
    function placeHeaderActions() {
      (compactHeader.matches ? $('.search-line') : actions).prepend(scan, refresh);
    }
    placeHeaderActions();
    compactHeader.addEventListener('change', placeHeaderActions);
    csv.textContent = 'CSV der sichtbaren Auswahl'; menu.prepend(csv);
    search.placeholder = 'Name oder Bestellnummer'; search.setAttribute('aria-label', 'Name oder Bestellnummer suchen');
    $('.searchbox').append(search); app.append(list);
    function changed() {
      document.getElementById('status-filter').value = state.status === 'open' ? 'all' : state.status;
      render();
      options.onChange();
    }
    function band(selector, values, active, onPick, count) {
      var host = $(selector), focused = host.contains(document.activeElement) ? document.activeElement.dataset.value : null, scroll = host.scrollLeft;
      host.replaceChildren();
      values.forEach(function (entry) {
        var button = document.createElement('button'); button.type = 'button'; button.dataset.value = entry[0];
        button.setAttribute('aria-pressed', String(entry[0] === active)); button.textContent = entry[1];
        if (count) { var badge = document.createElement('span'); badge.className = 'count'; badge.textContent = count(entry[0]); button.append(badge); }
        button.addEventListener('click', function () { onPick(entry[0]); changed(); });
        host.append(button);
      });
      host.scrollLeft = scroll;
      if (focused) { var button = Array.from(host.children).find(function (entry) { return entry.dataset.value === focused; }); if (button) button.focus({ preventScroll: true }); }
    }
    function render() {
      var now = new Date(), totals = counts(source, now, calendar);
      $('#staff-root-badges').innerHTML = badges(totals.current, totals.pack, true);
      $('#staff-nav-root').setAttribute('aria-label', 'Online-Shop: ' + totals.current + ' aktuell offen, ' + totals.pack + ' zu packen. Schichtübersicht öffnen.');
      var nav = $('#staff-shifts'), focused = nav.contains(document.activeElement) ? document.activeElement.dataset.shift : null;
      nav.innerHTML = '<p class="nav-caption">Abholschichten · offen / zu packen</p>' + shifts(source, now, calendar).map(function (shift) {
        return '<button class="shift-link' + (shift.current ? ' current' : '') + '" data-shift="' + shift.day + '_' + shift.period + '" data-shift-day="' + shift.day + '" data-shift-period="' + shift.period + '" aria-pressed="' + String(!state.history && state.day === shift.day && state.period === shift.period) +
          '" aria-label="' + escape(shift.label) + ': ' + shift.open + ' offen, ' + shift.pack + ' zu packen"><span>' + escape(shift.label) + '</span>' +
          (shift.current ? '<small>Aktuelles Abholfenster</small>' : '') + '<span class="menu-badges">' + badges(shift.open, shift.pack) + '</span></button>';
      }).join('');
      nav.querySelectorAll('button').forEach(function (button) { button.addEventListener('click', function () {
        state.history = false; state.day = button.dataset.shiftDay; state.period = button.dataset.shiftPeriod; state.status = 'open'; state.query = ''; search.value = '';
        $('.staff-nav').classList.remove('expanded'); $('#staff-nav-root').setAttribute('aria-expanded', 'false'); changed();
        if (innerWidth <= 900) $('#staff-nav-root').focus({ preventScroll: true });
        else nav.querySelector('[data-shift="' + button.dataset.shift + '"]').focus({ preventScroll: true });
      }); });
      if (focused) { var link = nav.querySelector('[data-shift="' + focused + '"]'); if (link) link.focus({ preventScroll: true }); }
      var days = state.history ? [['7', '7 Tage'], ['30', '30 Tage'], ['all', 'Alle']] : [['today', 'Heute'], ['tomorrow', 'Morgen'], ['all', 'Alle Tage'], ['overdue', 'Überfällig']];
      band('#day-band', days, state.history ? state.range : state.day, function (value) { if (state.history) state.range = value; else state.day = value; },
        state.history ? null : function (value) { return source.filter(function (order) { return open(order) && matchDay(order, value, now); }).length; });
      $('#day-band').setAttribute('aria-label', state.history ? 'Historienzeitraum' : 'Abholtag');
      var periods = [['all', 'Alle Zeiten'], ['vm', 'Vormittag'], ['nm', 'Nachmittag']];
      if (state.period === 'unset' || source.some(function (order) { return baseMatch(order, state, now, false, false) && periodOf(order) === 'unset'; })) periods.push(['unset', 'Ohne Abholfenster']);
      band('#period-band', periods, state.period, function (value) { state.period = value; });
      var statuses = state.history ? [['all', 'Alle'], ['3', 'Abgeholt'], ['4', 'Storniert']] : [['open', 'Alle offenen'], ['0', 'Neu'], ['1', 'In Bearbeitung'], ['6', 'Paketiert'], ['5', 'Fakturiert'], ['2', 'Abholbereit'], ['3', 'Abgeholt']];
      var base = source.filter(function (order) { return baseMatch(order, state, now); });
      var pickedUp = source.filter(function (order) { return Number(order.status) === 3 && baseMatch(order, Object.assign({}, state, { status: '3' }), now); }).length;
      band('#status-band', statuses, state.status, function (value) { state.status = value; }, function (value) {
        if (value === '3' && !state.history) return pickedUp;
        return base.filter(function (order) { return value === 'open' || value === 'all' || String(order.status) === value; }).length;
      });
      var list = filter(source, state, now);
      $('#staff-selection').textContent = (state.history ? 'Historie · ' + (state.range === 'all' ? 'Alle' : state.range + ' Tage') : dayLabels[state.day] || dayName(state.day, now)) +
        ' · ' + periodLabels[state.period] + (state.status === 'all' || state.status === 'open' ? '' : ' · ' + labels[state.status]) + ' · ' + list.length + (list.length === 1 ? ' Bestellung' : ' Bestellungen');
      $('#staff-history').setAttribute('aria-pressed', String(state.history));
      $('#sort-label').textContent = state.history ? 'Abgeschlossene Aufträge' : 'Abholzeit aufsteigend';
      if (window.dlRefreshIcons) window.dlRefreshIcons();
    }
    search.addEventListener('input', function () { state.query = search.value; changed(); });
    $('#staff-history').addEventListener('click', function () {
      if (state.history) { savedHistory = { period: state.period, status: state.status, query: state.query }; Object.assign(state, savedActive); }
      else { savedActive = { day: state.day, period: state.period, status: state.status, query: state.query }; Object.assign(state, savedHistory); }
      state.history = !state.history; search.value = state.query; changed();
    });
    $('#staff-nav-root').addEventListener('click', function () {
      if (innerWidth > 900) {
        var current = shifts(source, new Date(), calendar).find(function (shift) { return shift.current; });
        state.history = false; state.day = current ? current.day : 'today'; state.period = current ? current.period : 'all'; state.status = 'open'; state.query = ''; search.value = '';
        changed(); return;
      }
      var expanded = $('.staff-nav').classList.toggle('expanded');
      this.setAttribute('aria-expanded', String(expanded));
    });
    $('#staff-print').addEventListener('click', options.onPrint);
    $('#staff-bakery').addEventListener('click', function () { options.onBakery({ day: state.day, period: state.period }, source, calendar); });
    $('#staff-expand').addEventListener('click', function () { options.onExpand(true); });
    $('#staff-collapse').addEventListener('click', function () { options.onExpand(false); });
    $('#staff-groups').addEventListener('click', function () {
      var visible = list.classList.toggle('show-groups'); this.setAttribute('aria-pressed', String(visible));
      this.textContent = visible ? 'Tagesgruppen ausblenden' : 'Tagesgruppen anzeigen';
      if (!visible) options.onUngroup();
    });
    $('#staff-host-menu').addEventListener('click', function () { window.parent.postMessage({ type: 'dl-shop-orders-menu' }, location.origin); });
    $('#staff-theme').addEventListener('click', function () { window.parent.postMessage({ type: 'dl-shop-orders-theme' }, location.origin); });
    menu.addEventListener('click', function (event) { if (event.target.closest('button')) $('.staff-menu').open = false; });
    return {
      update: function (orders) { source = orders; $('.staff-error').hidden = true; changed(); },
      filtered: function () { return filter(source, state, new Date()); },
      tick: function () { changed(); },
      error: function () { $('.staff-error').hidden = false; },
      calendar: function (value) { calendar = value; render(); },
      select: function (selection) {
        if (selection.history === true && !state.history) { savedActive = { day: state.day, period: state.period, status: state.status, query: state.query }; state.status = 'all'; }
        if (selection.history === false && state.history && savedActive) Object.assign(state, savedActive);
        Object.assign(state, selection); search.value = state.query; changed();
      }
    };
  }
  return { localDay: localDay, dateOf: dateOf, periodOf: periodOf, dayName: dayName, open: open, unpacked: unpacked, overdue: overdue, filter: filter, shifts: shifts, counts: counts, bakery: bakery, badges: badges, mount: mount };
});
