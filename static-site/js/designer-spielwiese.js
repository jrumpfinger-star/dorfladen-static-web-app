(function () {
  'use strict';
  var names = { weekly: 'Sammelflyer', drinks: 'Getränkeangebot' };
  if (!document.body.hasAttribute('data-playground-editor')) {
    var stage = document.querySelector('.playground-stage');
    var scale = document.getElementById('playground-scale');
    var reset = document.getElementById('playground-reset');
    var mobile = window.matchMedia('(max-width:599px)');
    var frames = new Map();
    var active = 'weekly';
    function show(kind) {
      if (!frames.has(kind)) {
        var frame = document.createElement('iframe');
        frame.className = 'playground-frame';
        frame.title = names[kind] + ' · bearbeitbares Beispiel';
        frame.src = '/designer-spielwiese-editor.html?example=' + kind;
        frames.set(kind, frame);
        stage.appendChild(frame);
      }
      active = kind;
      frames.forEach(function (frame, key) {
        frame.setAttribute('aria-hidden', String(key !== kind));
        frame.inert = key !== kind;
        frame.style.setProperty('--playground-scale', mobile.matches ? scale.value : '1');
      });
      document.querySelectorAll('[data-example]').forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.dataset.example === kind));
      });
    }
    document.querySelectorAll('[data-example]').forEach(function (button) {
      button.addEventListener('click', function () { show(button.dataset.example); });
    });
    scale.addEventListener('change', function () { show(active); });
    reset.addEventListener('click', function () {
      scale.value = '1';
      show(active);
    });
    window.addEventListener('message', function (event) {
      if (event.origin !== location.origin || !event.data || event.data.type !== 'designer-playground-saved') return;
      var source = Array.from(frames.values()).some(function (frame) { return frame.contentWindow === event.source; });
      if (source) {
        var status = document.getElementById('playground-status');
        status.hidden = false;
        status.textContent = 'Nur im Beispiel gespeichert. Keine Live-Daten geändert.';
      }
    });
    function updateViewport() {
      if (!mobile.matches) scale.value = '1';
      scale.parentElement.hidden = !mobile.matches;
      scale.disabled = !mobile.matches;
      reset.hidden = !mobile.matches;
      show(active);
    }
    mobile.addEventListener('change', updateViewport);
    updateViewport();
    return;
  }

  var M = window.AngeboteModel;
  var kind = new URLSearchParams(location.search).get('example') || 'weekly';
  if (!Object.prototype.hasOwnProperty.call(names, kind)) {
    throw new Error('Dieses Beispiel ist nicht verfügbar. Bitte die Spielwiese neu öffnen.');
  }
  function illustration(name, color, drinks) {
    var canvas = document.createElement('canvas');
    canvas.width = 360; canvas.height = 300;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f3f5ef'; ctx.fillRect(0, 0, 360, 300);
    ctx.fillStyle = color;
    if (drinks) {
      for (var n = 0; n < 3; n++) {
        var x = 70 + n * 82;
        ctx.fillRect(x + 15, 32, 24, 42);
        ctx.fillRect(x, 74, 54, 164);
        ctx.fillStyle = '#fffdf6'; ctx.fillRect(x + 4, 125, 46, 60);
        ctx.fillStyle = color;
      }
    } else {
      ctx.fillRect(74, 42, 212, 196);
      ctx.fillStyle = '#fffdf6'; ctx.fillRect(84, 105, 192, 68);
    }
    ctx.fillStyle = '#24362d'; ctx.font = '600 20px Arial'; ctx.textAlign = 'center';
    ctx.fillText(name, 180, 277, 335);
    return canvas.toDataURL('image/png');
  }
  function example() {
    var draft = M.blank(kind);
    var rows = kind === 'weekly'
      ? [['Buttertoast', 129, 179, '750 g', '#b57b36'], ['Nudeln', 99, 149, '500 g', '#bd442f'],
        ['Kaffee', 599, 799, '500 g', '#725138'], ['Apfelsaft', 149, 199, '1 l', '#467c3f'],
        ['Müsli', 249, 329, '500 g', '#a35477'], ['Reis', 179, 229, '1 kg', '#487da5']]
      : [['Mineralwasser', 649, 799, '12 × 0,7 l', '#3b7f9b'], ['Apfelschorle', 999, 1199, '20 × 0,5 l', '#537b37'],
        ['Zitronenlimonade', 1099, 1299, '12 × 1 l', '#a88a29'], ['Orangensaft', 1249, 1499, '6 × 1 l', '#b56b2c']];
    draft.title = kind === 'weekly' ? 'Wochenangebote · Spielwiese' : 'Getränkeangebote · Spielwiese';
    draft.valid_from = M.weekRange('this').from;
    draft.valid_to = M.weekRange('this').to;
    draft.items = rows.map(function (row, index) {
      var imageId = 'cms:spielwiese-' + kind + '-' + index;
      M.registerImage(imageId, illustration(row[0], row[4], kind === 'drinks'));
      return Object.assign(M.item(), {
        name: row[0], description: row[3], price_cents: row[1], old_price_cents: row[2],
        image_id: imageId,
        units: kind === 'drinks' ? [12, 20, 12, 6][index] : null,
        volume_ml: kind === 'drinks' ? [700, 500, 1000, 1000][index] : null,
        packaging: kind === 'drinks' ? 'Mehrweg' : '',
        deposit_cents: kind === 'drinks' ? [330, 310, 330, 240][index] : null
      });
    });
    if (kind === 'weekly') {
      var config = M.clone(window.WochenangeboteRenderer.CFG_DEFAULTS);
      config.plakatTemplate = 'classic-red';
      config.showTexture = false;
      config.plakat_showTexture = false;
      config.flyer_showTexture = false;
      draft.layout.cms = { config: config, plakat_article_overrides: {}, flyer_article_overrides: {} };
      draft.layout.template = config.plakatTemplate;
      draft.layout.density = 6;
    }
    M.applyTemplate(draft);
    M.ensureTargets(draft);
    return draft;
  }
  var action = { id: 'spielwiese-' + kind, data: example() };
  var nativeFetch = window.fetch.bind(window);
  var logo;
  function localLogo() {
    if (!logo) logo = new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () {
        var canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(M.problem('Das Beispiellogo konnte nicht vorbereitet werden.'));
        }, 'image/png');
      };
      image.onerror = function () { reject(M.problem('Das Beispiellogo konnte nicht geladen werden.')); };
      image.src = '/images/dorfladen-logo.png';
    });
    return logo.then(function (blob) { return new Response(blob, { headers: { 'Content-Type': 'image/png' } }); });
  }
  window.fetch = async function (input, options) {
    var request = new Request(input, options);
    var url = new URL(request.url);
    if (request.method === 'GET') {
      if (url.protocol === 'data:' || url.protocol === 'blob:') return nativeFetch(request);
      if (url.origin === location.origin && url.pathname === '/images/dorfladen-logo.png') return localLogo();
      if (url.origin === location.origin && url.pathname === '/api/cms-config') {
        return Response.json({ success: true, data: {
          design_config: M.clone(window.WochenangeboteRenderer.CFG_DEFAULTS), design_presets: {},
          plakat_article_overrides: {}, flyer_article_overrides: {}
        } });
      }
    }
    console.warn('[Designer-Spielwiese] Netzwerkzugriff gesperrt:', request.method, url.pathname);
    throw M.problem('Diese Live-Funktion ist in der Spielwiese gesperrt. Es wurden keine Live-Daten geändert.');
  };
  window.AngeboteDataverse = {
    settings: function () { return { scale_enabled: false, scale_scope: 'preview' }; },
    load: async function () { return [M.clone(action)]; },
    save: async function (current, draft) {
      M.validate(draft);
      action.data = M.clone(draft);
      document.body.dataset.exampleSaves = String(Number(document.body.dataset.exampleSaves || 0) + 1);
      window.parent.postMessage({ type: 'designer-playground-saved' }, location.origin);
      return M.clone(action);
    },
    productImage: async function () { throw M.problem('Bild-Uploads sind in der Spielwiese gesperrt. Bitte die mitgelieferten Beispielbilder verwenden.'); }
  };
  window.CMSAngebote = {
    mount: function (root, options) {
      async function open() {
        await options.preview(M.clone(action), 'design', function () {
          root.replaceChildren();
          var button = document.createElement('button');
          button.type = 'button'; button.textContent = names[kind] + ' erneut öffnen';
          button.addEventListener('click', function () { open().catch(M.error); });
          root.appendChild(button);
        });
        document.body.dataset.exampleReady = kind;
      }
      return { start: open, hasUnsavedChanges: function () { return false; } };
    }
  };
}());
