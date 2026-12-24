(function () {
  'use strict';
  window.dlMountShopOrders = function (host, onChanged, context) {
    var frame = document.createElement('iframe');
    frame.title = 'Gemeinsame Shop-Bestellverwaltung';
    frame.src = '/shop-admin.html?embed=orders&context='+(context==='kiosk'?'kiosk':'cms');
    frame.style.cssText = 'display:block;width:100%;min-width:0;grid-column:1 / -1;height:max(420px,calc(100dvh - 220px));border:0';
    frame.allow = 'camera';
    var latest = [], ready = false, expanded=false, pendingOpen=null;
    var focused = false, baseStyle = frame.style.cssText, bodyOverflow;
    function fitFocusedFrame() {
      if (!focused) return;
      var banner = document.getElementById('env-banner');
      var top = banner ? banner.getBoundingClientRect().height : 0;
      frame.style.top = top + 'px';
      frame.style.height = 'calc(100dvh - ' + top + 'px)';
    }
    function focusOrder(value) {
      if (focused === value) return;
      focused = value;
      if (focused) {
        bodyOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        frame.style.cssText = baseStyle + ';position:fixed;left:0;bottom:0;z-index:10010;min-height:0';
        fitFocusedFrame();
      } else {
        frame.style.cssText = baseStyle;
        document.body.style.overflow = bodyOverflow;
      }
    }
    window.addEventListener('resize', fitFocusedFrame);
    function send() {
      if (ready) frame.contentWindow.postMessage({ type: 'dl-shop-orders-data', orders: latest, expanded: expanded, theme: document.documentElement.dataset.theme }, location.origin);
    }
    new MutationObserver(send).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    window.addEventListener('message', function (event) {
      if (event.origin !== location.origin || event.source !== frame.contentWindow || !event.data) return;
      if (event.data.type === 'dl-shop-orders-ready') {
        ready = true; send();
        if(pendingOpen){frame.contentWindow.postMessage(pendingOpen,location.origin);pendingOpen=null;}
      }
      if (event.data.type === 'dl-shop-orders-changed') onChanged();
      if (event.data.type === 'dl-shop-orders-focus' && typeof event.data.focused === 'boolean') focusOrder(event.data.focused);
    });
    host.replaceChildren(frame);
    return {
      update: function (orders) { latest = orders; send(); },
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
