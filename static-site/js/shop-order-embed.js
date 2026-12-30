(function () {
  'use strict';
  window.dlMountShopOrders = function (host, onChanged, context) {
    if (!document.querySelector('link[data-shop-orders-style]')) {
      var style = document.createElement('link');
      style.rel = 'stylesheet'; style.href = '/css/shop-orders.css'; style.dataset.shopOrdersStyle = '';
      document.head.append(style);
    }
    var frame = document.createElement('iframe');
    frame.className = 'dl-shop-frame';
    frame.title = 'Gemeinsame Shop-Bestellverwaltung';
    frame.src = '/shop-admin.html?embed=orders&context='+(context==='kiosk'?'kiosk':'cms');
    frame.style.cssText = 'position:static';
    frame.allow = 'camera';
    var latest = [], ready = false, expanded=false, pendingOpen=null, pendingFilter=null, docked=false, pendingPrint=false;
    var calendar = null, calendarError = false;
    window.dlShopCalendar.load().then(function (value) {
      calendar = value; send(); renderMenuBadges();
    }).catch(function (error) {
      calendarError = true;
      console.error('Schichtkalender konnte nicht geladen werden', error);
      if (ready) frame.contentWindow.postMessage({ type: 'dl-shop-calendar-error' }, location.origin);
    });
    var focused = false, orderFocused = false, dialogFocused = false, baseStyle = frame.style.cssText, bodyOverflow;
    var focusHeight = 0, backdrop = null;
    function fitFocusedFrame() {
      if (docked && !focused) return;
      if (focused) {
        frame.style.width = 'min(1100px, calc(100vw - 16px))';
        frame.style.height = 'calc(100dvh - 24px)';
        return;
      }
      var top = Math.max(0, frame.getBoundingClientRect().top);
      frame.style.height = Math.max(480, window.innerHeight - top) + 'px';
    }
    function focusOrder(value) {
      if (focused === value) return;
      if (value) focusHeight = frame.getBoundingClientRect().height;
      focused = value;
      if (focused) {
        bodyOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        host.style.minHeight = focusHeight + 'px';
        backdrop = document.createElement('div');
        backdrop.style.cssText = 'position:fixed;inset:0;z-index:10009;background:rgba(0,0,0,.45)';
        document.body.append(backdrop);
        frame.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:10010;min-height:0;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.35);background:var(--karte,#fff)';
        fitFocusedFrame();
      } else {
        if (backdrop) { backdrop.remove(); backdrop = null; }
        host.style.minHeight = '';
        frame.style.cssText = docked ? 'height:600px;position:static' : baseStyle;
        fitFocusedFrame();
        document.body.style.overflow = bodyOverflow;
      }
    }
    window.addEventListener('resize', fitFocusedFrame);
    var banner = document.getElementById('env-banner');
    if (banner && window.ResizeObserver) new ResizeObserver(fitFocusedFrame).observe(banner);
    setTimeout(fitFocusedFrame, 0); setTimeout(fitFocusedFrame, 600);
    function renderMenuBadges() {
      var api = window.dlShopOrderFilters, counts = api.counts(latest, new Date(), calendar);
      var kiosk = document.getElementById('badges-abhol');
      if (context === 'kiosk' && kiosk) {
        kiosk.innerHTML = api.badges(counts.current, counts.pack, true) +
          (counts.overdue ? '<span class="k-tab-badge show badge-overdue" data-action="abhol:overdue" title="' + counts.overdue + ' überfällig">' + counts.overdue + '</span>' : '') +
          (counts.messages ? '<span class="k-tab-badge show badge-msg blink" title="' + counts.messages + ' ungelesene Nachrichten">' + counts.messages + '</span>' : '');
        kiosk.querySelectorAll('.menu-badge').forEach(function (badge) {
          badge.textContent = badge.classList.contains('pack') ? counts.pack : counts.current;
          badge.setAttribute('aria-label', badge.title);
          badge.classList.add('k-tab-badge', 'show');
        });
      } else {
        var tab = document.getElementById('cms-tab-orders');
        if (tab) {
          var badges = tab.querySelector('.shop-menu-totals');
          if (!badges) { badges = document.createElement('span'); badges.className = 'shop-menu-totals'; tab.append(badges); }
          badges.innerHTML = api.badges(counts.current, counts.pack, true);
        }
      }
    }
    function openHostMenu() {
      var dialog = document.createElement('dialog'); dialog.className = 'shop-host-dialog';
      dialog.innerHTML = '<header><h2>Bereiche / Einstellungen</h2><button type="button" aria-label="Menü schließen">Schließen</button></header><nav class="shop-host-links" aria-label="Bereiche"></nav>';
      dialog.querySelector('header button').onclick = function () { dialog.close(); };
      var links = dialog.querySelector('nav');
      var entries = context === 'kiosk' ? document.querySelectorAll('.k-tab,.k-header-acts > button,.k-header-acts > a') : document.querySelectorAll('.cms-tab,.cmsneu-kopf-acts > button,.cmsneu-kopf-acts > a');
      Array.prototype.forEach.call(entries, function (entry) {
        if (entry.style.display === 'none' || entry.hidden || entry.classList.contains('k-head-mehr')) return;
        var label = entry.querySelector('.lang');
        var text = entry.getAttribute('aria-label') || entry.title || (label ? label.textContent : entry.textContent).trim();
        if (!text) return;
        var button = document.createElement('button'); button.type = 'button'; button.textContent = text;
        button.onclick = function () { docked = false; frame.style.cssText = baseStyle; fitFocusedFrame(); entry.click(); dialog.close(); };
        links.append(button);
      });
      if (context !== 'kiosk') {
        var settings = document.createElement('button'); settings.textContent = 'Bestellschlusszeiten bearbeiten';
        settings.onclick = function () {
          docked = true; frame.style.cssText = 'height:600px;position:static';
          dialog.close();
          var cards = host.closest('#cms-panel-orders').querySelectorAll('.cms-card');
          if (cards[1]) cards[1].scrollIntoView({ block: 'start' });
        };
        links.append(settings);
      }
      dialog.addEventListener('close', function () { dialog.remove(); });
      document.body.append(dialog); dialog.showModal();
    }
    function send() {
      if (ready) frame.contentWindow.postMessage({ type: 'dl-shop-orders-data', orders: latest, calendar: calendar, expanded: expanded, theme: document.documentElement.dataset.theme }, location.origin);
      if (ready && calendarError) frame.contentWindow.postMessage({ type: 'dl-shop-calendar-error' }, location.origin);
    }
    new MutationObserver(send).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    window.addEventListener('message', function (event) {
      if (event.origin !== location.origin || event.source !== frame.contentWindow || !event.data) return;
      if (event.data.type === 'dl-shop-orders-ready') {
        ready = true; send();
        if(pendingOpen){frame.contentWindow.postMessage(pendingOpen,location.origin);pendingOpen=null;}
        if(pendingFilter){frame.contentWindow.postMessage({type:'dl-shop-orders-filter',filter:pendingFilter},location.origin);pendingFilter=null;}
        if(pendingPrint){frame.contentWindow.postMessage({type:'dl-shop-orders-print'},location.origin);pendingPrint=false;}
      }
      if (event.data.type === 'dl-shop-orders-changed') onChanged();
      if (event.data.type === 'dl-shop-orders-focus' && typeof event.data.focused === 'boolean') {
        if (event.data.modal === true) dialogFocused = event.data.focused;
        else orderFocused = event.data.focused;
        focusOrder(orderFocused || dialogFocused);
      }
      if (event.data.type === 'dl-shop-orders-expansion' && typeof event.data.expanded === 'boolean') expanded = event.data.expanded;
      if (event.data.type === 'dl-shop-orders-menu') openHostMenu();
      if (event.data.type === 'dl-shop-orders-theme') {
        window.dlConfirm({title:'Hell / Dunkel',msg:'Die Darstellung folgt der Hell-/Dunkeleinstellung deines Geräts. Der Dunkelmodus muss dafür im CMS freigegeben sein.',icon:'info',color:'var(--gr)',ok:'Verstanden',cancel:false});
      }
    });
    host.replaceChildren(frame);
    var card = host.closest('.cms-card');
    if (card) card.classList.add('shop-orders-card');
    setInterval(function () {
      renderMenuBadges();
      if (ready) frame.contentWindow.postMessage({ type: 'dl-shop-orders-tick' }, location.origin);
    }, 30000);
    return {
      update: function (orders) { latest = orders; send(); queueMicrotask(renderMenuBadges); },
      filter: function (filter) {
        pendingFilter = filter;
        if (ready) { frame.contentWindow.postMessage({ type: 'dl-shop-orders-filter', filter: filter }, location.origin); pendingFilter = null; }
      },
      print: function () { if (ready) frame.contentWindow.postMessage({ type: 'dl-shop-orders-print' }, location.origin); else pendingPrint=true; },
      error: function () { if (ready) frame.contentWindow.postMessage({ type: 'dl-shop-orders-error' }, location.origin); },
      expand: function (value) {
        expanded=value;
        if(ready)frame.contentWindow.postMessage({type:'dl-shop-orders-expand',expanded:expanded},location.origin);
      },
      open: function (id, tab) {
        var message={ type: 'dl-shop-orders-open', id: id, tab: tab || 'detail' };
        if (ready) frame.contentWindow.postMessage(message, location.origin);
        else pendingOpen=message;
      }
    };
  };
})();
