(function () {
  'use strict';
  var root = document.getElementById('an-root');
  if (!root) return;
  var M = window.AngeboteModel, D = window.AngeboteDesign;
  var record = null, data = null, config = null, design = null, dirty = false, busy = false;
  var step = 'articles', page = 0, selected = '', paint = 0, undo = [], redo = [];
  var designTarget = 'sheet', designItemId = '', pendingImages = new Map(), pendingImageUrls = new Map();
  var previewMode = 'paper';
  var overviewFilter = 'all';
  var weeklySurface = null, weeklySelectedElement = null;
  var actionSelection = null, actionSelectedIds = new Set(), actionMultiMode = false;
  var taskFrame = null;
  var stageMenu = null, anAspektFest = true;
  var objectTransaction = null;
  var pendingObjectGroup = '';
  var liveControl = null, liveValue = '', liveApplying = false;
  var cmsHost = null, cmsAction = null, cmsReturn = null, cmsDialog = null, cmsPlaceholder = null, cmsScrolled = false;
  var cmsTab = 'element', cmsPanel = null, cmsTabbar = null, cmsObserver = null, cmsNarrow = null;
  var cmsSession = null;
  var phoneSheetOpen = false, phoneSheetRest = 'peek';
  var roleNames = { brand: 'Marke', title: 'Überschrift', period: 'Zeitraum', footer: 'Fußzeile',
    name: 'Artikelname', pack: 'Gebinde', description: 'Beschreibung', price: 'Preis',
    old_price: 'Stattpreis', discount: 'Rabatt', deposit: 'Pfand', base: 'Literpreis', image: 'Bild', logo: 'Dorfladen-Logo', text: 'Eigener Text', shape: 'Fläche' };
  var $ = function (id) { return document.getElementById(id); };
  function phoneTargetIcon(target) {
    var icons = {
      sheet: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
      single: 'M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h6',
      drinks_sheet: 'M3 11h18v10H3zM6 11V6h3v5M6 6V3h3v3M15 11V6h3v5M15 6V3h3v3M7 15v2M12 15v2M17 15v2',
      drinks_single: 'M14 3H5v18h14V8zM14 3v5h5M10 11h3v2l1 2v3H9v-3l1-2z',
      scale: 'M3 4h18v13H3zM8 21h8M12 17v4M6 8h5M6 11h8',
      card: 'M3 3h18v18H3zM3 8h18M8 8v13M12 12h5M12 16h5'
    };
    var name = data.kind === 'drinks' && (target === 'sheet' || target === 'single') ? 'drinks_' + target : target;
    return '<svg data-phone-target-icon aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + icons[name] + '"/></svg>';
  }
  /* Der Normalzustand „Gespeichert · …“ braucht am Telefon keinen Platz; Warnungen bleiben sichtbar. */
  function setPhoneState(node, text) {
    if (!node) return;
    node.textContent = text || '';
    node.hidden = !text || /^Gespeichert\s·/.test(text);
  }
  function outputMode() { return cmsAction ? cmsTab === 'output' : step === 'output'; }
  function selectArticle(id) {
    if (!data.items.some(function (item) { return item.id === id; })) return;
    designItemId = id; selected = ''; weeklySelectedElement = null;
    if (designTarget === 'sheet') {
      var index = data.layout.pages.findIndex(function (entry) { return entry.elements.some(function (element) { return element.item_id === id; }); });
      if (index >= 0) page = index;
    }
    syncArticleNavigation(); renderInspector(); preview().catch(M.error);
  }
  function syncSelectedArticle() {
    var element = selection();
    if (element && element.item_id) designItemId = element.item_id;
  }
  function syncArticleNavigation() {
    var picker = $('an-design-item'), position = root.querySelector('[data-article-position]');
    if (!picker) return;
    var index = data.items.findIndex(function (item) { return item.id === designItemId; });
    if (index < 0 && data.items.length) { index = 0; designItemId = data.items[0].id; }
    picker.value = designItemId;
    var label = index < 0 ? 'Keine Artikel' : 'Artikel ' + (index + 1) + ' von ' + data.items.length;
    root.querySelectorAll('[data-article-position]').forEach(function (node) { node.textContent = label; });
    root.querySelectorAll('[data-motiv-position]').forEach(function (node) {
      node.textContent = index < 0 ? '–' : (index + 1) + ' / ' + data.items.length;
      node.setAttribute('aria-label', label);
    });
    var atStart = index <= 0, atEnd = index < 0 || index >= data.items.length - 1;
    root.querySelectorAll('[data-article-prev]').forEach(function (node) { node.disabled = atStart; });
    root.querySelectorAll('[data-article-next]').forEach(function (node) { node.disabled = atEnd; });
    root.querySelectorAll('[data-motiv-prev]').forEach(function (node) { node.disabled = atStart; });
    root.querySelectorAll('[data-motiv-next]').forEach(function (node) { node.disabled = atEnd; });
    var articleNavigation = designTarget !== 'sheet' && data.items.length > 1;
    var pageNavigation = designTarget === 'sheet' && data.layout.pages.length > 1;
    root.querySelectorAll('.an-article-navigation').forEach(function (node) { node.hidden = !articleNavigation; });
    var phoneNav = root.querySelector('.an-phone-nav');
    if (phoneNav) {
      phoneNav.hidden = outputMode() || !(articleNavigation || pageNavigation);
      phoneNav.querySelector('[data-phone-nav-group=article]').hidden = !articleNavigation;
      phoneNav.querySelector('[data-phone-nav-group=page]').hidden = !pageNavigation;
      phoneNav.querySelector('[data-phone-nav-label=article]').textContent = label;
      phoneNav.querySelector('[data-phone-nav-label=page]').textContent = 'Seite ' + (page + 1) + ' / ' + data.layout.pages.length;
      phoneNav.querySelector('[data-phone-nav=prev]').disabled = atStart;
      phoneNav.querySelector('[data-phone-nav=next]').disabled = atEnd;
      phoneNav.querySelector('[data-phone-nav=page-prev]').disabled = page === 0;
      phoneNav.querySelector('[data-phone-nav=page-next]').disabled = page >= data.layout.pages.length - 1;
    }
    if ($('an-cms-item')) $('an-cms-item').value = designItemId;
    syncOutput();
    syncMobileSelectionView();
  }
  function syncOutput() {
    root.dataset.outputMode = String(outputMode());
    root.querySelectorAll('[data-phone-mode]').forEach(function (button) {
      button.setAttribute('aria-pressed', String((button.dataset.phoneMode === 'output') === outputMode()));
    });
    var status = root.querySelector('[data-export-state]');
    if (status) {
      status.textContent = dirty ? 'Ungespeicherte Gestaltung · zum Sichern zurück zur Gestaltung.' : '';
      status.hidden = !dirty;
    }
    var download = root.querySelector('[data-cms-download]'), printButton = root.querySelector('[data-cms-print]');
    if (download) download.textContent = designTarget === 'sheet' ? 'Seite als PNG' : 'Als PNG speichern';
    if (printButton) printButton.textContent = designTarget === 'single' ? 'Diesen Artikel drucken / PDF'
      : designTarget === 'sheet' && data.layout.pages.length > 1 ? 'Drucken / PDF (alle ' + data.layout.pages.length + ' Seiten)' : 'Drucken / PDF';
    var outputTarget = root.querySelector('[data-output-target]');
    if (outputTarget) outputTarget.value = designTarget;
    var batch = root.querySelector('[data-cms-singles]');
    if (batch) batch.hidden = designTarget !== 'single';
    var printPage = root.querySelector('[data-cms-print-page]');
    if (printPage) {
      printPage.hidden = designTarget !== 'sheet' || data.layout.pages.length < 2;
      printPage.textContent = 'Nur diese Seite drucken (Seite ' + (page + 1) + ')';
    }
    var printAll = root.querySelector('[data-cms-print-all]');
    if (printAll) {
      printAll.hidden = designTarget !== 'single' || data.items.length < 2;
      printAll.textContent = 'Alle ' + data.items.length + ' Einzelflyer drucken';
    }
    var allPages = root.querySelector('[data-cms-all-pages]');
    if (allPages) allPages.hidden = designTarget !== 'sheet';
    syncDesignContext();
    var outputBar = root.querySelector('.an-output-bar'), outputControls = outputBar && outputBar.querySelector('.an-output-controls');
    var pageTools = $('an-page-tools');
    if (outputBar && pageTools && outputControls) {
      if (outputMode()) outputControls.append(pageTools);
      else if (outputBar.contains(pageTools)) root.querySelector('[data-task-panel=view],[data-editor-panel=view]').prepend(pageTools);
    }
    function syncDesignContext() {
      var status = root.querySelector('[data-action-design-context]');
      if (!status || !data) return;
      var names = { sheet: 'Sammelflyer', single: 'Einzelflyer', card: 'Homepage / Kiosk', scale: 'Waage' };
      var kind = designTarget === 'single' ? 'flyer' : 'plakat';
      var template = weeklyTarget() ? root.querySelector('[data-cms-variant][data-cms-kind=' + kind + '] option:checked')
        : root.querySelector('[data-style=template] option:checked');
      var layout = weeklyTarget() ? M.cmsFor(data, designTarget).config[kind + 'Template'] : controlLayout().template;
      var origin = M.designProvenanceState(data.layout, designTarget);
      status.textContent = names[designTarget] + ' · Aussehen: ' + (template ? template.textContent : layout)
        + (origin.known ? ' · Eigene Vorlage: ' + origin.label : '');
      var button = $('an-defaults'); if (button) button.hidden = outputMode();
      refreshPresetPicker().catch(function (error) { console.warn('[Angebote] Eigene Vorlagen', error); });
    }
    if (!cmsAction) {
      var bar = root.querySelector('.an-output-bar'), picker = $('an-design-item-wrap');
      if (bar) {
        bar.hidden = !outputMode();
        if (outputMode()) bar.querySelector('.an-output-controls').append(picker);
        else if (bar.contains(picker)) root.querySelector('[data-editor-panel=element]').prepend(picker);
      }
    }
    var zoom = root.querySelector('.an-zoombar'), zoomDock = outputBar && outputBar.querySelector('.an-output-zoom');
    if (zoom && zoomDock && root.classList.contains('an-cms-phone') && outputMode()) {
      if (!zoom._outputHome) {
        zoom._outputHome = document.createComment('output-zoom');
        zoom.before(zoom._outputHome);
      }
      zoomDock.append(zoom);
    } else if (zoom && zoom._outputHome && zoom._outputHome.isConnected) {
      zoom._outputHome.replaceWith(zoom);
      zoom._outputHome = null;
    }
  }
  function weeklyTarget() { return !!data.layout.cms && !M.isScaleTarget(designTarget); }
  function weeklyScaleValue() {
    var entry = weeklySelectedElement;
    if (!entry || !entry.itemId || !entry.group) return null;
    var item = data.items.find(function (candidate) { return candidate.id === entry.itemId; });
    if (!item) return null;
    var defaults = M.weeklyDefaults(entry.group, data, designTarget);
    var overrides = M.cmsFor(data, designTarget)[entry.group] || {};
    var current = overrides[M.weeklyKey(item)];
    var effective = Object.assign(defaults, M.clone(current || {}));
    var fields = M.weeklyFields(effective, entry);
    return fields && fields.scale ? Number(fields.obj[fields.scale] == null ? 100 : fields.obj[fields.scale]) : null;
  }
  function objectScaleValue() {
    if (weeklyTarget()) return weeklyScaleValue();
    var element = selection();
    return element ? M.elementScale(data, designTarget, element, elements()) : null;
  }
  function setObjectScale(percent) {
    if (weeklyTarget()) {
      var entry = weeklySelectedElement;
      if (!entry) throw new Error('Bitte zuerst ein einzelnes Gestaltungselement auswählen.');
      var override = M.weeklyOverride(data, entry.itemId, entry.group, designTarget);
      var fields = M.weeklyFields(override, entry);
      if (!fields || !fields.scale) throw new Error('Für dieses Vorschau-Element gibt es keine Objektskalierung.');
      fields.obj[fields.scale] = Math.max(40, Math.min(180, Number(percent)));
    } else {
      var element = selection();
      if (!element) throw new Error('Bitte zuerst ein Gestaltungselement auswählen.');
      M.setElementScale(data, designTarget, element, elements(), percent);
    }
    changed(); preview().catch(M.error);
  }
  function controlLayout() {
    var layout = M.clone(data.layout);
    if (layout.cms && !M.isScaleTarget(designTarget)) layout.cms = M.clone(M.cmsFor(data, designTarget));
    if (M.isScaleTarget(designTarget)) delete layout.cms;
    return designTarget !== 'sheet' && !weeklyTarget() ? Object.assign(layout, M.styleOf(layout, designTarget)) : layout;
  }
  function header(title) {
    return '<header class="an-head"><div><small>DORFLADEN · WOCHEN- UND GETRÄNKEANGEBOTE</small><h1>' + M.esc(title) + '</h1></div>'
      + '</header>' + (config && !config.scale_enabled ? '<p class="an-note">'
        + (cmsAction ? 'Kein echter Waagenversand aus dieser Umgebung.' : 'Vorschauumgebung · Feature-Entwürfe sind getrennt gespeichert. Kein echter Waagenversand aus dieser Umgebung.') + '</p>' : '');
  }
  function lock(value) {
    busy = value; root.setAttribute('aria-busy', String(value));
    root.querySelectorAll('button,input,select,textarea').forEach(function (el) {
      if (value) { el.dataset.wasDisabled = el.disabled ? 'true' : 'false'; el.disabled = true; }
      else if (el.dataset.wasDisabled != null) { el.disabled = el.dataset.wasDisabled === 'true'; delete el.dataset.wasDisabled; }
    });
  }
  async function run(fn) {
    if (busy) return;
    lock(true);
    try { await fn(); } catch (e) {
      if (data && $('an-state')) $('an-state').textContent = dirty ? 'Nicht gespeichert · Änderungen bleiben erhalten' : 'Vorgang nicht abgeschlossen · gespeicherter Stand bleibt erhalten';
      await M.error(e);
    } finally { lock(false); }
  }
  function changed() {
    dirty = true;
    var status = $('an-state');
    if (status) status.textContent = cmsAction ? 'Gestaltung geändert · noch nicht gespeichert' : 'Entwurf geändert · noch nicht gespeichert oder veröffentlicht';
    var phoneStatus = root.querySelector('[data-phone-state]');
    if (phoneStatus && status) setPhoneState(phoneStatus, status.textContent);
    root.querySelectorAll('[data-history="undo"]').forEach(function (button) { button.disabled = !undo.length; });
    root.querySelectorAll('[data-history="redo"]').forEach(function (button) { button.disabled = !redo.length; });
    root.querySelectorAll('[data-motiv-history="undo"]').forEach(function (button) { button.disabled = !undo.length; });
    root.querySelectorAll('[data-motiv-history="redo"]').forEach(function (button) { button.disabled = !redo.length; });
    root.querySelectorAll('[data-phone-history="undo"]').forEach(function (button) { button.disabled = !undo.length; });
    root.querySelectorAll('[data-phone-history="redo"]').forEach(function (button) { button.disabled = !redo.length; });
    syncOutput();
  }
  function checkpoint() { if (objectTransaction || liveApplying) return; liveControl = null; undo.push(M.clone(data)); if (undo.length > 30) undo.shift(); redo = []; }
  function edit(fn, free) {
    if (outputMode()) return;
    checkpoint(); fn(); if (free && designTarget === 'sheet') data.layout.mode = 'free'; changed(); preview().catch(M.error);
  }
  async function changeSheetStructure(target) {
    var key = target.dataset.style || 'density', value = target.value;
    if (key === 'density' && Number(value) === data.layout.density) return;
    if (data.layout.mode === 'free' && !(await M.dialog('Sammelflyer neu anordnen?',
      'Der neue Stil oder die geänderte Artikelzahl ordnet den Sammelflyer neu an. Freie Positionen und eigene Elemente werden ersetzt. Alle Artikel und anderen Ausgabeziele bleiben erhalten. Mit Rückgängig kannst du die bisherige Gestaltung wiederherstellen.',
      'Neu anordnen'))) {
      if (target.hasAttribute('data-meta-density')) target.value = String(data.layout.density);
      await preview(); return;
    }
    checkpoint();
    Object.keys(data.layout.targets || {}).forEach(function (other) {
      if (!data.layout.target_styles || !data.layout.target_styles[other]) M.setTargetStyle(data.layout, other, function () {});
    });
    if (key === 'density') data.layout.density = Number(value);
    else D.change(data.layout, target);
    M.applyTemplate(data); page = 0; selected = ''; actionSelectedIds.clear();
    changed();
    var strip = root.querySelector('.an-meta-strip'); if (strip) metaRefresh(strip);
    renderInspector(); await preview();
  }
  function removalAction() {
    if (outputMode()) return null;
    if (weeklyTarget()) return weeklySurface ? weeklySurface.removal() : null;
    var element = selection();
    if (!canRemoveElement(element) || actionMultiMode || actionSelectedIds.size > 1) return null;
    var button = root.querySelector('[data-element-action=delete]');
    return button && !button.disabled ? { label: (roleNames[element.type] || 'Element') + ' entfernen', run: function () { button.click(); } } : null;
  }
  async function discard() {
    return !dirty || await M.dialog('Ungespeicherte Änderungen', 'Möchtest du die Änderungen verwerfen? Der zuletzt gespeicherte Stand bleibt erhalten.', 'Änderungen verwerfen');
  }
  /* F72 Android-Zurück: Editor und offenes Werkzeugblatt sind Ebenen im Browserverlauf. Zurück schließt zuerst
     einen offenen Dialog, dann das Blatt, dann den Editor (mit Rückfrage bei ungespeicherten Änderungen),
     statt die Seite zu verlassen. Eigene Schließwege geben ihre Einträge über dropLayer wieder frei. */
  var layers = [], expectedPops = 0, deferredLayers = [];
  function pushLayer(name) {
    if (layers.indexOf(name) >= 0) return;
    layers.push(name);
    /* Läuft noch ein history.go(), wird der Eintrag erst danach angelegt; sonst landet er in der Vorwärtsliste und Zurück verlässt die Seite. */
    if (expectedPops) { deferredLayers.push(name); return; }
    try { history.pushState({ angeboteLayer: name }, ''); } catch (e) { layers.pop(); }
  }
  function dropLayer(name) {
    var index = layers.lastIndexOf(name); if (index < 0) return;
    var real = layers.splice(index).filter(function (layer) {
      var pending = deferredLayers.indexOf(layer);
      if (pending < 0) return true;
      deferredLayers.splice(pending, 1); return false;
    });
    if (!real.length) return;
    expectedPops++; history.go(-real.length);
  }
  function flushLayers() {
    deferredLayers.splice(0).forEach(function (name) {
      try { history.pushState({ angeboteLayer: name }, ''); } catch (e) { layers.splice(layers.lastIndexOf(name), 1); }
    });
  }
  function nestedDialog() {
    var open = Array.prototype.filter.call(document.querySelectorAll('dialog[open]'), function (dlg) {
      return dlg !== cmsDialog && !dlg.classList.contains('an-capture-suspended')
        && (!cmsDialog || (cmsDialog.compareDocumentPosition(dlg) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    return open.length ? open[open.length - 1] : null;
  }
  function closeSheet() {
    var bar = root.querySelector('.an-motiv-bar');
    if (bar && bar._motivSetOpen) bar._motivSetOpen(false);
  }
  window.addEventListener('popstate', function () {
    if (expectedPops) { expectedPops--; if (!expectedPops) flushLayers(); return; }
    if (!layers.length) return;
    var name = layers.pop(), nested = nestedDialog();
    if (!nested && name === 'sheet') { closeSheet(); return; }
    pushLayer(name);
    if (nested) { if (nested.dispatchEvent(new Event('cancel', { cancelable: true }))) nested.close(); return; }
    run(cmsAction ? closeCmsPreview : overview);
  });
  async function overview() {
    if (!(await discard())) return;
    dropLayer('editor');
    if (taskFrame) { taskFrame.destroy(); taskFrame = null; }
    root.classList.remove('an-task-editor', 'an-cms-phone', 'an-phone-design', 'an-desktop-design'); root.style.removeProperty('height');
    data = null; record = null; dirty = false; paint++;
    root.innerHTML = header('Angebote. Gemeinsam gestalten.') + '<p role="status">Die Angebote werden geladen …</p>';
    var result = await M.request('/api/angebote-verwaltung');
    config = result.config;
    var legacy = [], legacyError = '';
    try { var old = await M.request('/api/angebote'); legacy = Array.isArray(old) ? old : old.data || []; }
    catch (e) { console.error('[Angebote] Altbestand', e); legacyError = 'Die bisherigen Angebote konnten nicht geladen werden. Der bisherige CMS-Editor bleibt erreichbar.'; }
    root.innerHTML = header('Angebote. Gemeinsam gestalten.')
      + (cmsHost ? '<button id="an-cms-back">Zur gemeinsamen Aktionsübersicht</button>' : '')
      + '<div class="an-overview-toolbar"><h2>Deine Aktionen</h2><div class="an-actions"><button class="an-primary" data-new="weekly">+ Wochenaktion anlegen</button>'
      + '<button data-new="drinks">+ Getränkeaktion anlegen</button></div></div>'
      + '<nav class="an-tabs an-week-filter" aria-label="Aktionszeitraum">' + [['current', 'Diese Woche'], ['next', 'Nächste Woche'], ['all', 'Alle']].map(function (filter) {
        return '<button data-overview-filter="' + filter[0] + '" aria-pressed="' + (overviewFilter === filter[0]) + '">' + filter[1] + '</button>';
      }).join('') + '</nav><div class="an-list an-action-list">' + (result.actions.length ? result.actions.map(function (head) {
        var d = head.draft, pub = head.published_summary;
        return '<article class="an-card an-action-row" data-action-id="' + head.id + '" data-valid-from="' + d.valid_from + '" data-valid-to="' + d.valid_to + '"><div class="an-action-summary"><h3>' + M.esc(d.title || 'Unbenannter Entwurf')
          + '</h3><p class="an-muted">' + (d.kind === 'drinks' ? 'Getränke' : 'Wochenangebote') + ' · ' + M.date(d.valid_from) + ' – ' + M.date(d.valid_to) + ' · ' + d.items.length + ' Artikel'
          + ' · ' + (pub ? 'Freigegeben · Änderungen bleiben Entwurf' : 'Entwurf · nicht für Kunden sichtbar') + '</p></div>'
          + '<div class="an-actions" aria-label="Aktionsfunktionen"><button data-open="' + head.id + '">Bearbeiten</button>'
          + '<button data-preview-action="' + head.id + '">Vorschau</button><button data-share-action="' + head.id + '">Teilen</button><button data-scale-action="' + head.id + '">Waage</button>'
          + '<button data-duplicate="' + head.id + '">Duplizieren</button><button data-delete-action="' + head.id + '" aria-label="Aktion löschen" title="Aktion löschen">×</button></div></article>';
      }).join('') : '<p>Noch keine neuen Aktionen. Beginne mit einer Wochen- oder Getränkeaktion.</p>') + '</div>'
      + '<p id="an-filter-empty" class="an-muted" hidden>Keine Aktionen in diesem Zeitraum.</p>'
      + '<details class="an-legacy-links"><summary>Bestehende Angebote und Designstandards</summary><p>Die bisherigen Aktionen und deren Design bleiben unverändert.</p>'
      + (legacyError ? '<p class="an-status an-error" role="alert">' + legacyError + '</p>' : '<p>' + legacy.length + ' bestehende Angebotsartikel gefunden.</p>')
      + '<a class="an-btn" id="an-legacy" href="/cms.html?tab=ang">Bisherige Angebote öffnen</a>'
      + '<a class="an-btn" href="/cms.html?tab=cfg&amp;flyer=drinks">Getränkeflyer-Designstandards</a></details>';
    function filterRows() {
      var range = M.weekRange(overviewFilter), start = range.from, end = range.to, visible = 0;
      root.querySelectorAll('[data-action-id]').forEach(function (row) {
        row.hidden = overviewFilter !== 'all' && (!row.dataset.validFrom || !row.dataset.validTo || row.dataset.validFrom > end || row.dataset.validTo < start);
        if (!row.hidden) visible++;
      });
      root.querySelectorAll('[data-overview-filter]').forEach(function (button) { button.setAttribute('aria-pressed', String(button.dataset.overviewFilter === overviewFilter)); });
      $('an-filter-empty').hidden = visible > 0 || !result.actions.length;
    }
    root.querySelectorAll('[data-overview-filter]').forEach(function (button) { button.onclick = function () { overviewFilter = button.dataset.overviewFilter; filterRows(); }; });
    filterRows();
    root.querySelectorAll('[data-preview-action],[data-share-action],[data-scale-action],[data-delete-action]').forEach(function (button) {
      button.onclick = function () { run(async function () {
        var id = button.dataset.previewAction || button.dataset.shareAction || button.dataset.scaleAction || button.dataset.deleteAction;
        var head = result.actions.find(function (action) { return action.id === id; });
        if (button.dataset.deleteAction) {
          if (!(await M.dialog('Aktion löschen?', '„' + head.draft.title + '“ und die Homepagefreigabe werden entfernt. Bereits an die Waage gesendete Bilder bleiben dort erhalten und müssen bei Bedarf im Bereich Werbebilder entfernt werden.', 'Aktion löschen'))) return;
          await M.request('/api/angebote-verwaltung/' + id + '?action=delete', M.json('POST', { version: head.version }));
          await overview(); return;
        }
        if (button.dataset.scaleAction) { await open(id); await scale(); return; }
        await previewAction(head.draft, !!button.dataset.shareAction);
      }); };
    });
    root.querySelectorAll('[data-new]').forEach(function (b) { b.onclick = function () { run(function () { return create(b.dataset.new); }); }; });
    if ($('an-cms-back')) $('an-cms-back').onclick = function () { cmsHost.start(); };
    root.querySelectorAll('[data-open]').forEach(function (b) { b.onclick = function () { run(function () { return open(b.dataset.open); }); }; });
    root.querySelectorAll('[data-duplicate]').forEach(function (b) {
      b.onclick = function () { run(async function () {
        var res = await M.request('/api/angebote-verwaltung/' + b.dataset.duplicate + '?action=duplicate', M.json('POST', {}));
        await open(res.action.id);
      }); };
    });
  }
  async function shareDialog(draft, canvases) {
    var blobs = [];
    for (var canvas of canvases) {
      var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/png'); });
      if (!blob) throw M.problem('Das Vorschaubild konnte nicht erstellt werden. Bitte erneut versuchen.');
      blobs.push(blob);
    }
    var files = blobs.map(function (blob, index) { return new File([blob], 'Angebot-' + (index + 1) + '.png', { type: 'image/png' }); });
    var message = '🏷️ *' + draft.title + '*\n_Gültig ' + M.date(draft.valid_from) + ' – ' + M.date(draft.valid_to) + '_';
    var mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    // Wie früher zuerst das System-Teilen-Menü (öffnet die WhatsApp-App); der Dialog ist nur der Ausweichweg.
    // Ohne Freigabe-Oberfläche (z. B. Desktop ohne Share-Sheet, Kiosk) bleibt navigator.share
    // sonst ewig ausstehend und sperrt die ganze Verwaltung - deshalb Zeitlimit + canShare-Prüfung.
    var note = '', sharePending = null;
    if (navigator.share) {
      /* Immer versuchen (wie früher); ohne Freigabe-Oberfläche (Kiosk, Desktop
         ohne Share-Sheet) bleibt navigator.share sonst ewig ausstehend und
         sperrt die ganze Verwaltung - deshalb das Zeitlimit. */
      sharePending = navigator.share({ files: files, text: message, title: draft.title });
      sharePending.catch(function () {}); /* unbehandelte Ablehnung vermeiden */
      var outcome = await Promise.race([
        sharePending.then(function () { return 'ok'; }, function (error) { return error && error.name === 'AbortError' ? 'abort' : 'error'; }),
        new Promise(function (resolve) { setTimeout(function () { resolve('timeout'); }, 5000); })
      ]);
      if (outcome === 'ok' || outcome === 'abort') return;
      note = 'Das Teilen-Menü ist hier nicht verfügbar. Bitte eine der Möglichkeiten unten wählen.';
    }
    var urls = blobs.map(function (blob) { return URL.createObjectURL(blob); });
    var appLink = mobile ? 'https://wa.me/?text=' + encodeURIComponent(message) : 'whatsapp://send?text=' + encodeURIComponent(message);
    var webLink = 'https://web.whatsapp.com/send?text=' + encodeURIComponent(message);
    var canCopy = !mobile && !!(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem);
    var dialog = document.createElement('dialog'); dialog.className = 'an-dialog an-share';
    dialog.setAttribute('aria-label', 'Angebot teilen');
    dialog.innerHTML = '<div class="an-dialog-top"><h2>Angebot teilen</h2><button type="button" data-share-close aria-label="Schließen">×</button></div>'
      + '<div class="an-share-pages">' + urls.map(function (url) { return '<img alt="" src="' + url + '">'; }).join('') + '</div>'
      + '<p class="an-muted" data-share-status role="status"></p>'
      + '<div class="an-actions an-share-actions">'
      + (canCopy ? blobs.map(function (blob, index) {
        return '<button type="button" class="an-primary" data-share-copy="' + index + '">'
          + (blobs.length > 1 ? 'Seite ' + (index + 1) + ' kopieren' : 'Bild kopieren & WhatsApp öffnen') + '</button>'; }).join('') : '')
      + '<button type="button"' + (canCopy ? '' : ' class="an-primary"') + ' data-share-whatsapp>WhatsApp öffnen</button>'
      + '<button type="button" data-share-download>Herunterladen</button>'
      + (mobile ? '' : '<button type="button" data-share-web>WhatsApp Web</button>') + '</div>';
    var status = dialog.querySelector('[data-share-status]');
    function say(text) { status.textContent = text; }
    say(note);
    function open(link) {
      var anchor = document.createElement('a'); anchor.href = link; anchor.rel = 'noopener';
      if (/^https?:/.test(link)) anchor.target = '_blank';
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
    }
    dialog.addEventListener('close', function () { urls.forEach(function (url) { URL.revokeObjectURL(url); }); dialog.remove(); });
    dialog.addEventListener('click', async function (event) {
      var button = event.target.closest('button'); if (!button) return;
      if (button.hasAttribute('data-share-close')) { dialog.close(); return; }
      if (button.hasAttribute('data-share-copy')) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobs[Number(button.dataset.shareCopy)] })]);
          say('Bild kopiert – in WhatsApp mit Strg+V einfügen.');
          if (blobs.length === 1) open(appLink);
        } catch (error) { say('Das Bild konnte nicht kopiert werden. Bitte „Herunterladen“ verwenden.'); }
        return;
      }
      if (button.hasAttribute('data-share-whatsapp')) { open(appLink); return; }
      if (button.hasAttribute('data-share-web')) { open(webLink); return; }
      if (button.hasAttribute('data-share-download')) {
        files.forEach(function (file, index) {
          var link = document.createElement('a'); link.href = urls[index]; link.download = file.name; link.click();
        });
        say('Heruntergeladen – in WhatsApp als Bild anhängen.');
      }
    });
    document.body.appendChild(dialog); dialog.showModal();
    /* Liefert das Teilen-Menü doch noch (z. B. nach dem Zeitlimit), schließt der
       Ausweich-Dialog automatisch. */
    if (sharePending) sharePending.then(function () { if (dialog.open) dialog.close(); }, function () {});
  }
  async function previewAction(draft, share) {
    var canvases = await M.preflight(draft);
    if (share) { await shareDialog(draft, canvases); return; }
    var dialog = document.createElement('dialog'); dialog.className = 'an-dialog an-action-preview';
    dialog.setAttribute('aria-label', 'Aktionsvorschau');
    dialog.innerHTML = '<div class="an-dialog-top"><h2>' + M.esc(draft.title) + '</h2><button aria-label="Vorschau schließen">×</button></div><div class="an-preview-pages"></div>';
    canvases.forEach(function (canvas) { dialog.querySelector('.an-preview-pages').appendChild(canvas); });
    dialog.querySelector('button').onclick = function () { dialog.close(); };
    dialog.addEventListener('close', function () { dialog.remove(); });
    document.body.appendChild(dialog); dialog.showModal();
  }
  async function create(kind) {
    if (cmsHost && !new URLSearchParams(location.search).has('bestand')) {
      await cmsHost.capture(null, kind); return;
    }
    var response = await M.request('/api/angebote-verwaltung?view=design'); design = response.design;
    record = null; data = M.blank(kind, design[kind], { large: design.scale_large });
    if (kind === 'drinks' && design.drinks_single) M.inheritTargetStyle(data.layout, 'single', design.drinks_single);
    M.applyTemplate(data);
    if (kind === 'weekly') await M.adoptWeekly(data);
    M.rememberDesign(data);
    dirty = true; undo = []; redo = []; step = 'articles'; page = 0; selected = ''; designTarget = 'card'; designItemId = '';
    if (kind === 'weekly') designTarget = 'sheet';
    pendingImages.clear(); pendingImageUrls.clear(); previewMode = 'paper'; renderEditor();
  }
  async function open(id) {
    var response = await M.request('/api/angebote-verwaltung/' + id);
    record = response.action; config = response.config; data = M.clone(record.draft);
    var targets = data.layout.targets || {};
    dirty = ['card', 'single', 'scale'].some(function (target) { return !targets[target] || targets[target].length !== data.items.length; });
    M.ensureTargets(data);
    undo = []; redo = []; step = 'articles'; page = 0; selected = ''; designTarget = 'card';
    designItemId = data.items[0] ? data.items[0].id : ''; pendingImages.clear(); pendingImageUrls.clear();
    previewMode = 'paper'; renderEditor();
    await loadMissingImages();
  }
  function field(label, prop, value, type, extra) {
    return '<label class="an-field"><span>' + label + '</span><input data-prop="' + prop + '" type="' + (type || 'text')
      + '" value="' + M.esc(value == null ? '' : value) + '" ' + (extra || '') + '></label>';
  }
  function renderItems() {
    var host = $('an-items');
    host.innerHTML = data.items.map(function (it, i) {
      var source = pendingImageUrls.get(it.id) || (it.image_id ? '/api/angebote-bilder/' + encodeURIComponent(it.image_id) : '');
      return '<article class="an-item" data-item-id="' + it.id + '">'
        + (source ? '<img class="an-item-thumb" data-image-id="' + M.esc(it.image_id) + '" alt="Artikelbild">' : '<span class="an-item-thumb an-no-image" aria-hidden="true">Bild</span>')
        + '<div class="an-item-main an-sr-only"><strong>' + M.esc(it.name || 'Neuer Artikel ' + (i + 1)) + '</strong>'
        + '<small>' + M.esc(it.article_number || 'ohne Artikelnummer') + (it.barcode ? ' · EAN ' + M.esc(it.barcode) : '')
        + ' · ' + (it.price_cents == null ? 'Preis offen' : M.money(it.price_cents) + ' €')
        + (data.kind === 'drinks' && it.price_cents != null && it.units && it.volume_ml
          ? ' · <span data-unit-price>' + M.money(M.base(it)) + ' €/l</span>' : '') + '</small></div>'
        + '<button type="button" data-edit-item="' + it.id + '" aria-label="Bild und weitere Details bearbeiten: ' + M.esc(it.name || 'Neuer Artikel') + '">Bild</button>'
        + '<details class="an-item-menu"><summary aria-label="Weitere Artikelaktionen">⋯</summary><div>'
        + '<button type="button" data-highlight="' + it.id + '" aria-pressed="' + it.highlight + '">' + (it.highlight ? '★ Hervorgehoben' : '☆ Hervorheben') + '</button>'
        + '<button type="button" data-up="' + it.id + '"' + (i === 0 ? ' disabled' : '') + '>↑ Nach oben</button>'
        + '<button type="button" data-remove="' + it.id + '">Entfernen</button></div></details>'
        + '<div class="an-item-fields">'
        + field('Artikelname', 'name', it.name, 'text', 'maxlength="160"')
        + field('Angebotspreis €', 'price_cents', it.price_cents == null ? '' : M.money(it.price_cents), 'text', 'inputmode="decimal"')
        + field('Stattpreis / UVP €', 'old_price_cents', it.old_price_cents == null ? '' : M.money(it.old_price_cents), 'text', 'inputmode="decimal"')
        + field('Beschreibung / Inhalt', 'description', it.description, 'text', 'maxlength="500"')
        + field('EAN / Strichcode', 'barcode', it.barcode, 'text', 'maxlength="80"')
        + '</div><p class="an-item-values" data-item-values></p>'
        + '<details class="an-item-extra"><summary>' + (data.kind === 'drinks' ? 'Gebinde, Pfand und Kennungen' : 'Artikelnummer und EAN') + '</summary><div class="an-fields">'
        + field('Artikelnummer', 'article_number', it.article_number, 'text', 'maxlength="80"')
        + (data.kind === 'drinks'
          ? field('Anzahl Flaschen / Einheiten', 'units', it.units, 'number', 'min="1" step="1"')
            + field('Liter je Einheit', 'volume_ml', M.litres(it.volume_ml), 'text', 'inputmode="decimal"')
            + '<label class="an-field"><span>Gebindeart</span><select data-prop="packaging"><option value="">Bitte wählen</option>'
            + ['Mehrweg', 'Einweg', 'Dose', 'Flasche', 'Kiste', 'Karton', 'Fass'].map(function (value) {
              return '<option' + (it.packaging === value ? ' selected' : '') + '>' + value + '</option>';
            }).join('') + '</select></label>'
            + '<label class="an-field"><span>Pfandentscheidung</span><select data-prop="deposit_mode"><option value="">Bitte wählen</option>'
            + '<option value="yes"' + (!it.deposit_free && it.deposit_cents > 0 ? ' selected' : '') + '>Mit Pfand</option>'
            + '<option value="no"' + (it.deposit_free ? ' selected' : '') + '>Pfandfrei</option></select></label>'
            + field('Gesamtpfand €', 'deposit_cents', it.deposit_cents == null ? '' : M.money(it.deposit_cents), 'text', 'inputmode="decimal"' + (it.deposit_free ? ' disabled' : ''))
          : '') + '</div></details></article>';
    }).join('') || '<p>Noch keine Artikel ausgewählt.</p>';
    data.items.forEach(function (it) { updateItemValues(host.querySelector('[data-item-id="' + it.id + '"]'), it); });
    host.querySelectorAll('img[data-image-id]').forEach(loadThumbnail);
  }
  async function loadThumbnail(element) {
    try {
      var image = await M.image(element.dataset.imageId);
      if (!element.isConnected) return;
      var canvas = document.createElement('canvas'), scale = Math.min(1, 320 / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      element.src = canvas.toDataURL('image/png');
    } catch (error) {
      if (!element.isConnected) return;
      element.alt = 'Bild konnte nicht geladen werden';
      console.warn('[Angebote] Bildvorschau', error);
    }
  }
  function updateItemValues(row, it) {
    row.querySelector('.an-item-main strong').textContent = it.name || 'Neuer Artikel';
    row.querySelector('.an-item-main small').textContent = (it.article_number || 'ohne Artikelnummer')
      + (it.barcode ? ' · EAN ' + it.barcode : '');
    var discount = M.savings(it), values = row.querySelector('[data-item-values]');
    values.textContent = (it.retail_price_cents == null ? '' : 'Stamm-VK: ' + M.money(it.retail_price_cents) + ' € · ')
      + (discount ? 'Rabatt: −' + discount + ' %' : 'Rabatt: —');
    if (data.kind === 'drinks') {
      var base = M.base(it), hint = document.createElement('span');
      hint.dataset.unitPrice = ''; hint.textContent = ' · Literpreis: ' + (base == null ? '—' : M.money(base) + ' €/l') + ' · ohne Pfand';
      values.appendChild(hint);
    }
    var option = $('an-design-item') && Array.from($('an-design-item').options).find(function (entry) { return entry.value === it.id; });
    if (option) option.textContent = it.name || 'Neuer Artikel';
  }
  async function loadMissingImages() {
    var missing = data.items.filter(function (it) { return !it.image_id && (it.article_number || it.barcode); });
    if (!missing.length) return;
    var status = $('an-image-status'); status.textContent = 'Fehlende Artikelbilder werden automatisch gesucht …';
    try {
      var results = await lookupMasterImages(missing), found = 0;
      for (var it of missing) {
        var blob = imageForMaster(results, it);
        if (blob) { it.image_id = await upload(blob); changed(); found++; }
      }
      status.textContent = found + ' Artikelbilder übernommen.'
        + (found < missing.length ? ' Für ' + (missing.length - found) + ' Artikel wurde kein Bild gefunden. Du kannst es über „Bild“ ergänzen.' : '');
      renderItems(); await preview();
    } catch (error) {
      status.textContent = 'Die automatische Bildsuche ist fehlgeschlagen. Bitte den Entwurf erneut öffnen oder über „Bild“ erneut suchen.';
      throw error;
    }
  }
  function parseMasterPack(value) {
    var match = /(\d+)\s*[x×]\s*(\d+(?:[,.]\d+)?)\s*(ml|cl|l)?/i.exec(String(value || ''));
    if (!match) return {};
    var factor = /^(?:ml)$/i.test(match[3] || '') ? 1 : /^(?:cl)$/i.test(match[3] || '') ? 10 : 1000;
    var packaging = /mehrweg/i.test(value) ? 'Mehrweg' : /dose/i.test(value) ? 'Dose' : /einweg/i.test(value) ? 'Einweg' : /kiste/i.test(value) ? 'Kiste' : '';
    return { units: Number(match[1]), volume_ml: Math.round(Number(match[2].replace(',', '.')) * factor), packaging: packaging };
  }
  function readVolume(input) {
    var ml = M.millilitres(input.value), invalid = input.value.trim() !== '' && ml == null;
    input.setCustomValidity(invalid ? 'Bitte einen Literinhalt größer als null mit höchstens drei Nachkommastellen eingeben, zum Beispiel 0,5.' : '');
    input.setAttribute('aria-invalid', String(invalid));
    if (invalid) input.reportValidity();
    else if (ml != null) input.value = M.litres(ml);
    return ml;
  }
  function masterItem(source, offerPrice) {
    var it = M.item(), retail = M.cents(source.vk);
    it.name = String(source.bezeichnung || '').trim();
    it.article_number = String(source.artikelnummer || '').trim();
    it.barcode = String(source.strichcode || '').trim();
    it.description = String(source.menge || '').trim();
    it.retail_price_cents = retail;
    var old = M.cents(source.angebot_statt) || M.cents(source.uvp);
    it.old_price_cents = old || retail;
    if (offerPrice) it.price_cents = retail;
    if (data.kind === 'drinks') Object.assign(it, parseMasterPack(source.menge));
    return it;
  }
  async function lookupMasterImages(articles) {
    var found = [];
    for (var start = 0; start < articles.length; start += 20) {
      var batch = articles.slice(start, start + 20).map(function (it) {
        return { artikelnummer: it.article_number || it.barcode || '', edeka_nr: it.article_number || '', strichcode: it.barcode || '' };
      });
      var response = await M.request('/api/werbebilder?sharepoint=1', M.json('POST', { articles: batch }));
      if (!Array.isArray(response)) throw M.problem('Die Bildsuche hat keine gültige Artikelliste zurückgegeben.');
      found = found.concat(response);
    }
    return found;
  }
  function imageDataBlob(data) {
    var match = /^data:(image\/(?:png|jpeg|webp));base64,([\s\S]+)$/i.exec(String(data || ''));
    if (!match) return null;
    var binary = atob(match[2]), bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: match[1].toLowerCase() });
  }
  function imageForMaster(list, item) {
    var keys = [item.article_number, item.barcode].filter(Boolean);
    var match = list.find(function (entry) {
      return keys.indexOf(String(entry.dl_artikelnummer || '')) >= 0 && entry.dl_bild_base64;
    });
    return match && imageDataBlob(match.dl_bild_base64);
  }
  function elements() {
    if (designTarget === 'sheet') return data.layout.pages[page].elements;
    var target = data.layout.targets[designTarget] || [];
    var selectedLayout = target.find(function (entry) { return entry.item_id === designItemId; });
    return selectedLayout ? selectedLayout.elements : [];
  }
  function activeSize() { return designTarget === 'sheet' ? { w: M.W, h: M.H } : M.targetSizes[designTarget]; }
  function selection() { return elements().find(function (e) { return e.id === selected; }); }
  function canRemoveElement(element) { return !!element && element.added === true; }
  function bindSelectionMode(surface) {
    if (!root._objectProperties) return;
    root._objectProperties.setSelectionMode(surface ? {
      isEnabled: function () { return surface.isMultiMode ? surface.isMultiMode() : actionMultiMode; },
      toggle: function () {
        if (surface.setMultiMode) surface.setMultiMode(!surface.isMultiMode());
        else setActionMultiMode(!actionMultiMode);
      }
    } : null);
  }
  function setActionMultiMode(enabled) {
    actionMultiMode = !!enabled;
    if (!actionMultiMode && actionSelectedIds.size > 1) {
      var keep = actionSelectedIds.has(selected) ? selected : actionSelectedIds.values().next().value;
      actionSelectedIds.clear();
      if (keep) actionSelectedIds.add(keep);
      selected = keep || '';
    }
    if (actionMultiMode && root._objectProperties) root._objectProperties.close(false);
    renderInspector(); overlay(); syncMobileSelectionView();
  }
  function openSelectionProperties() {
    var element = selection(); if (!element || !root._objectProperties) return;
    bindSelectionMode(weeklyTarget() ? weeklySurface : actionSelection);
    var group = element.type === 'shape' ? 'shape' : ['image', 'logo'].includes(element.type) ? 'image'
      : ['price', 'old_price', 'discount'].includes(element.type) ? 'price' : 'text';
    root._objectProperties.open(group, null, element.type === 'discount' ? 'marker' : element.type === 'old_price' ? 'old_price' : '', roleNames[element.type]);
    syncSheetHead();
  }
  function activateSelection(id, event, moved) {
    var stage = $('an-stage');
    if (stage && stage._langdruckMenu) { stage._langdruckMenu = false; return; }
    var additive = actionMultiMode || event.ctrlKey || event.metaKey || event.shiftKey;
    if (!moved) {
      if (additive) {
        if (actionSelectedIds.has(id)) actionSelectedIds.delete(id); else actionSelectedIds.add(id);
        selected = actionSelectedIds.has(id) ? id : Array.from(actionSelectedIds)[0] || '';
      } else { selected = id; actionSelectedIds.clear(); actionSelectedIds.add(id); }
    }
    syncSelectedArticle(); renderInspector(); overlay(); syncMobileSelectionView();
    if (!additive && !moved && actionSelectedIds.size === 1) openSelectionProperties();
    if (stage) stage._dragMoved = false;
  }
  function constrainElement(e) {
    var size = activeSize(), angle = e.rotation * Math.PI / 180;
    var cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
    var factor = Math.min(1, size.w / (cos * e.w + sin * e.h), size.h / (sin * e.w + cos * e.h));
    e.w *= factor; e.h *= factor;
    var halfW = (cos * e.w + sin * e.h) / 2, halfH = (sin * e.w + cos * e.h) / 2;
    e.x = Math.max(halfW, Math.min(size.w - halfW, e.x + e.w / 2)) - e.w / 2;
    e.y = Math.max(halfH, Math.min(size.h - halfH, e.y + e.h / 2)) - e.h / 2;
  }
  function renderCmsArticle() {
    var host = $('an-cms-article'); if (!host || !data) return;
    var current = !weeklyTarget() && selection();
    var id = (current && current.item_id) || designItemId || (data.items[0] && data.items[0].id);
    var item = data.items.find(function (entry) { return entry.id === id; });
    if (!item) { host.replaceChildren(); return; }
    var open = host.querySelector('details') ? host.querySelector('details').open : true;
    host.innerHTML = '<details class="an-article-edit" data-cms-article-id="' + item.id + '"' + (open ? ' open' : '') + '><summary>Artikel bearbeiten</summary><div class="an-fields">'
      + '<label class="an-field"><span>Artikelname</span><input data-cms-article="name" maxlength="160" value="' + M.esc(item.name) + '"></label>'
      + '<label class="an-field"><span>Angebot €</span><input data-cms-article="price_cents" inputmode="decimal" value="' + (item.price_cents == null ? '' : M.money(item.price_cents)) + '"></label>'
      + '<label class="an-field"><span>Statt €</span><input data-cms-article="old_price_cents" inputmode="decimal" value="' + (item.old_price_cents == null ? '' : M.money(item.old_price_cents)) + '"></label></div></details>';
  }
  function renderInspector() {
    if (root.classList.contains('an-desktop-design') && root._objectProperties) root._objectProperties.close(false);
    renderInspectorBody(); renderCmsArticle(); cmsLayout();
    if (!weeklyTarget() && root._freePreviewProperties) {
      root._freePreviewProperties.tools = root.querySelector('#an-inspector .an-direct-tools');
      if (root._objectProperties) root._objectProperties.refresh();
    }
    if (taskFrame) {
      D.compactHelp($('an-inspector'), taskFrame.help);
      D.expandGroups($('an-inspector'));
      $('an-inspector').querySelectorAll('[data-history]').forEach(function (button) { button.parentElement.remove(); });
    }
    syncArticleNavigation();
    if (root.classList.contains('an-desktop-design') && root.querySelector('.an-cms-workspace') && selection() && !actionMultiMode && actionSelectedIds.size <= 1) openSelectionProperties();
  }
  function desktopLayout() {
    var workspace = root.querySelector('.an-cms-workspace');
    if (!workspace) return;
    var desktop = root.classList.contains('an-desktop-design');
    var side = workspace.querySelector('.an-cms-side'), fields = side.querySelector('.an-task-fields');
    if (!fields) return;
    var toolbar = root.querySelector('.an-toolbar'), footer = root.querySelector('.an-action-footer');
    workspace._desktopMoved = (workspace._desktopMoved || []).filter(function (node) {
      if (node._desktopHome.isConnected) return true;
      node.remove(); delete node._desktopHome; return false;
    });
    function move(node, host, before) {
      if (!node || !host || node.parentElement === host) return;
      if (!node._desktopHome) {
        node._desktopHome = document.createComment('desktop-control'); node.before(node._desktopHome);
        (workspace._desktopMoved || (workspace._desktopMoved = [])).push(node);
      }
      host.insertBefore(node, before || null);
    }
    function targetLabel() { return { sheet: 'Sammelflyer', single: 'Einzelflyer', scale: 'Waage', card: 'Homepage / Kiosk' }[designTarget]; }
    function group(host, key, label) {
      var details = host.querySelector('[data-desktop-group="' + key + '"]');
      if (!details) {
        details = document.createElement('details'); details.dataset.desktopGroup = key; details.dataset.groupReady = 'true';
        details.className = 'an-desktop-group';
        var summary = document.createElement('summary'); summary.textContent = label;
        var content = document.createElement('div'); content.className = 'an-desktop-group-fields';
        details.append(summary, content); host.appendChild(details);
      }
      return details.lastElementChild;
    }
    if (!desktop) {
      (workspace._desktopMoved || []).forEach(function (node) {
        if (node._desktopHome.isConnected) node._desktopHome.replaceWith(node);
        delete node._desktopHome;
      });
      workspace._desktopMoved = [];
      var oldSelection = root.querySelector('.an-preview-selection');
      if (oldSelection) { oldSelection.hidden = false; oldSelection.querySelector('summary').textContent = 'Auswahl'; }
      root.querySelectorAll('[data-desktop-shell]').forEach(function (node) { node.remove(); });
      syncActionTools();
      return;
    }
    move(footer, workspace);
    move($('an-design-item-wrap'), footer, $('an-state')); move($('an-page-tools'), footer, $('an-state'));
    var head = side.querySelector('.an-desktop-sheet-head');
    if (!head) {
      head = document.createElement('div'); head.className = 'an-desktop-sheet-head'; head.dataset.desktopShell = '';
      head.innerHTML = '<div><strong data-desktop-title>Seite</strong><small data-desktop-subtitle>Nur Gestaltung</small></div>'
        + '<button type="button" data-desktop-clear>Auswahl aufheben</button>'
        + '<nav aria-label="Objekt wechseln" class="an-desktop-chips"><button type="button" data-desktop-jump="look">Look</button><button type="button" data-desktop-jump="presets">Vorlagen</button>'
        + '<button type="button" data-desktop-select="discount">Marker</button><button type="button" data-desktop-select="name">Schrift</button><button type="button" data-desktop-select="price">Preisschild</button><button type="button" data-desktop-select="image">Bild</button></nav>'
        + '<div class="an-desktop-add" role="group" aria-label="Element hinzufügen"><button type="button" data-add-element="image">+ Bild</button><button type="button" data-add-element="text">+ Text</button><button type="button" data-add-element="shape">+ Fläche</button><button type="button" data-add-element="logo">+ Logo</button></div>';
      side.prepend(head);
      head.onclick = function (event) {
        var jump = event.target.closest('[data-desktop-jump]');
        if (jump) {
          var section = fields.querySelector('[data-desktop-section="' + jump.dataset.desktopJump + '"]');
          var details = section && section.querySelector('details');
          if (details) { details.open = true; details.scrollIntoView({ block: 'start' }); }
        }
        var choose = event.target.closest('[data-desktop-select]');
        if (choose) {
          var select = root.querySelector('#an-select-element,.an-weekly-tools [data-preview-element]');
          var type = choose.dataset.desktopSelect, expression = { discount: /Ersparnis|Marker/i, name: /Artikelname|Bezeichnung/i, price: /^Preis|Preisschild/i, image: /Produktbild|Bild/i }[type];
          var option = select && Array.from(select.options).find(function (entry) { return expression.test(entry.textContent); });
          if (option) { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })); }
        }
        if (event.target.closest('[data-desktop-clear]')) {
          if (root._objectProperties) root._objectProperties.close(false);
          if (weeklySurface) { weeklySurface.setMultiMode(false); weeklySurface.clearSelection(); weeklySelectedElement = null; }
          else { selected = ''; actionSelectedIds.clear(); actionMultiMode = false; renderInspector(); overlay(); }
          desktopLayout();
        }
      };
    }
    head.querySelectorAll('[data-add-element]').forEach(function (button) { button.hidden = weeklyTarget() && button.dataset.addElement !== 'image'; });
    var current = weeklyTarget() ? weeklySelectedElement : selection();
    var selectionPanel = root.querySelector('.an-preview-selection');
    var selectedCount = selectionPanel ? selectionPanel.querySelectorAll('[data-preview-check]:checked').length : 0;
    var multiple = selectedCount > 1 || !!root.querySelector('[data-preview-multi][aria-pressed=true]');
    var count = root.querySelector('[data-preview-selection-count]');
    head.querySelector('[data-desktop-title]').textContent = multiple ? count.textContent : current ? (roleNames[current.type] || (current.label || '').split(' · ')[0]) : 'Seite · ' + targetLabel();
    head.querySelector('[data-desktop-subtitle]').textContent = multiple ? 'Gemeinsam ausrichten' : current ? data.items.find(function (item) { return item.id === (current.itemId || current.item_id); })?.name || '' : 'Nur Gestaltung';
    head.querySelector('[data-desktop-clear]').hidden = !current && !multiple;
    D.syncRemoveButton(head, removalAction());
    if (multiple && root._objectProperties) root._objectProperties.close(false);
    if (selectionPanel) {
      selectionPanel.hidden = !multiple;
      if (multiple) { move(selectionPanel, fields, fields.firstChild); selectionPanel.open = true; selectionPanel.querySelector('summary').textContent = 'Gemeinsam ausrichten'; }
      else if (selectionPanel._desktopHome && selectionPanel._desktopHome.isConnected) selectionPanel._desktopHome.after(selectionPanel);
    }
    var look = fields.querySelector('[data-desktop-section=look]');
    if (!look) {
      look = document.createElement('section'); look.dataset.desktopShell = ''; look.dataset.desktopSection = 'look';
      look.innerHTML = '<h3 class="an-desktop-section-title">Look</h3>'; fields.appendChild(look);
    }
    var groups = {};
    [['style', 'Stil'], ['background', 'Hintergrund'], ['card', 'Karte'], ['accent', '€ Akzent'], ['deco', 'Deko & Extras'], ['fine', 'Deko · Feinabstimmung'], ['gradients', 'Verläufe']].forEach(function (entry) { groups[entry[0]] = group(look, entry[0], entry[1]); });
    Array.from(cmsPanel.querySelectorAll('.an-style-families,.an-palette-group,.an-style-variant,.an-density-choice')).forEach(function (node) { if (!node.closest('.an-object-inline')) move(node, groups.style); });
    Array.from(cmsPanel.querySelectorAll('label')).forEach(function (field) {
      if (field.closest('.an-object-inline,.an-price-panel,.an-choice-group') || field.hidden || field.dataset.objectUnavailable === 'true') return;
      var control = field.querySelector('[data-style],[data-cms-config]'); if (!control) return;
      var key = control.dataset.style || control.dataset.cmsConfig;
      if (M.propertyGroup(key)) return;
      var destination = /gradient|color2|direction|pct$|_c2$/.test(key) ? 'gradients' : /card/i.test(key) ? 'card'
        : /^(background)$|decoBgColor|bgColor$/i.test(key) ? 'background' : /title|header|accent|date_color|divider/i.test(key) ? 'accent'
        : /show_|texture|border_width/.test(key) ? 'deco' : 'fine';
      move(field, groups[destination]);
    });
    var presets = fields.querySelector('[data-desktop-section=presets]');
    if (!presets) {
      presets = document.createElement('section'); presets.dataset.desktopShell = ''; presets.dataset.desktopSection = 'presets';
      presets.innerHTML = '<h3 class="an-desktop-section-title">Vorlagen</h3>'; fields.appendChild(presets);
    }
    var presetContent = group(presets, 'presets', 'Vorlagen');
    move(fields.querySelector('[data-task-panel=presets]'), presetContent);
    move($('an-defaults'), presetContent); move($('an-reload-saved'), presetContent);
    var presetActions = presetContent.querySelector('.an-desktop-preset-actions');
    if (!presetActions) {
      presetActions = document.createElement('div'); presetActions.className = 'an-desktop-preset-actions';
      presetActions.innerHTML = '<label><span>Vorlagenname</span><input maxlength="80" data-desktop-preset-name></label><button type="button" data-desktop-preset-save>Als Vorlage speichern</button><p role="status" data-desktop-preset-status></p>';
      presetActions.onclick = function (event) { if (event.target.closest('[data-desktop-preset-save]')) run(saveOwnPreset); };
      presetContent.appendChild(presetActions);
    }
    presetActions.hidden = !data.layout.cms || M.isScaleTarget(designTarget);
    var lock = $('an-aspect-lock'), viewbar = workspace.querySelector('.an-workspace-view');
    move(lock, viewbar);
    if (!groups.style.querySelector('[data-desktop-ratio]')) {
      var ratio = document.createElement('div'); ratio.className = 'an-desktop-ratio'; ratio.dataset.desktopRatio = '';
      ratio.innerHTML = '<span>Verhältnis</span><button type="button" data-ratio-value="true">Fest</button><button type="button" data-ratio-value="false">Frei</button>';
      ratio.onclick = function (event) { var choice = event.target.closest('[data-ratio-value]'); if (choice && (choice.dataset.ratioValue === 'true') !== anAspektFest) lock.click(); };
      groups.style.prepend(ratio);
    }
    groups.style.querySelectorAll('[data-ratio-value]').forEach(function (button) { button.setAttribute('aria-pressed', String((button.dataset.ratioValue === 'true') === anAspektFest)); });
    var mode = viewbar.querySelector('.an-desktop-mode');
    if (!mode) {
      mode = document.createElement('div'); mode.className = 'an-desktop-mode'; mode.dataset.desktopShell = ''; mode.setAttribute('role', 'group'); mode.setAttribute('aria-label', 'Arbeitsansicht');
      mode.innerHTML = '<button type="button" data-desktop-mode="split">Geteilt</button><button type="button" data-desktop-mode="picture">Nur Motiv</button>';
      mode.onclick = function (event) { var button = event.target.closest('[data-desktop-mode]'); if (!button) return; var select = workspace.querySelector('select[aria-label=Arbeitsansicht]'); select.value = button.dataset.desktopMode; select.dispatchEvent(new Event('change', { bubbles: true })); };
      viewbar.prepend(mode);
    }
    mode.querySelectorAll('button').forEach(function (button) { button.setAttribute('aria-pressed', String(workspace.dataset.workspaceView === button.dataset.desktopMode)); });
    var zoom = workspace.querySelector('.an-zoombar'); move(zoom, viewbar); move(root.querySelector('[data-workspace-fullscreen]'), zoom);
    var menu = toolbar.querySelector('.an-desktop-target');
    if (!menu) {
      menu = document.createElement('details'); menu.className = 'an-desktop-target'; menu.dataset.desktopShell = ''; menu.dataset.groupReady = 'true';
      menu.innerHTML = '<summary aria-label="Gestalten für"><span></span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m7 10 5 5 5-5"/></svg></summary><div role="menu">'
        + [['sheet', 'Sammelflyer'], ['single', 'Einzelflyer'], ['scale', 'Waage'], ['card', 'Homepage / Kiosk']].map(function (entry) { return '<button type="button" role="menuitemradio" data-desktop-target="' + entry[0] + '">' + entry[1] + '</button>'; }).join('')
        + '<hr><button type="button" data-desktop-standard>Standard-Gestaltung laden</button><button type="button" data-desktop-presets>Eigene Vorlage laden …</button><button type="button" data-desktop-reload>Gespeicherten Stand laden</button></div>';
      toolbar.appendChild(menu);
      workspace.addEventListener('pointerdown', function () { menu.open = false; });
      toolbar.addEventListener('pointerdown', function (event) { if (!menu.contains(event.target)) menu.open = false; });
      menu.addEventListener('keydown', function (event) { if (event.key === 'Escape') { event.preventDefault(); menu.open = false; menu.querySelector('summary').focus(); } });
      menu.onclick = function (event) {
        var target = event.target.closest('[data-desktop-target]');
        if (target) { menu.open = false; root.querySelector('[data-layout-target="' + target.dataset.desktopTarget + '"]').click(); }
        if (event.target.closest('[data-desktop-standard]')) { menu.open = false; $('an-defaults').click(); }
        if (event.target.closest('[data-desktop-reload]')) { menu.open = false; $('an-reload-saved').click(); }
        if (event.target.closest('[data-desktop-presets]')) { menu.open = false; presetContent.parentElement.open = true; presetContent.scrollIntoView({ block: 'start' }); }
      };
    }
    menu.querySelector('summary span').textContent = targetLabel();
    menu.querySelectorAll('[data-desktop-target]').forEach(function (button) { button.setAttribute('aria-checked', String(button.dataset.desktopTarget === designTarget)); });
    if (!workspace._desktopAccordion) {
      workspace._desktopAccordion = true;
      function collapse(details) {
        fields.querySelectorAll('.an-desktop-group[open],[data-desktop-property][open],.an-preview-selection[open]').forEach(function (other) { if (other !== details) other.open = false; });
      }
      fields.addEventListener('click', function (event) {
        var summary = event.target.closest('summary'), details = summary && summary.parentElement;
        if (root.classList.contains('an-desktop-design') && details && details.matches('.an-desktop-group,[data-desktop-property],.an-preview-selection') && !details.open) collapse(details);
      });
      fields.addEventListener('toggle', function (event) { if (root.classList.contains('an-desktop-design') && event.target.isConnected && !event.target.closest('[hidden]') && event.target.open && event.target.matches('.an-desktop-group,[data-desktop-property],.an-preview-selection')) collapse(event.target); }, true);
    }
    syncActionTools();
  }
  function syncWeeklyFields() {
    var host = $('an-inspector');
    if (!host || !weeklyTarget()) return;
    var group = designTarget === 'sheet' || designTarget === 'card' ? 'plakat_article_overrides' : 'flyer_article_overrides';
    var item = data.items.find(function (item) { return item.id === designItemId; });
    var defaults = M.weeklyDefaults(group, data, designTarget);
    var overrides = item && M.cmsFor(data, designTarget)[group][M.weeklyKey(item)] || {};
    host.querySelectorAll('[data-cms-override]').forEach(function (field) {
      field.dataset.cmsItem = designItemId;
      field.value = overrides[field.dataset.cmsOverride] == null ? defaults[field.dataset.cmsOverride] : overrides[field.dataset.cmsOverride];
    });
  }
  function cmsLayout() {
    if (!cmsAction || !cmsDialog) return;
    var narrow = cmsDialog.clientWidth < 1000;
    root.classList.add('an-cms-stacked');
    root.classList.toggle('an-cms-phone', cmsDialog.clientWidth < 640);
    var workspace = root.querySelector('.an-cms-workspace');
    if (!workspace || !cmsPanel || !cmsTabbar) return;
    workspace.classList.toggle('an-cms-weekly', weeklyTarget());
    cmsTabs();
    cmsNarrow = narrow;
  }
  function cmsTabs() {
    var tabs = [['design', 'Look'], ['presets', 'Vorlagen'], ['element', 'Elemente'], ['view', 'Ansicht'], ['output', 'Ausgabe']];
    if (cmsTab === 'article' || cmsTab === 'marker') cmsTab = 'element';
    /* F73: Am Telefon gibt es in der Gestaltung keine Reiter; alle Bereiche stehen gleichzeitig im Blatt. */
    var phone = !!cmsAction && root.classList.contains('an-cms-phone');
    root.classList.toggle('an-phone-design', phone && cmsTab !== 'output');
    var phoneTitle = root.querySelector('.an-phone-title strong');
    if (phoneTitle) phoneTitle.textContent = cmsTab === 'output' ? 'Ausgabe' : 'Gestaltung';
    if (phone && cmsTab !== 'output') cmsTab = 'element';
    var unified = cmsTab !== 'output';
    root.classList.toggle('an-desktop-design', unified && !phone);
    if (!tabs.some(function (tab) { return tab[0] === cmsTab; })) cmsTab = 'output';
    var wanted = tabs.map(function (tab) { return tab[0]; }).join();
    if (cmsTabbar.dataset.tabs !== wanted) {
      cmsTabbar.dataset.tabs = wanted;
      cmsTabbar.innerHTML = tabs.map(function (tab) { return '<button type="button" role="tab" data-cms-tab="' + tab[0] + '"' + (tab[0] === 'output' ? ' hidden' : '') + '>' + tab[1] + '</button>'; }).join('');
    }
    cmsTabbar.querySelectorAll('button').forEach(function (button) {
      var active = button.dataset.cmsTab === cmsTab;
      button.setAttribute('aria-pressed', String(active)); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1;
    });
    var workspaceNode = root.querySelector('.an-cms-workspace');
    workspaceNode.dataset.anTab = unified ? (phone ? 'phone' : 'desktop') : cmsTab;
    if (workspaceNode._splitView) workspaceNode._splitView.resize();
    root.querySelectorAll('[data-task-panel]').forEach(function (panel) {
      panel.hidden = unified ? panel.dataset.taskPanel === 'output' || panel.dataset.taskPanel === 'view' : panel.dataset.taskPanel !== cmsTab;
    });
    $('an-inspector').hidden = previewMode !== 'paper' || (!unified && cmsTab !== 'element') || cmsTab === 'output';
    cmsPanel.hidden = !unified && cmsTab !== 'design' && cmsTab !== 'element';
    root.querySelectorAll('[data-action-fields]').forEach(function (panel) {
      panel.hidden = !unified && (panel.dataset.actionFields === 'look' ? cmsTab !== 'design' : cmsTab !== 'element');
    });
    var side = workspaceNode.querySelector('.an-cms-side');
    var selectionHost = $('an-selection-host'), sheetHead = side.querySelector('.an-motiv-sheet-head');
    var selectionPanel = workspaceNode.querySelector('.an-split-tools .an-preview-selection') || root.querySelector('.an-preview-selection');
    if (selectionHost) {
      if (!selectionHost._home) {
        selectionHost._home = document.createComment('Vorschauelement-Auswahl');
        selectionHost.before(selectionHost._home);
      }
      if (phone && unified && workspaceNode.dataset.workspaceView === 'split' && sheetHead) {
        if (selectionHost.parentElement !== sheetHead) sheetHead.appendChild(selectionHost);
        if (selectionPanel && selectionPanel.parentElement !== selectionHost) {
          if (!selectionPanel._phoneHome) {
            selectionPanel._phoneHome = document.createComment('Vorschauelement-Ausrichtung');
            selectionPanel.before(selectionPanel._phoneHome);
          }
          selectionHost.appendChild(selectionPanel);
        }
        selectionHost.hidden = false;
        selectionPanel = selectionHost.querySelector('.an-preview-selection');
        if (selectionPanel) {
          if (!selectionPanel._phoneOpen) {
            selectionPanel._phoneWasOpen = selectionPanel.open;
            selectionPanel._phoneOpen = true;
          }
          selectionPanel.open = !workspaceNode._actionTools || (weeklySurface ? weeklySurface.isMultiMode() : actionMultiMode);
          var propertiesButton = selectionPanel.querySelector('[data-preview-properties-for]');
          var selectionActions = selectionPanel.querySelector('.an-element-actions');
          if (propertiesButton) {
            propertiesButton.dataset.phoneOriginalLabel = propertiesButton.dataset.phoneOriginalLabel || propertiesButton.textContent;
            if (!propertiesButton._phoneHome) {
              propertiesButton._phoneHome = document.createComment('Eigenschaften-Aktion');
              propertiesButton.before(propertiesButton._phoneHome);
            }
            propertiesButton.textContent = 'Eigenschaften';
            if (selectionActions && propertiesButton.parentElement !== selectionActions) selectionActions.appendChild(propertiesButton);
          }
          var alignmentButtons = selectionPanel.querySelectorAll('[data-preview-align]');
          alignmentButtons.forEach(function (button) {
            if (!button.dataset.phoneOriginalLabel) button.dataset.phoneOriginalLabel = button.textContent;
            var labels = { left: 'Links', center: 'Mittig', top: 'Oben' };
            if (labels[button.dataset.previewAlign]) button.textContent = labels[button.dataset.previewAlign];
          });
        }
      } else {
        if (selectionPanel && selectionPanel.parentElement === selectionHost && selectionPanel._phoneHome) {
          selectionPanel._phoneHome.after(selectionPanel);
        }
        if (selectionHost.parentElement !== selectionHost._home.parentElement) selectionHost._home.after(selectionHost);
        selectionHost.hidden = !unified && cmsTab !== 'element';
        var desktopSelection = root.querySelector('.an-preview-selection');
        if (desktopSelection) {
          if (desktopSelection._phoneOpen) {
            desktopSelection.open = desktopSelection._phoneWasOpen;
            delete desktopSelection._phoneOpen;
            delete desktopSelection._phoneWasOpen;
          }
          var desktopProperties = desktopSelection.querySelector('[data-preview-properties-for]');
          if (desktopProperties) {
            if (desktopProperties._phoneHome && desktopProperties.parentElement !== desktopProperties._phoneHome.parentElement) desktopProperties._phoneHome.after(desktopProperties);
            if (desktopProperties.dataset.phoneOriginalLabel) desktopProperties.textContent = desktopProperties.dataset.phoneOriginalLabel;
          }
          desktopSelection.querySelectorAll('[data-preview-align]').forEach(function (button) {
            if (button.dataset.phoneOriginalLabel) button.textContent = button.dataset.phoneOriginalLabel;
          });
        }
      }
    }
    var article = $('an-cms-article');
    if (article) article.hidden = root.classList.contains('an-desktop-design') || !unified && cmsTab !== 'element';
    var markerToggle = root.querySelector('[data-group=marker]');
    if (markerToggle) markerToggle.hidden = !weeklyTarget();
    var outputBar = root.querySelector('.an-output-bar'), itemPicker = $('an-design-item-wrap');
    var motivBar = root.querySelector('.an-motiv-bar');
    if (motivBar) { motivBar.hidden = outputMode(); if (outputMode() && motivBar._motivSetOpen) motivBar._motivSetOpen(false); }
    syncSheetHead();
    /* Bestehende Kontext- und Seitenelemente wechseln nur den Ort, nicht ihren Besitzer. */
    var designContext = root.querySelector('.an-design-context');
    if (designContext) {
      if (!designContext._home) {
        designContext._home = document.createComment('Gestaltungskontext');
        designContext.before(designContext._home);
      }
      if (phone && unified && workspaceNode.dataset.workspaceView === 'split') {
        if (designContext.parentElement !== side) side.querySelector('.an-motiv-sheet-head').after(designContext);
      } else if (designContext.parentElement !== designContext._home.parentElement) designContext._home.after(designContext);
    }
    var pageTools = $('an-page-tools');
    if (pageTools) {
      if (phone && unified && workspaceNode.dataset.workspaceView === 'split') {
        if (pageTools.parentElement !== side) side.appendChild(pageTools);
      } else {
        var viewHost = root.querySelector('[data-task-panel=view]');
        if (viewHost && pageTools.parentElement !== viewHost) viewHost.prepend(pageTools);
      }
    }
    if (outputBar && itemPicker) {
      if (outputMode()) outputBar.querySelector('.an-output-controls').append(itemPicker);
      else if (!workspaceNode._actionTools) root.querySelector('.an-task-fields').prepend(itemPicker);
      outputBar.hidden = !outputMode();
    }
    var weeklyPicture = root.querySelector('.an-weekly-picture');
    if (weeklyPicture) { weeklyPicture.hidden = outputMode() || !weeklyTarget(); weeklyPicture.inert = outputMode(); }
    var hits = $('an-hit-layer');
    if (hits) { hits.hidden = outputMode(); hits.inert = outputMode(); }
    syncOutput();
    desktopLayout();
    syncActionTools();
    var area = root.querySelector('.an-workspace-area');
    if (area) {
      area.value = cmsTab === 'output' ? 'output' : 'design';
      window.CMSAngeboteForm.syncAreaNavigation(area);
    }
  }
  function renderInspectorBody() {
    var host = $('an-inspector'); if (!host) return;
    var restoreWeeklyId = weeklySelectedElement && weeklySelectedElement.id;
    if (weeklySurface) { weeklySurface.destroy(); weeklySurface = null; weeklySelectedElement = null; }
    var picture = root.querySelector('.an-weekly-picture');
    if (outputMode()) {
      if (picture) { picture.hidden = true; picture.inert = true; }
      host.replaceChildren(); return;
    }
    if (picture) picture.hidden = !weeklyTarget();
    if (weeklyTarget()) {
      var itemId = designItemId || (data.items[0] && data.items[0].id);
      var currentItem = data.items.find(function (item) { return item.id === itemId; });
      var key = currentItem && M.weeklyKey(currentItem);
      var group = designTarget === 'sheet' || designTarget === 'card' ? 'plakat_article_overrides' : 'flyer_article_overrides';
      var values = key && M.cmsFor(data, designTarget)[group][key] || M.weeklyDefaults(group, data, designTarget);
      host.innerHTML = '<div class="an-weekly-tools"></div><div id="an-cms-article"></div><details open><summary>Exakte CMS-Artikelpositionen</summary>'
        + (currentItem ? '<label class="an-field"><span>Artikelpositionen bearbeiten</span><select id="an-cms-item">'
          + data.items.map(function (item) { return '<option value="' + item.id + '"' + (item.id === itemId ? ' selected' : '') + '>' + M.esc(item.name || 'Neuer Artikel') + '</option>'; }).join('') + '</select></label>'
          + '<div class="an-fields">' + [['imgDx', 'Bild X', -800, 800], ['imgDy', 'Bild Y', -1130, 1130],
            ['imgScale', 'Bildgröße %', 20, 200], ['imgRot', 'Bilddrehung', -180, 180],
            ['priceDx', 'Preis X', -800, 800], ['priceDy', 'Preis Y', -1130, 1130]].map(function (field) {
              return '<label class="an-field"><span>' + field[1] + '</span><input type="number" data-cms-override="' + field[0] + '" data-cms-group="' + group + '" data-cms-item="' + itemId + '" value="' + values[field[0]] + '" min="' + field[2] + '" max="' + field[3] + '"></label>';
            }).join('') + '</div>' : '') + '</details>';
      if (!picture) { picture = document.createElement('div'); picture.className = 'an-weekly-picture an-weekly-surface'; $('an-stage').after(picture); }
      picture.hidden = false;
      /* Drehen, Skalieren und Verschieben mit Maus oder Touch müssen die offenen Eigenschaftsfelder nachführen. */
      var overrideSyncQueued = false;
      function syncOverrideFields() {
        var item = data.items.find(function (candidate) { return candidate.id === designItemId; });
        var defaults = M.weeklyDefaults(group, data, designTarget);
        var overrides = item && M.cmsFor(data, designTarget)[group][M.weeklyKey(item)] || {};
        root.querySelectorAll('[data-cms-override]').forEach(function (field) {
          if (document.activeElement === field) return;
          field.dataset.cmsItem = designItemId;
          field.value = overrides[field.dataset.cmsOverride] == null ? defaults[field.dataset.cmsOverride] : overrides[field.dataset.cmsOverride];
        });
        if (root._objectProperties) root._objectProperties.refresh();
      }
      function queueOverrideSync() {
        if (overrideSyncQueued) return;
        overrideSyncQueued = true;
        requestAnimationFrame(function () { overrideSyncQueued = false; if (weeklySurface) syncOverrideFields(); });
      }
      weeklySurface = window.AngeboteVorschauEditor.mount(picture, {
        multiSelect: true,
        aspectLocked: function () { return anAspektFest; },
        selectionScope: function () { return designTarget + ':' + page + ':' + designItemId; },
        selectionMountTo: root.querySelector('#an-selection-host') || picture,
        alignmentAccordion: !!cmsAction,
        selectionChanged: function () { if (root.classList.contains('an-desktop-design')) desktopLayout(); },
        selectionMode: function (enabled) {
          if (enabled && root._objectProperties) root._objectProperties.close(false);
          syncMobileSelectionView();
        },
        properties: function (entry) {
          weeklySelectedElement = entry;
          var group = /^(img|customImg|ghost|dup|copy)$/.test(entry.ovKey) ? 'image' : /^(name|details|gebinde|pack|text)$/.test(entry.ovKey) ? 'text' : 'price';
          bindSelectionMode(weeklySurface);
          if (root._objectProperties) root._objectProperties.open(group, null, entry.ovKey === 'discount' ? 'marker' : entry.ovKey === 'old_price' ? 'old_price' : '', roleNames[entry.type] || entry.label);
          syncSheetHead();
        },
        toolsHost: host.querySelector('.an-weekly-tools'), selectFirst: !root.classList.contains('an-desktop-design'), selectedId: restoreWeeklyId, itemId: function () { return designItemId || itemId; },
        select: function (entry) {
          weeklySelectedElement = entry;
          if (entry.itemId) designItemId = entry.itemId;
          syncArticleNavigation();
          syncOverrideFields();
          if (cmsAction) { cmsTab = 'element'; cmsTabs(); renderCmsArticle(); }
          if (root._objectProperties) root._objectProperties.refresh();
        },
        begin: checkpoint,
        change: function (element, delta) { M.changeWeekly(data, element, delta, designTarget); changed(); queueOverrideSync(); preview().catch(M.error); },
        override: function (entry) { return M.weeklyOverride(data, entry.itemId, entry.group, designTarget); },
        fields: M.weeklyFields, newCopy: M.weeklyNewCopy,
        mutate: function (entry, fn, quiet) {
          if (!quiet) checkpoint();
          var id = fn(M.weeklyOverride(data, entry.itemId, entry.group, designTarget));
          changed(); queueOverrideSync(); preview().catch(M.error); return id;
        },
        reset: function (entry, scope) {
          run(async function () {
            if (scope === 'all' && !(await M.dialog('Alle Anpassungen zurücksetzen?', 'Position, Größe, Drehung, Ghost, Duplikate, Kopien und das eigene Bild dieses Artikels werden zurückgesetzt. Andere Artikel bleiben unverändert.', 'Zurücksetzen'))) return;
            checkpoint();
            var ov = M.weeklyOverride(data, entry.itemId, entry.group, designTarget), defaults = M.weeklyDefaults(entry.group, data, designTarget), overrides = M.cmsFor(data, designTarget, true)[entry.group], key = Object.keys(overrides).find(function (k) { return overrides[k] === ov; });
            if (scope === 'all') overrides[key] = defaults;
            else {
              var fields = M.weeklyFields(ov, entry);
              if (fields) ['dx', 'dy', 'scale', 'rot', 'width', 'height'].forEach(function (name) {
                if (!fields[name]) return;
                var initial = /^(scale|width|height)$/.test(name) ? 100 : 0;
                fields.obj[fields[name]] = entry.ovKey === 'copy' ? initial : (defaults[fields[name]] != null ? defaults[fields[name]] : initial);
              });
            }
            changed(); await preview();
          });
        },
        addImage: function (entry, file) {
          run(async function () {
            var url = await M.weeklyCompress(file);
            checkpoint();
            var ov = M.weeklyOverride(data, entry.itemId, entry.group, designTarget);
            ov.customImg = url; ov.customImgDx = 0; ov.customImgDy = 0; ov.customImgScale = 100; ov.customImgRot = 0;
            ov.customImgWidth = 100; ov.customImgHeight = 100;
            if (ov.customImgAlpha == null) ov.customImgAlpha = 100;
            changed(); await preview();
          });
        }
      });
      return;
    }
    var compact = root.dataset.actionNavigation === 'objects';
    var nativeOpen = !!host.querySelector('.an-native-tools[open]');
    var expanded = !compact && (step === 'design' || !!(host.querySelector('details') && host.querySelector('details').open));
    if (!selection() && !root.classList.contains('an-desktop-design') && !cmsAction) {
      var candidates = designTarget === 'sheet' && designItemId ? elements().filter(function (e) { return e.item_id === designItemId; }) : elements();
      var first = candidates.find(function (e) { return e.type === 'image' && !e.hidden; }) || candidates[0];
      selected = first ? first.id : '';
    }
    var current = selection();
    var size = activeSize();
    host.innerHTML = (compact ? '<details class="an-native-tools" data-group-ready="true"' + (nativeOpen ? ' open' : '') + '><summary>Weitere Elementwerkzeuge</summary>' : '')
      + '<fieldset class="an-direct-tools"' + (designTarget !== 'sheet' && !designItemId ? ' disabled' : '') + '><legend>Gestalten</legend>'
      + '<label class="an-field"' + (compact ? ' hidden' : '') + '><span>Gestaltungselement</span><select id="an-select-element"><option value="">Bitte auswählen</option>'
      + M.groupedElements(data, elements(), controlLayout()).map(function (e, i) { return '<option value="' + e.id + '"' + (e.id === selected ? ' selected' : '') + '>'
        + (i + 1) + ' · ' + roleNames[e.type] + (e.hidden ? ' (ausgeblendet)' : '') + '</option>'; }).join('') + '</select></label>'
      + '<div class="an-element-actions"><button data-add-element="image">+ Eigenes Bild</button>'
      + (current && current.type === 'image' ? '<button data-replace-image>Bild ersetzen</button>' : '')
      + (current ? '<button data-element-action="copy">Duplizieren</button><button data-element-action="ghost">Ghost</button>' : '') + '</div>'
      + (current ? '<div class="an-element-actions an-transform-tools" role="group" aria-label="Drehen und Größe">'
        + '<button data-transform="left" aria-label="Element 15 Grad nach links drehen" title="15° nach links drehen">↶ 15°</button>'
        + '<button data-transform="right" aria-label="Element 15 Grad nach rechts drehen" title="15° nach rechts drehen">↷ 15°</button>'
        + '<button data-transform="smaller" aria-label="Element verkleinern" title="Proportional verkleinern">−</button>'
        + '<button data-transform="larger" aria-label="Element vergrößern" title="Proportional vergrößern">+</button>'
        + '<button data-transform="straight" aria-label="Drehung zurücksetzen" title="Drehung zurücksetzen">0°</button></div>' : '')
      + (current ? '<div class="an-quickbar" role="toolbar" aria-label="Schnellformatierung">'
        + '<label class="an-quick"><span>Farbe</span><input type="color" data-element-prop="fill" value="' + M.esc(current.fill || data.layout.text_color) + '"></label>'
        + '<label class="an-quick"><span>↻ Drehung</span><input type="range" min="-180" max="180" step="1" data-element-prop="rotation" value="' + current.rotation + '" aria-label="Drehung in Grad"></label>'
        + '<label class="an-quick"><span>Deckkraft</span><input type="range" min="0" max="1" step=".05" data-element-prop="opacity" value="' + current.opacity + '"></label>'
        + '<div class="an-quick-nudge" role="group" aria-label="Fein verschieben"><button data-nudge="-5,0" aria-label="Element nach links">←</button><button data-nudge="0,-5" aria-label="Element nach oben">↑</button><button data-nudge="0,5" aria-label="Element nach unten">↓</button><button data-nudge="5,0" aria-label="Element nach rechts">→</button></div></div>' : '')
      + '<details class="an-more-tools"' + (expanded ? ' open' : '') + '><summary>Weitere Werkzeuge · Position, Text und Ebenen</summary>'
      + '<div class="an-element-actions"><button data-add-element="text">+ Text</button><button data-add-element="shape">+ Fläche</button><button data-add-element="logo">+ Dorfladen-Logo</button></div>'
      + (current ? '<div class="an-fields">' + [
        ['x', 'Position X', 0, size.w], ['y', 'Position Y', 0, size.h],
        ['font_size', 'Schriftgröße', 10, 160], ['rotation', 'Drehung', -180, 180]
      ].map(function (p) { return '<label class="an-field"><span>' + p[1] + '</span><input type="number" data-element-prop="' + p[0] + '" value="'
          + current[p[0]] + '" min="' + p[2] + '" max="' + p[3] + '" step="1"></label>'; }).join('') + '</div>'
        + '<div class="an-pair"><label class="an-field"><span>Schrift</span><select data-element-prop="font">' + M.fonts.map(function (font) { return '<option' + (current.font === font ? ' selected' : '') + '>' + font + '</option>'; }).join('') + '</select></label>'
        + '<label class="an-field"><span>Ausrichtung</span><select data-element-prop="align">' + [['left', 'Links'], ['center', 'Zentriert'], ['right', 'Rechts']].map(function (p) { return '<option value="' + p[0] + '"' + (current.align === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select></label></div>'
        + (current.type === 'text' ? '<label class="an-field"><span>Eigener Text</span><textarea data-element-prop="text" maxlength="2000">' + M.esc(current.text) + '</textarea></label>' : '')
        + (current.type === 'shape' ? '<label class="an-field"><span>Form</span><select data-element-prop="shape">' + [['rect', 'Rechteck'], ['round', 'Abgerundet'], ['ellipse', 'Oval']].map(function (p) { return '<option value="' + p[0] + '"' + (current.shape === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select></label>' : '')
        + '<div class="an-row"><label class="an-field"><input type="checkbox" data-element-prop="bold"' + (current.bold ? ' checked' : '') + '> Fett</label>'
        + '<label class="an-field"><input type="checkbox" data-element-prop="hidden"' + (current.hidden ? ' checked' : '') + '> Ausblenden</label></div>'
        + '<div class="an-element-actions"><button data-element-action="forward">Ebene nach vorn</button><button data-element-action="back">Ebene zurück</button>'
        + (canRemoveElement(current) ? '<button data-element-action="delete">Element entfernen</button>' : '') + '</div>' : '')
      + '</details></fieldset>' + (compact ? '</details>' : '');
  }
  function overlay() {
    var host = $('an-hit-layer'); if (!host) return;
    if (weeklyTarget() || outputMode()) {
      if (actionSelection) { actionSelection.destroy(); actionSelection = null; }
      var properties = $('an-canvas-properties'); if (properties) properties.hidden = true;
      host.replaceChildren(); return;
    }
    var size = activeSize();
    var visible = M.groupedElements(data, elements(), controlLayout());
    if (cmsAction && !actionMultiMode) actionSelectedIds.clear();
    actionSelectedIds.forEach(function (id) { if (!visible.some(function (e) { return e.id === id; })) actionSelectedIds.delete(id); });
    if (actionSelection && !actionSelection.element.isConnected) { actionSelection.destroy(); actionSelection = null; }
    if (!actionSelection) {
      actionSelection = window.AngeboteVorschauEditor.mountSelection($('an-stage'), {
        mountTo: $('an-selection-host') || $('an-inspector'),
        directProperties: !!cmsAction,
        alignmentAccordion: !!cmsAction,
        properties: function (id) {
          selected = id; actionSelectedIds.clear(); actionSelectedIds.add(id);
          syncSelectedArticle(); renderInspector(); overlay();
          openSelectionProperties();
        },
        choose: function (id, checked) {
          if (busy || outputMode()) return;
          if (cmsAction && !actionMultiMode) actionSelectedIds.clear();
          if (checked) { actionSelectedIds.add(id); selected = id; }
          else { actionSelectedIds.delete(id); if (selected === id) selected = Array.from(actionSelectedIds)[0] || ''; }
          renderInspector(); overlay();
          if (cmsAction && checked && !actionMultiMode && actionSelectedIds.size === 1) openSelectionProperties();
        },
        toggleMulti: function (enabled) { setActionMultiMode(enabled); },
        align: function (action) {
          if (busy || outputMode()) return;
          var moves = window.AngeboteVorschauEditor.alignmentMoves(M.groupedElements(data, elements(), controlLayout()).filter(function (e) {
            return actionSelectedIds.has(e.id) && !e.hidden;
          }), action);
          if (!moves.length) return;
          edit(function () {
            moves.forEach(function (move) {
              var element = elements().find(function (e) { return e.id === move.entry.id; });
              element.x += move.dx; element.y += move.dy;
            });
          }, true);
        }
      });
    }
    if (visible.some(function (e) { return e.id === selected && !e.hidden; })) actionSelectedIds.add(selected);
    actionSelection.update(visible.filter(function (e) { return !e.hidden; }).map(function (e) {
      return { id: e.id, label: roleNames[e.type] };
    }), actionSelectedIds, actionMultiMode);
    if (root.classList.contains('an-desktop-design')) desktopLayout();
    host.innerHTML = visible.filter(function (e) { return !e.hidden; }).map(function (e) {
      return '<button type="button" data-select="' + e.id + '" data-preview-item="' + M.esc(e.item_id || '') + '" class="' + (actionSelectedIds.has(e.id) ? 'an-selected' : '') + '" aria-label="Element auswählen: ' + roleNames[e.type]
        + '" style="left:' + e.x / size.w * 100 + '%;top:' + e.y / size.h * 100 + '%;width:' + e.w / size.w * 100 + '%;height:' + e.h / size.h * 100
        + '%;transform:rotate(' + e.rotation + 'deg)"></button>';
    }).join('');
    var current = visible.find(function (element) { return element.id === selected; });
    var properties = root._freePreviewProperties;
    if (!properties || !properties.element.isConnected) {
      properties = window.AngeboteVorschauEditor.propertyFields(root, {
        begin: checkpoint,
        bounds: activeSize, tools: root.querySelector('#an-inspector .an-direct-tools'),
        change: function (key, previous, value, entry) {
          var element = selection();
          if (!element || element.id !== entry.id) throw M.problem('Das ausgewählte Element ist nicht mehr vorhanden. Bitte erneut auswählen.');
          liveApplying = true;
          try { edit(function () { element[key] = value; }, true); } finally { liveApplying = false; }
          renderInspector();
        }
      });
      root._freePreviewProperties = properties;
      $('an-style-controls').appendChild(properties.element);
    }
    root._previewProperties = properties;
    properties.update(selection());
    if (current && !current.hidden && !actionMultiMode && actionSelectedIds.size <= 1) {
      window.AngeboteVorschauEditor.sizeHandles(host, current, visible, size.w);
      var points = window.AngeboteVorschauEditor.handlePoints(current, size.w, size.h, host);
      var griffe = '<button type="button" class="an-resize-handle" data-resize="' + current.id
        + '" aria-label="Elementgröße ziehen" title="Größe ziehen" style="left:clamp(var(--an-handle-edge),'
        + points.resize.x + '%,calc(100% - var(--an-handle-edge)));top:clamp(var(--an-handle-edge),' + points.resize.y + '%,calc(100% - var(--an-handle-edge)))">↘</button>'
        + '<button type="button" class="an-rotate-handle" data-rotate="' + current.id
        + '" aria-label="Element frei drehen" title="Ziehen zum Drehen" style="left:clamp(var(--an-handle-edge),'
        + points.rotate.x + '%,calc(100% - var(--an-handle-edge)));top:clamp(var(--an-handle-edge),' + points.rotate.y + '%,calc(100% - var(--an-handle-edge)))">↻</button>'
        + '<button type="button" class="an-move-handle" data-move="' + current.id
        + '" aria-label="Element verschieben" title="Ziehen zum Verschieben" style="left:clamp(var(--an-handle-edge),'
        + points.move.x + '%,calc(100% - var(--an-handle-edge)));top:clamp(var(--an-handle-edge),' + points.move.y + '%,calc(100% - var(--an-handle-edge)))">✥</button>';
      /* Seitliche Griffe: Bilder und Logos lassen sich in der Breite allein ziehen. */
      if (current.type === 'image' || current.type === 'logo') {
        var kanten = window.AngeboteVorschauEditor.edgePoints(current, size.w, size.h, host);
        griffe += '<button type="button" class="an-side-handle an-side-left" data-wleft="' + current.id
          + '" aria-label="Breite über den linken Rand ziehen" title="Ziehen: nur die Breite ändern" style="left:clamp(var(--an-handle-edge),'
          + kanten.left.x + '%,calc(100% - var(--an-handle-edge)));top:clamp(var(--an-handle-edge),' + kanten.left.y + '%,calc(100% - var(--an-handle-edge)))">‖</button>'
          + '<button type="button" class="an-side-handle an-side-right" data-wright="' + current.id
          + '" aria-label="Breite über den rechten Rand ziehen" title="Ziehen: nur die Breite ändern" style="left:clamp(var(--an-handle-edge),'
          + kanten.right.x + '%,calc(100% - var(--an-handle-edge)));top:clamp(var(--an-handle-edge),' + kanten.right.y + '%,calc(100% - var(--an-handle-edge)))">‖</button>';
      }
      host.insertAdjacentHTML('beforeend', griffe);
      host.querySelectorAll('.an-resize-handle,.an-rotate-handle,.an-move-handle,.an-side-handle').forEach(function (handle) {
        handle.innerHTML = window.AngeboteVorschauEditor.handleIcon(handle.classList.contains('an-rotate-handle') ? 'rotate' : handle.classList.contains('an-move-handle') ? 'move' : handle.classList.contains('an-side-handle') ? 'side' : 'resize');
      });
    }
  }
  async function preview() {
    if (!data || !$('an-stage-canvas')) return;
    var ticket = ++paint, draft = M.clone(data), n = page, target = designTarget, itemId = designItemId;
    var ownStyle = designTarget !== 'sheet' && !weeklyTarget();
    await D.previewChoices(root, controlLayout(), draft.kind);
    if (ticket !== paint || !data || !$('an-stage-canvas')) return;
    if (weeklyTarget()) {
      var group = designTarget === 'sheet' || designTarget === 'card' ? 'plakat' : 'flyer';
      $('an-style-controls').querySelectorAll('[data-cms-config]').forEach(function (control) {
        var key = control.dataset.cmsConfig, owner = /plakat/i.test(key) ? 'plakat' : /flyer/i.test(key) ? 'flyer' : '';
        var field = control.closest('.an-field'), unavailable = !!owner && owner !== group;
        field.dataset.objectUnavailable = String(unavailable);
        field.hidden = unavailable || (!cmsAction && !!field.dataset.objectField && !field.closest('.an-object-dialog,.an-object-inline,.an-price-panel'));
      });
      $('an-style-controls').querySelectorAll('[data-side-panel=design]>.an-compact-group').forEach(function (fieldset) {
        fieldset.hidden = !fieldset.querySelector('.an-field:not([hidden])');
      });
    }
    var density = $('an-style-controls').querySelector('[data-style=density]');
    if (density) density.closest('fieldset').hidden = ownStyle;
    /* Veraltete Artikel-ID (z. B. nach dem Entfernen) rendert eine leere Fläche
       statt einen Fehlerdialog zu werfen. */
    var noTargetItem = designTarget !== 'sheet' && (!itemId || !draft.items.some(function (it) { return it.id === itemId; }));
    var result;
    if (noTargetItem) {
      var empty = document.createElement('canvas'), emptySize = activeSize();
      empty.width = emptySize.w; empty.height = emptySize.h; result = { canvas: empty, errors: [] };
    } else result = target === 'sheet'
      ? await M.render(draft, n, 1.5)
      : await M.renderTarget(draft, target, itemId, 1.5);
    if (ticket !== paint || !data || !$('an-stage-canvas')) return;
    if (root._objectProperties) root._objectProperties.refresh();
    var canvas = result.canvas; canvas.id = 'an-stage-canvas'; canvas.setAttribute('aria-label', 'Live-Vorschau des Angebotsflyers');
    canvas._offerElements = elements(); canvas._offerWidth = activeSize().w;
    $('an-stage-canvas').replaceWith(canvas);
    if (weeklyTarget() && weeklySurface) {
      weeklySurface.update(canvas, canvas._weeklyElements || [], canvas._weeklyWidth || activeSize().w, canvas._weeklyHeight || activeSize().h);
      syncWeeklyFields();
    }
    var names = { card: 'Homepage-/Kioskkachel', single: 'Einzelflyer', scale: 'Waagenmotiv', sheet: 'Sammelflyer' };
    var context = root.querySelector('.an-workspace-context');
    if (context) context.textContent = 'Aktion „' + data.title + '“ · ' + names[designTarget] + (outputMode() ? ' · Ausgabevorschau' : ' · Gestaltung dieser Ausgabe');
    var size = activeSize();
    $('an-stage').style.aspectRatio = size.w + ' / ' + size.h;
    var canvasColumn = cmsAction && root.querySelector('.an-cms-canvas');
    if (cmsAction && cmsDialog) cmsLayout();
    var availableWidth = Math.max(100, canvasColumn ? canvasColumn.clientWidth : $('an-preview').clientWidth - 48);
    var maxHeight = window.innerHeight - (window.innerWidth > 1000 ? 455 : window.innerWidth > 480 ? 560 : 350);
    if (window.innerWidth <= 480) maxHeight = Math.min(430, maxHeight);
    maxHeight = Math.max(160, maxHeight);
    if (cmsAction) {
      var workspaceBox = root.querySelector('.an-cms-workspace');
      var chrome = workspaceBox.getBoundingClientRect().top - cmsDialog.getBoundingClientRect().top + cmsDialog.scrollTop + (canvasColumn.firstElementChild ? canvasColumn.firstElementChild.offsetHeight : 0);
      maxHeight = Math.max(180, root.classList.contains('an-cms-stacked') ? window.innerHeight * (cmsDialog.clientWidth >= 640 ? .56 : .35) : window.innerHeight - 12 - chrome - 64);
      if (root.classList.contains('an-cms-phone')) maxHeight = Math.max(maxHeight, Math.min(availableWidth, window.innerWidth * .52) * size.h / size.w);
    }
    var stageWidth = Math.min(availableWidth, maxHeight * size.w / size.h);
    $('an-stage').style.width = stageWidth + 'px';
    $('an-stage').style.height = stageWidth * size.h / size.w + 'px';
    $('an-stage').style.marginInline = 'auto';
    if (taskFrame) { $('an-stage').style.width = '100%'; $('an-stage').style.height = 'auto'; }
    if (canvasColumn) root.style.setProperty('--an-canvas-height', canvasColumn.offsetHeight + 'px');
    if (cmsAction && !taskFrame && !cmsScrolled && root.classList.contains('an-cms-stacked')) {
      cmsScrolled = true;
      var pinned = data.layout.cms ? root.querySelector('.an-weekly-surface .an-stage') : canvasColumn;
      if (pinned) pinned.scrollIntoView({ block: 'start' });
    }
    $('an-stage-info').textContent = result.errors.length ? result.errors.join(' ')
      : noTargetItem ? 'Füge einen Artikel hinzu, um diese Ausgabe zu gestalten.'
      : names[designTarget] + ' · ' + (designTarget === 'sheet' ? (data.layout.mode === 'free' ? 'freie Gestaltung' : 'Vorlagenmodus') : 'individuell je Artikel');
    $('an-stage-info').classList.toggle('an-error', result.errors.length > 0);
    var designItem = data.items.find(function (it) { return it.id === designItemId; });
    $('an-page-label').textContent = designTarget === 'sheet'
      ? 'Seite ' + (page + 1) + ' / ' + data.layout.pages.length
      : designItem ? designItem.name : '';
    $('an-page-prev').disabled = designTarget !== 'sheet' || page === 0;
    $('an-page-next').disabled = designTarget !== 'sheet' || page >= data.layout.pages.length - 1;
    $('an-page-tools').hidden = designTarget !== 'sheet' || data.layout.pages.length < 2;
    $('an-page-tools').dataset.singlePage = String(data.layout.pages.length < 2);
    $('an-design-item-wrap').hidden = designTarget === 'sheet' && outputMode();
    if ($('an-design-item')) $('an-design-item').value = designItemId;
    syncArticleNavigation();
    root.querySelectorAll('[data-layout-target]').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.layoutTarget === designTarget));
    });
    $('an-stage').hidden = previewMode !== 'paper' || (weeklyTarget() && !outputMode());
    $('an-inspector').hidden = previewMode !== 'paper' || outputMode();
    $('an-other-preview').hidden = previewMode === 'paper';
    $('an-preview-hint').textContent = weeklyTarget() ? 'Originale CMS-Wochenvorlage' : previewMode === 'paper' ? 'Zum Auswählen auf ein Element tippen' : 'Ausgabevorschau · keine Änderung deiner Gestaltung';
    $('an-stage-help').hidden = weeklyTarget();
    if (previewMode !== 'paper') {
      var host = $('an-other-preview');
      if (!draft.items.length) host.innerHTML = '<p class="an-status">Füge einen Artikel hinzu, um diese Ausgabe anzusehen.</p>';
      else if (previewMode === 'cards') {
        host.innerHTML = D.cards(draft);
        M.paintCards(host, draft).catch(M.error);
      }
      else {
        var output = await D.outputPreview(draft, previewMode, n);
        if (ticket !== paint) return;
        output.setAttribute('aria-label', 'Waagenvorschau des Angebots');
        host.replaceChildren(output);
      }
    }
    overlay();
    if (cmsAction && cmsPanel) cmsTabs();
    var targetSelect = root.querySelector('[data-action-target]');
    if (targetSelect) targetSelect.value = designTarget;
    if (pendingObjectGroup && root._objectProperties) {
      var group = pendingObjectGroup; pendingObjectGroup = '';
      root._objectProperties.open(group);
    }
  }
  function setStep(value) {
    step = value;
    root.querySelector('.an-layout').classList.toggle('an-article-layout', value === 'articles');
    ['articles', 'design', 'output'].forEach(function (s) { $('an-step-' + s).hidden = value !== s; });
    root.querySelectorAll('[data-step]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.step === value)); });
    if (taskFrame && taskFrame.resize) taskFrame.resize();
    renderInspector();
    preview().catch(M.error);
  }
  function renderEditor() {
    if (cmsAction) root.dataset.actionNavigation = 'objects';
    var objectPanel = root.querySelector('.an-object-inline:not([hidden])');
    var objectGroup = objectPanel && objectPanel.dataset.objectGroup;
    var geometry = root._previewProperties, geometryOpen = geometry && geometry.element.open;
    if (root._objectProperties) root._objectProperties.close(false);
    if (!cmsAction) pushLayer('editor');
    var openProperties = root.querySelector('.an-object-inline:not([hidden])');
    pendingObjectGroup = step === 'design' && !outputMode() && openProperties ? openProperties.dataset.objectGroup : '';
    if (root._objectProperties) root._objectProperties.close(false);
    if (taskFrame) { taskFrame.destroy(); taskFrame = null; }
    root.innerHTML = header(data.title || 'Dein Angebotsflyer')
      + '<div class="an-row an-preview-head an-toolbar"><span class="an-badge" id="an-state">' + (dirty ? 'Entwurf geändert · noch nicht gespeichert' : record && record.published_revision ? 'Gespeicherter Entwurf · veröffentlichte Fassung bleibt getrennt' : 'Gespeicherter Entwurf · nicht veröffentlicht')
      + '</span><div class="an-actions"><button data-history="undo"' + (undo.length ? '' : ' disabled') + '>Rückgängig</button>'
      + '<button data-history="redo"' + (redo.length ? '' : ' disabled') + '>Wiederholen</button>'
      + '<button id="an-reload-saved"' + (!record && !cmsAction ? ' disabled' : '') + '>Gespeicherten Stand laden</button>'
      + '<button id="an-overview">Zur Übersicht</button><button id="an-save" class="an-primary">Entwurf speichern</button></div></div>'
      + '<div class="an-layout"><section class="an-card an-work-panel"><nav class="an-tabs an-steps" aria-label="Bearbeitung"><button data-step="articles">1 · Artikel und Bilder</button><button data-step="design">2 · Frei gestalten</button><button data-step="output">3 · Ausgeben</button></nav>'
      + '<section id="an-step-articles"><details id="an-action-meta"><summary id="an-action-summary"></summary><div class="an-fields">'
      + '<label class="an-field wide"><span>Titel der Aktion</span><input id="an-title" data-action-prop="title" maxlength="120" value="' + M.esc(data.title) + '"></label>'
      + '<label class="an-field"><span>Gültig von</span><input type="date" data-action-prop="valid_from" value="' + data.valid_from + '"></label>'
      + '<label class="an-field"><span>Gültig bis</span><input type="date" data-action-prop="valid_to" value="' + data.valid_to + '"></label></div></details>'
      + '<h2>Artikel mit Bild auswählen</h2><div class="an-actions"><button id="an-add-catalog" class="an-primary">+ Aus Artikelstamm wählen</button><button id="an-add-manual">+ Manueller Artikel</button></div>'
      + '<p class="an-muted">Artikeldaten direkt ändern · „Bild“ öffnet die optionalen Bildwerkzeuge.</p><div id="an-items"></div><p id="an-image-status" class="an-muted" role="status"></p><p class="an-note">Angebotspreis, Pfand und Veröffentlichung bleiben vom Stamm getrennt. Eigene Produktbilder mit Strichcode werden zusätzlich in StrichcodeBilder gespeichert.</p>'
      + '<button data-step="design" class="an-primary">Weiter · Kachel / Flyer gestalten</button></section>'
      + '<section id="an-step-design" hidden><h2>Die vertraute freie Gestaltung</h2><p class="an-muted">Bild, Preis und Texte antippen und ziehen – oder mit Zahlen und Pfeilen bearbeiten. Jedes Ausgabeziel bleibt separat gespeichert.</p>'
      + '<section id="an-design-options"><h3>Vorlagen, Farben und Schrift</h3><div id="an-style-controls">' + D.controls(controlLayout()) + '</div>'
      + '<p class="an-note">Eine Vorlage ersetzt freie Positionen erst nach deiner Bestätigung – nur für das aktuelle Ausgabeziel und den gewählten Artikel.</p><div class="an-actions"><button id="an-template">Vorlage neu anwenden</button><button id="an-defaults">Designstandards übernehmen</button><button id="an-transfer">Auf andere Kacheln übertragen</button></div></section>'
      + '<div class="an-actions"><button id="an-add-page">+ Seite</button><button id="an-remove-page">Seite entfernen</button></div>'
      + '<button data-step="output" class="an-primary">Weiter · Ausgeben</button></section>'
      + '<section id="an-step-output" hidden><h2>Wie bei den bisherigen Angeboten ausgeben</h2><div id="an-output-previews">'
      + D.previewTabs(previewMode, 'data-editor-mode') + '</div><p>Speichern, Veröffentlichen, Drucken und Waagenversand sind getrennte Aktionen.</p>'
      + '<p class="an-status" id="an-output-status">' + (record && record.published_revision ? 'Eine veröffentlichte Fassung ist vorhanden. Änderungen bleiben bis zur nächsten Freigabe intern.' : 'Noch nicht veröffentlicht.') + '</p>'
      + '<div class="an-publish-actions"><button id="an-publish" class="an-primary">Für Homepage veröffentlichen</button><button id="an-print-single">Einzelflyer drucken / PDF</button><button id="an-print-action">Sammelflyer A4 drucken / PDF</button><button id="an-scale">Für Waage vorbereiten</button></div>'
      + '<p class="an-note">Freigabe gilt im gewählten Zeitraum (Europe/Berlin). Die Waage wird nur nach eigenem Versand aktualisiert.</p></section></section>'
      + '<section class="an-preview an-card" id="an-preview"><div class="an-preview-head"><h2>Gestaltbare Homepage-/Kioskansicht</h2><span class="an-muted" id="an-preview-hint">Element antippen oder ziehen</span></div>'
      + '<nav class="an-tabs an-target-tabs" aria-label="Gestaltungsziel">'
      + '<button type="button" data-layout-target="card">Homepage / Kiosk</button><button type="button" data-layout-target="single">Einzelflyer</button>'
      + '<button type="button" data-layout-target="sheet">Sammelflyer</button><button type="button" data-layout-target="scale">Waage</button></nav>'
      + '<div class="an-article-picker" id="an-design-item-wrap"><div class="an-article-navigation"><button type="button" data-article-prev aria-label="Vorheriger Artikel">←</button><span data-article-position role="status"></span><button type="button" data-article-next aria-label="Nächster Artikel">→</button></div><label class="an-field"><span>Artikel auswählen</span><select id="an-design-item">'
      + data.items.map(function (item) { return '<option value="' + item.id + '"' + (item.id === designItemId ? ' selected' : '') + '>' + M.esc(item.name || 'Neuer Artikel') + '</option>'; }).join('')
      + '</select></label></div><div id="an-inspector" class="an-inspector"></div><div id="an-other-preview" hidden></div>'
      + '<div class="an-stage" id="an-stage"><canvas id="an-stage-canvas"></canvas><div class="an-hit-layer" id="an-hit-layer"></div></div>'
      + '<p class="an-stage-info" id="an-stage-info" role="status"></p><div class="an-actions an-spread" id="an-page-tools"><button id="an-page-prev" aria-label="Vorherige Flyerseite">←</button><span id="an-page-label"></span><button id="an-page-next" aria-label="Nächste Flyerseite">→</button></div>'
      + '<p class="an-muted" id="an-stage-help">Tippen = auswählen · Ziehen = verschieben · Quadrat unten rechts = Größe ändern. Zahlenfelder funktionieren auch ohne Ziehen.</p></section></div>';
    var summary = $('an-action-summary');
    summary.textContent = data.title + ' · ' + M.date(data.valid_from) + ' – ' + M.date(data.valid_to);
    renderItems(); setStep(step); bind(); preview().catch(M.error);
    if (data.kind === 'weekly') {
      $('an-defaults').textContent = 'Gespeicherte CMS-Wochenvorlage übernehmen';
      if (data.layout.cms) {
        $('an-template').hidden = true; $('an-add-page').hidden = true; $('an-remove-page').hidden = true;
      }
    }
    if (cmsAction) cmsPreviewTools();
    else editorWorkspace();
    if (busy) lock(true);
    if (objectGroup) {
      var currentData = data;
      preview().then(function () {
        if (data === currentData && !outputMode()) {
          root._objectProperties.open(objectGroup);
          if (root._previewProperties) root._previewProperties.element.open = !!geometryOpen;
        }
      }).catch(M.error);
    }
  }
  async function cmsPreview(action, mode, onClose, session) {
    try {
      cmsSession = session || null;
      cmsAction = action; cmsReturn = onClose; cmsScrolled = false;
      record = { id: action.id }; data = M.clone(action.data);
      var openingData = data;
      config = window.AngeboteDataverse.settings();
      dirty = false; undo = []; redo = []; page = 0; selected = '';
      step = 'design'; designTarget = 'sheet'; designItemId = data.items[0] ? data.items[0].id : '';
      previewMode = 'paper';
      if (cmsSession) {
        dirty = !!cmsSession.dirty;
        var state = cmsSession.state;
        if (state) {
          undo = M.clone(state.undo); redo = M.clone(state.redo);
          designTarget = state.designTarget; designItemId = state.designItemId;
          selected = state.selected; page = Math.min(state.page, data.layout.pages.length - 1);
        }
      }
      cmsPlaceholder = document.createComment('Angebotsverwaltung');
      root.before(cmsPlaceholder);
      root.classList.remove('an-cms-overview');
      root.innerHTML = '<p role="status">Die Vorschau wird geladen …</p>';
      cmsDialog = document.createElement('dialog'); cmsDialog.className = 'an-dialog an-cms-preview-modal';
      cmsDialog.setAttribute('aria-label', 'Vorschau');
      cmsDialog.appendChild(root); document.body.appendChild(cmsDialog);
      cmsDialog.addEventListener('cancel', function (event) {
        event.preventDefault();
        if (phoneSheetOpen) closeSheet(); else run(closeCmsPreview);
      });
      cmsDialog.showModal(); pushLayer('editor');
      cmsTab = mode === 'preview' || mode === 'output' ? 'output'
        : (cmsSession && cmsSession.state && cmsSession.state.cmsTab !== 'output' ? cmsSession.state.cmsTab : 'element'); cmsNarrow = null;
      if (window.ResizeObserver) {
        cmsObserver = new ResizeObserver(function () {
          if (!cmsDialog || !cmsPanel || cmsNarrow === (cmsDialog.clientWidth < 1000)) return;
          cmsLayout(); preview().catch(M.error);
        });
        cmsObserver.observe(cmsDialog);
      }
      if (action.needs_weekly_template) await M.adoptWeekly(openingData);
      if (data !== openingData || !cmsDialog) return;
      if (action.restore_images) await window.AngeboteDataverse.restoreImages(openingData);
      if (data !== openingData || !cmsDialog) return;
      M.ensureTargets(data); renderEditor();
      await preview();
      if (mode === 'share') await previewAction(data, true);
      if (mode === 'scale') await scale();
    } catch (error) {
      if (cmsDialog && cmsPlaceholder) {
        cmsCleanup();
        cmsPlaceholder.replaceWith(root); cmsPlaceholder = null;
        dropLayer('editor');
        cmsDialog.close(); cmsDialog.remove(); cmsDialog = null;
        cmsAction = null; record = null; data = null; dirty = false; paint++;
        cmsSession = null;
        root.classList.remove('an-cms-preview');
        await cmsReturn();
      }
      await M.error(error);
    }
  }
  function cmsCleanup() {
    if (cmsObserver) { cmsObserver.disconnect(); cmsObserver = null; }
    if (taskFrame) { taskFrame.destroy(); taskFrame = null; }
    root.classList.remove('an-task-editor', 'an-cms-phone', 'an-phone-design', 'an-desktop-design'); root.style.removeProperty('height');
    delete root.dataset.actionNavigation;
    cmsPanel = null; cmsTabbar = null;     cmsNarrow = null; phoneSheetOpen = false; phoneSheetRest = 'peek';
  }
  async function closeCmsPreview(returnToOverview) {
    if (!cmsSession && !(await discard())) return;
    var result = cmsSession ? { data: M.clone(data), dirty: dirty, undo: M.clone(undo), redo: M.clone(redo),
      designTarget: designTarget, designItemId: designItemId, selected: selected, page: page, cmsTab: cmsTab,
      returnToOverview: !!returnToOverview } : undefined;
    cmsCleanup();
    cmsAction = null; record = null; data = null; dirty = false; paint++;
    cmsSession = null;
    root.classList.remove('an-cms-preview');
    cmsPlaceholder.replaceWith(root); cmsPlaceholder = null;
    dropLayer('editor');
    cmsDialog.close(); cmsDialog.remove(); cmsDialog = null;
    await cmsReturn(result);
  }
  function finishTaskFrame(layout, left, picture, view) {
    root.classList.add('an-task-editor');
    root.style.height = cmsAction ? '100%' : 'calc(100dvh - ' + Math.max(0, root.getBoundingClientRect().top) + 'px)';
    var cardTab = root.querySelector('[data-layout-target=card]');
    cardTab.setAttribute('aria-label', 'Homepage / Kiosk'); cardTab.title = 'Homepage / Kiosk'; cardTab.textContent = 'Kachel';
    left.classList.add('an-task-tools'); picture.classList.add('an-task-picture');
    var title = document.createElement('h2'), help = document.createElement('span');
    title.textContent = 'Bearbeiten'; help.className = 'an-designer-help'; title.appendChild(help); left.prepend(title);
    var toolbar = root.querySelector('.an-toolbar'), actions = toolbar.querySelector('.an-actions');
    if (!cmsAction) {
      toolbar.prepend(root.querySelector('.an-head'));
      var overview = $('an-overview');
      overview.setAttribute('aria-label', overview.textContent);
      overview.innerHTML = '<svg class="an-phone-back" aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 19-7-7 7-7M5 12h14"/></svg><span>' + M.esc(overview.textContent) + '</span>';
    }
    var full = D.fullscreen(root, toolbar);
    toolbar.appendChild($('an-overview')); left.appendChild(actions);
    var context = document.createElement('section'); context.className = 'an-design-context';
    context.setAttribute('aria-label', 'Aktuelle Gestaltung');
    context.innerHTML = '<span data-action-design-context role="status"></span>'
      + '<select data-action-preset aria-label="Eigene Vorlage laden" hidden><option value="">Eigene Vorlage laden …</option></select>';
    var standard = $('an-defaults'); standard.setAttribute('aria-label', 'Standard-Gestaltung laden');
    standard.innerHTML = '<span class="an-standard-full">Standard-Gestaltung laden</span><span class="an-standard-short" aria-hidden="true">Standard<br>laden</span>';
    standard.title = 'Zurück zur gespeicherten Standard-Gestaltung dieses Bereichs'; standard.dataset.designLoadStandard = ''; context.appendChild(standard);
    if (cmsAction) toolbar.after(context);
    else left.querySelector('.an-task-fields').prepend(context);
    actions.appendChild($('an-stage-info'));
    /* Auswahl-Panel und Eigenschaften liegen nicht mehr über der Vorschau:
       das Auswahl-Panel liegt in der Werkzeugspalte, Eigenschaften öffnen über
       Kontextmenü (Rechtsklick/Langdruck) bzw. „⋯" in der Zoomleiste. */
    var auswahlHost = document.createElement('div'); auswahlHost.className = 'an-selection-host'; auswahlHost.id = 'an-selection-host';
    var inspectorNode = $('an-inspector'), taskFields = inspectorNode.closest('.an-task-fields');
    if (taskFields) taskFields.before(auswahlHost);
    else inspectorNode.before(auswahlHost);
    var lock = document.createElement('button'); lock.type = 'button'; lock.id = 'an-aspect-lock';
    var linkIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>';
    lock.setAttribute('aria-pressed', 'true'); lock.innerHTML = linkIcon + '<span>Proportionen gesperrt</span>';
    lock.setAttribute('aria-label', 'Proportionen beim Ziehen sperren');
    lock.title = 'Aus: der Eckgriff ändert Breite und Höhe getrennt · die seitlichen Griffe ändern immer nur die Breite';
    lock.onclick = function () {
      anAspektFest = !anAspektFest;
      lock.setAttribute('aria-pressed', String(anAspektFest));
      lock.innerHTML = linkIcon + '<span>' + (anAspektFest ? 'Proportionen gesperrt' : 'Proportionen frei') + '</span>';
      desktopLayout();
    };
    auswahlHost.appendChild(lock);
    /* Titel des Blatts folgt jeder Aenderung der Auswahl (Anzahl, Mehrfachmodus). */
    new MutationObserver(function () { syncSheetHead(); }).observe(auswahlHost, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-pressed'] });
    stageMenu = window.AngeboteVorschauEditor.mountContextMenu($('an-stage'), {
      label: function () { var e = selection(); return e ? (roleNames[e.type] || e.type) : 'Kein Element gewählt'; },
      count: function () { return actionSelectedIds.size; },
      hasSelection: function () { return !!selection(); },
      toggleMulti: function (enabled) { setActionMultiMode(enabled); },
      isMulti: function () { return actionMultiMode; },
      align: function (action) {
        if (busy || outputMode()) return;
        var moves = window.AngeboteVorschauEditor.alignmentMoves(M.groupedElements(data, elements(), controlLayout()).filter(function (e) {
          return actionSelectedIds.has(e.id) && !e.hidden;
        }), action);
        if (!moves.length) return;
        edit(function () {
          moves.forEach(function (move) {
            var element = elements().find(function (e) { return e.id === move.entry.id; });
            element.x += move.dx; element.y += move.dy;
          });
        }, true);
      },
      properties: function () {
        openSelectionProperties();
      },
      quickFields: function () {
        var e = selection(); if (!e || actionSelectedIds.size > 1) return [];
        var fields = Array.from(root.querySelectorAll('[data-element-prop]')).filter(function (control) {
          var key = control.dataset.elementProp;
          return key === 'rotation' && control.type === 'range' || key === 'opacity' || key === 'fill'
            || e.type === 'text' && /^(font|font_size|align)$/.test(key)
            || e.type === 'shape' && key === 'shape';
        });
        if (['price', 'old_price', 'discount'].includes(e.type)) {
          var key = e.type === 'old_price' ? 'old_price_strike' : e.type === 'discount' ? 'marker_type' : 'price_shape';
          var control = root.querySelector('[data-style="' + key + '"]'); if (control) fields.push(control);
        }
        return fields;
      },
      actions: function () {
        var e = selection(); if (!e || actionSelectedIds.size > 1) return [];
        var actions = [['copy', 'Duplizieren'], ['ghost', 'Ghost hinzufügen'], ['forward', 'Ebene nach vorn'], ['back', 'Ebene zurück']]
          .concat(canRemoveElement(e) ? [['delete', 'Element entfernen']] : []).map(function (entry) {
          return { label: entry[1], run: function () { var button = root.querySelector('[data-element-action="' + entry[0] + '"]'); if (button) button.click(); } };
        });
        var hidden = root.querySelector('[data-element-prop=hidden]');
        if (hidden) actions.push({ label: hidden.checked ? 'Einblenden' : 'Ausblenden', run: function () { hidden.checked = !hidden.checked; hidden.dispatchEvent(new Event('change', { bubbles: true })); } });
        if (e.type === 'image') actions.push({ label: 'Bild ersetzen', run: function () { var button = root.querySelector('[data-replace-image]'); if (button) button.click(); } });
        return actions;
      }
    });
    var stufe = $('an-stage');
    /* Rechtsklick / Langdruck auf ein Element: Auswahl übernehmen und Werkzeugmenü öffnen. */
    stufe.addEventListener('contextmenu', function (event) {
      var hit = event.target.closest('[data-select]'); if (!hit || busy) return;
      event.preventDefault();
      selected = hit.dataset.select;
      if (!actionSelectedIds.has(selected)) { actionSelectedIds.clear(); actionSelectedIds.add(selected); }
      syncSelectedArticle(); renderInspector(); overlay();
      stageMenu.open(event.clientX, event.clientY);
    });
    var druckTimer = null, druckStart = null;
    stufe.addEventListener('pointerdown', function (event) {
      if (event.button !== 0 || event.pointerType === 'mouse') return;
      var hit = event.target.closest('[data-select]'); if (!hit) return;
      druckStart = { x: event.clientX, y: event.clientY, id: hit.dataset.select };
      clearTimeout(druckTimer);
      druckTimer = setTimeout(function () {
        selected = druckStart.id;
        if (!actionSelectedIds.has(selected)) { actionSelectedIds.clear(); actionSelectedIds.add(selected); }
        syncSelectedArticle(); renderInspector(); overlay();
        stageMenu.open(druckStart.x, druckStart.y);
        stufe._langdruckMenu = true;
        if (navigator.vibrate) navigator.vibrate(15);
      }, 500);
    });
    ['pointerup', 'pointercancel', 'pointermove'].forEach(function (type) {
      stufe.addEventListener(type, function (event) {
        if (!druckTimer) return;
        if (type === 'pointermove' && Math.hypot(event.clientX - druckStart.x, event.clientY - druckStart.y) < 12) return;
        clearTimeout(druckTimer); druckTimer = null;
      }, { passive: true });
    });
    D.compactActions(actions); D.compactHelp(root, help); D.expandGroups(root);
    actions.classList.add('an-action-footer');
    actions.insertBefore($('an-state'), $('an-save'));
    var issues = $('an-stage-info');
    actions.before(issues);
    var splitter = D.split(layout, left, picture), viewport = D.pictureViewport(picture, view);
    D.objectProperties(root, {
      contextual: !!cmsAction,
      sharedProperties: function (group) { return weeklyTarget() && /^(price|old|marker)$/.test(group); },
      removal: removalAction,
      refreshed: function () {
        if (cmsAction) { syncActionTools(); syncSheetHead(); }
      },
      objectNotice: function (group) {
        if (cmsAction && weeklyTarget() && /^(price|old|marker)$/.test(group)) return 'Gemeinsame Preisschildgestaltung · gesamtes Ausgabeziel. Position und Größe gelten nur für das gewählte Objekt.';
        var element = selection();
        return cmsAction && !weeklyTarget() && controlLayout().price_preset && element && element.type === 'shape' && M.priceShape(elements(), element)
          ? 'Farbe und Form dieser Preisfläche werden über die gemeinsame Preisvorlage unter Look gesteuert.' : '';
      },
      objectFieldVisible: function (control) {
        var element = selection(), key = control.dataset.elementProp;
        if (!element || !key) return true;
        if (/^(fill|shape)$/.test(key) && controlLayout().price_preset && element.type === 'shape' && M.priceShape(elements(), element)) return false;
        if (/^(font|font_size|align|bold|text)$/.test(key)) return !['image', 'logo', 'shape'].includes(element.type);
        if (key === 'fill') return !['image', 'logo'].includes(element.type);
        if (key === 'shape') return element.type === 'shape';
        return true;
      },
      style: function () { var chip = root.querySelector('.an-sheet-chips [data-sheet-chip=template]'); if (chip) chip.click(); },
      onClose: function () { syncSheetHead(); },
      open: function () {
        var workspaceTools = root.querySelector('.an-cms-workspace');
        if (workspaceTools && workspaceTools._actionTools) workspaceTools._actionTools.select('elements');
        var elementTab = root.querySelector('[data-editor-panel-tab=element]');
        if (elementTab) elementTab.click();
        if (cmsPanel && cmsTabbar && workspaceTools) {
          cmsTab = 'element'; cmsTabs();
          var workspace = root.querySelector('.an-cms-workspace');
          workspace.classList.add('an-g-style');
        }
        var bar = root.querySelector('.an-motiv-bar');
        if (root.classList.contains('an-cms-phone') && bar && bar._motivSetOpen) bar._motivSetOpen(true);
      },
      canvas: function () { return $('an-stage-canvas'); },
      reveal: function () { placeSelectionAboveSheet(true); },
      priceReveal: function () {
        if (cmsPanel && cmsTabbar) { cmsTab = 'design'; cmsTabs(); }
        var workspace = root.querySelector('.an-cms-workspace');
        if (workspace) workspace.classList.add('an-g-style');
        var bar = root.querySelector('.an-motiv-bar');
        if (bar && bar._motivSetOpen) bar._motivSetOpen(true);
      },
      item: function () { return selection()?.item_id || designItemId; },
      origin: function (group) { return M.originStatus(data, designTarget, group); },
      canReset: function () { return !!data.layout.design_origin?.targets[designTarget]; },
      reset: function (group) { M.resetObject(data, designTarget, group); changed(); preview().catch(M.error); },
      values: function () { return M.objectValues(data, designTarget); },
      objectScale: function () {
        var value = objectScaleValue();
        return value == null ? null : { value: Math.max(40, Math.min(180, value)) };
      },
      setObjectScale: setObjectScale,
      begin: function () { objectTransaction = { data: M.clone(data), dirty: dirty, undo: undo.slice(), redo: redo.slice() }; },
      end: function (commit) {
        var before = objectTransaction; objectTransaction = null;
        var modified = JSON.stringify(data) !== JSON.stringify(before.data);
        undo = before.undo; redo = before.redo;
        if (commit && modified) { undo.push(before.data); if (undo.length > 30) undo.shift(); redo = []; changed(); }
        else {
          data = before.data; dirty = before.dirty;
          $('an-style-controls').innerHTML = D.controls(controlLayout());
          root._objectProperties.refresh(); renderInspector(); preview().catch(M.error);
        }
      }
    });
    taskFrame = { help: help, destroy: function () { splitter.destroy(); viewport.destroy(); full.destroy(); } };
  }
  function editorWorkspace() {
    var layout = root.querySelector('.an-layout'), left = root.querySelector('.an-work-panel'), picture = $('an-preview');
    layout.classList.add('an-cms-workspace'); left.classList.add('an-cms-side');
    var steps = left.querySelector('.an-steps'), fields = document.createElement('div');
    fields.className = 'an-task-fields';
    ['articles', 'design', 'output'].forEach(function (name) { fields.appendChild($('an-step-' + name)); });
    left.appendChild(fields); steps.classList.add('an-task-tabs');
    var targetTabs = picture.querySelector('.an-target-tabs'); fields.prepend(targetTabs);
    var designFields = $('an-step-design'), tools = document.createElement('div'), styles = document.createElement('div'), view = document.createElement('div');
    tools.dataset.editorPanel = 'element'; styles.dataset.editorPanel = 'design'; view.dataset.editorPanel = 'view';
    tools.append($('an-design-item-wrap'), $('an-inspector'));
    styles.appendChild($('an-design-options'));
    view.append(picture.querySelector('.an-preview-head'), $('an-page-tools'), $('an-stage-help'));
    var tabs = document.createElement('nav'); tabs.className = 'an-task-tabs';
    var panelAnchor = designFields.firstChild;
    designFields.insertBefore(tabs, panelAnchor);
    var activePanel = 'element';
    function activatePanel(name) {
      activePanel = name;
    }
    if (!window.AngeboteUI || typeof window.AngeboteUI.tabbedPanels !== 'function') {
      throw new Error('AngeboteUI.tabbedPanels must be loaded before initializing the offer editor.');
    }
    var navigation = window.AngeboteUI.tabbedPanels(tabs, designFields, [
      { key: 'element', label: 'Element', panel: tools, buttonId: 'an-editor-tab-element', panelId: 'an-editor-panel-element' },
      { key: 'design', label: 'Vorlage', panel: styles, buttonId: 'an-editor-tab-design', panelId: 'an-editor-panel-design' },
      { key: 'view', label: 'Ansicht', panel: view, buttonId: 'an-editor-tab-view', panelId: 'an-editor-panel-view' }
    ], {
      buttonAttribute: 'editorPanelTab',
      label: 'Gestaltungswerkzeuge',
      before: panelAnchor,
      isPanelVisible: function (entry, name) {
        return root.classList.contains('an-phone-design') ? entry.key !== 'view' : entry.key === name;
      },
      activate: activatePanel
    });
    function select(name, focus) { navigation.select(name, focus); }
    select('element');
    finishTaskFrame(layout, left, picture, view);
    createOutputControls(picture);
    phoneMotifBar(layout, left);
    function resize() {
      var phone = innerWidth < 600 && root.clientWidth < 600 && step === 'design';
      root.classList.toggle('an-cms-phone', phone);
      root.classList.toggle('an-phone-design', phone);
      layout.classList.toggle('an-cms-weekly', phone && weeklyTarget());
      layout.dataset.anTab = phone ? 'phone' : outputMode() ? 'output' : 'element';
      var bar = layout.querySelector('.an-motiv-bar');
      bar.hidden = !phone;
      if (!phone) bar._motivSetOpen(false);
      select(activePanel);
      layout._splitView.resize(); syncMobileSelectionView();
    }
    var observer = new ResizeObserver(resize); observer.observe(root);
    var destroy = taskFrame.destroy;
    taskFrame.resize = resize;
    taskFrame.destroy = function () { observer.disconnect(); destroy(); };
    resize();
  }
  var metaField = '';
  function metaPeriod() { return M.date(data.valid_from) + ' – ' + M.date(data.valid_to) + (data.kind === 'drinks' ? ' · ' + data.layout.density + ' Kacheln je Seite' : ''); }
  function metaRefresh(strip) {
    strip.querySelector('[data-meta-title]').textContent = data.title || 'Ohne Titel';
    strip.querySelector('[data-meta-period]').textContent = metaPeriod();
    var phoneName = root.querySelector('.an-phone-title strong'); if (phoneName) phoneName.textContent = 'Gestaltung';
    var phonePeriod = root.querySelector('.an-phone-title small'); if (phonePeriod) phonePeriod.textContent = metaPeriod();
    var phoneStatus = root.querySelector('[data-phone-state]'); if (phoneStatus && $('an-state')) setPhoneState(phoneStatus, $('an-state').textContent);
    var note = strip.querySelector('[data-meta-note]');
    note.textContent = !data.title.trim() ? 'Bitte einen Titel eingeben.' : data.valid_from > data.valid_to ? '„Gültig bis“ liegt vor „Gültig von“.' : '';
    strip.classList.toggle('an-meta-invalid', !!note.textContent);
  }
  /* Titel, Zeitraum und Kacheldichte lassen sich in jedem Bereich ändern; die Vorschau folgt sofort. */
  function metaStrip() {
    var drinks = data.kind === 'drinks', strip = document.createElement('section');
    strip.className = 'an-meta-strip'; strip.setAttribute('aria-label', 'Aktionsdaten');
    strip.innerHTML = '<div class="an-meta-line"><div class="an-meta-text"><strong data-meta-title></strong><small data-meta-period></small></div>'
      + '<button type="button" data-meta-edit aria-expanded="false">✎ <span>Aktionsdaten ändern</span></button></div>'
      + '<div class="an-meta-panel" hidden>'
      + '<label class="an-field an-meta-wide"><span>Titel</span><input data-meta-field="title" maxlength="120" value="' + M.esc(data.title) + '"></label>'
      + '<label class="an-field"><span>Gültig von</span><input type="date" data-meta-field="valid_from" value="' + data.valid_from + '"></label>'
      + '<label class="an-field"><span>Gültig bis</span><input type="date" data-meta-field="valid_to" value="' + data.valid_to + '"></label>'
      + (drinks ? '<label class="an-field an-meta-wide"><span>Kacheln je Sammelflyer-Seite</span><select data-meta-density>'
        + '<option value="4"' + (data.layout.density === 4 ? ' selected' : '') + '>4 Kacheln (2×2)</option>'
        + '<option value="6"' + (data.layout.density === 6 ? ' selected' : '') + '>6 Kacheln (2×3)</option></select></label>' : '')
      + '<p class="an-muted an-meta-note" data-meta-note role="status"></p></div>';
    metaRefresh(strip);
    var edit = strip.querySelector('[data-meta-edit]'), panel = strip.querySelector('.an-meta-panel');
    edit.onclick = function () {
      var open = panel.hidden; panel.hidden = !open; edit.setAttribute('aria-expanded', String(open));
      if (open) panel.querySelector('input').focus({ preventScroll: true });
    };
    strip.addEventListener('input', function (event) {
      var key = event.target.dataset.metaField; if (!key) return;
      if ((key === 'valid_from' || key === 'valid_to') && !event.target.value) return;
      if (metaField !== key) { checkpoint(); metaField = key; }
      data[key] = event.target.value; changed(); metaRefresh(strip); preview().catch(M.error);
    });
    strip.addEventListener('change', function (event) {
      metaField = '';
      var target = event.target;
      if (target.dataset.metaField && !target.value) { target.value = data[target.dataset.metaField] || ''; return; }
      if (!target.hasAttribute('data-meta-density')) return;
      run(function () { return changeSheetStructure(target); });
    });
    return strip;
  }
  function cmsPreviewTools() {
    root.classList.add('an-cms-preview');
    root.dataset.actionNavigation = 'objects';
    var title = root.querySelector('.an-head');
    root.querySelector('.an-toolbar').prepend(title);
    if (!root.querySelector('.an-meta-strip')) root.querySelector('.an-toolbar').after(metaStrip());
    $('an-state').textContent = M.savedState(data, dirty);
    $('an-save').textContent = cmsSession ? 'Aktion speichern' : 'Gestaltung speichern';
    $('an-reload-saved').hidden = !!cmsSession;
    $('an-overview').textContent = 'Zur Angebotsübersicht';
    $('an-overview').setAttribute('aria-label', $('an-overview').textContent);
    $('an-overview').innerHTML = '<svg class="an-phone-close" aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="m18 6-12 12M6 6l12 12"/></svg><span>' + $('an-overview').textContent + '</span>';
    $('an-overview').onclick = function () { run(function () { return closeCmsPreview(true); }); };
    {
      var area = document.createElement('select'); area.className = 'an-workspace-area'; area.setAttribute('aria-label', 'Aktionsbereich');
      area.innerHTML = (cmsSession ? '<option value="articles">Artikel / Bilder</option>' : '') + '<option value="output">Ausgabe</option><option value="design">Gestaltung</option>';
      area.value = cmsTab === 'output' ? 'output' : 'design';
      area.onchange = function () {
        if (area.value === 'articles') run(closeCmsPreview);
        else { cmsTab = area.value === 'output' ? 'output' : 'element'; renderInspector(); preview().catch(M.error); }
      };
      root.querySelector('.an-toolbar').prepend(area);
      var areaNav = window.CMSAngeboteForm.areaNavigation(area);
      var outputButton = areaNav.querySelector('[data-action-area=output]');
      outputButton.innerHTML = '<svg class="an-phone-back" aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 19-7-7 7-7M5 12h14"/></svg><span>' + outputButton.textContent + '</span>';
        var phoneTitle = document.createElement('div'); phoneTitle.className = 'an-phone-title';
        var phoneName = document.createElement('strong'); phoneName.textContent = 'Gestaltung';
        var phoneSubtitle = document.createElement('small'); phoneSubtitle.textContent = metaPeriod();
      phoneTitle.append(phoneName, phoneSubtitle); areaNav.after(phoneTitle);
      var phoneModes = document.createElement('div'); phoneModes.className = 'an-phone-modes';
      phoneModes.setAttribute('role', 'group'); phoneModes.setAttribute('aria-label', 'Ansicht');
      phoneModes.innerHTML = '<button type="button" data-phone-mode="output">Ausgabe</button><button type="button" data-phone-mode="design">Gestaltung</button>';
      phoneModes.onclick = function (event) {
        var modeButton = event.target.closest('[data-phone-mode]'); if (!modeButton) return;
        var modeTarget = root.querySelector('[data-action-area=' + modeButton.dataset.phoneMode + ']');
        if (modeTarget && !modeTarget.disabled) modeTarget.click();
      };
      phoneTitle.after(phoneModes);
      var phoneTarget = document.createElement('span'); phoneTarget.className = 'an-phone-target';
      phoneTarget.dataset.phoneTarget = '';
        phoneTarget.innerHTML = '<button type="button" data-phone-target-select aria-haspopup="dialog" aria-expanded="false">'
          + phoneTargetIcon(designTarget)
          + '<span data-phone-target-label></span><svg class="an-phone-target-chevron" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m7 10 5 5 5-5"></path></svg></button>';
        var phoneTargetPicker = document.createElement('dialog'); phoneTargetPicker.className = 'an-phone-flyer-picker';
        phoneTargetPicker.setAttribute('aria-labelledby', 'an-phone-picker-title');
        phoneTargetPicker.setAttribute('aria-describedby', 'an-phone-picker-description');
        var flyerPrefix = data.kind === 'drinks' ? 'Getränke' : 'Wochen';
        function targetOption(value, label, description) {
          return '<button type="button" class="an-phone-flyer-option" data-phone-target-option="' + value + '">'
            + phoneTargetIcon(value)
            + '<span><strong>' + label + '</strong><small>' + description + '</small></span><span class="an-phone-flyer-check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l4 4L19 6"/></svg></span></button>';
        }
        phoneTargetPicker.innerHTML = '<div class="an-phone-flyer-sheet"><span class="an-phone-flyer-grip" aria-hidden="true"></span>'
          + '<header><button type="button" data-phone-picker-close aria-label="Schließen"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'
          + '<h2 id="an-phone-picker-title">Flyer auswählen</h2><p id="an-phone-picker-description">Wähle die Ausgabe dieser Angebotsaktion.</p></header>'
          + '<div class="an-phone-flyer-options"><section><h3>' + (data.kind === 'drinks' ? 'GETRÄNKE' : 'WOCHENANGEBOTE') + '</h3>'
          + targetOption('sheet', flyerPrefix + ' · Sammelflyer', data.kind === 'drinks' ? 'Mit Gebinde, Pfand und Literpreis' : 'Vier Angebote auf einem Blatt')
          + targetOption('single', flyerPrefix + ' · Einzelflyer', data.kind === 'drinks' ? 'A4 mit eigenem Getränkeaufbau' : 'Ein Angebot im A4-Format')
          + '</section><section><h3>WAAGE</h3>'
          + targetOption('scale', 'Waage', 'Motiv 800 × 462 px')
          + '</section><section><h3>HOMEPAGE</h3>'
          + targetOption('card', 'Homepage / Kiosk', 'Kachel für Homepage und Kiosk')
          + '</section></div><p class="an-phone-flyer-note">Bearbeitungen und gespeicherte Entwürfe bleiben je Flyer getrennt.</p></div>';
        phoneTargetPicker.querySelector('[data-phone-picker-close]').onclick = function () { phoneTargetPicker.close(); };
        phoneTargetPicker.addEventListener('close', function () { phoneTarget.querySelector('[data-phone-target-select]').setAttribute('aria-expanded', 'false'); });
        phoneTargetPicker.addEventListener('click', function (event) {
          var choice = event.target.closest('[data-phone-target-option]');
          if (!choice) return;
          var target = root.querySelector('[data-layout-target="' + choice.dataset.phoneTargetOption + '"]');
          if (!target) throw new Error('Das gewählte Flyerziel ist nicht verfügbar.');
          phoneTargetPicker.close();
          target.click();
        });
        phoneTarget.querySelector('[data-phone-target-select]').onclick = function () {
          if (!phoneTargetPicker.open) phoneTargetPicker.showModal();
          this.setAttribute('aria-expanded', 'true');
        };
        root.appendChild(phoneTargetPicker);
      var mobileTargetRow = document.createElement('div'); mobileTargetRow.className = 'an-phone-target-row';
      mobileTargetRow.setAttribute('aria-label', 'Flyer und Vorschau');
      mobileTargetRow.appendChild(phoneTarget);
      var zoomToggle = document.createElement('button'); zoomToggle.type = 'button'; zoomToggle.className = 'an-phone-zoom-toggle';
      zoomToggle.setAttribute('aria-label', 'Zoomwerkzeuge anzeigen'); zoomToggle.setAttribute('aria-expanded', 'false'); zoomToggle.title = 'Vorschau zoomen';
      zoomToggle.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10.8" cy="10.8" r="6.8"></circle><path d="m16 16 5 5M10.8 7.5v6.6M7.5 10.8h6.6"></path></svg>';
      zoomToggle.onclick = function () {
        var workspace = root.querySelector('.an-cms-workspace'), open = !workspace.classList.contains('an-phone-zoom-open');
        workspace.classList.toggle('an-phone-zoom-open', open);
        zoomToggle.setAttribute('aria-expanded', String(open));
        zoomToggle.setAttribute('aria-label', open ? 'Zoomwerkzeuge ausblenden' : 'Zoomwerkzeuge anzeigen');
      };
      mobileTargetRow.appendChild(zoomToggle);
      var phoneStatus = document.createElement('span'); phoneStatus.dataset.phoneState = '';
      phoneStatus.setAttribute('role', 'status'); setPhoneState(phoneStatus, $('an-state').textContent);
      mobileTargetRow.appendChild(phoneStatus);
      var overflow = document.createElement('details'); overflow.className = 'an-phone-overflow';
      overflow.dataset.groupReady = 'true';
      overflow.innerHTML = '<summary aria-label="Weitere Aktionen"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg></summary><div role="menu">'
        + '<p class="an-phone-menu-title" role="presentation">Bearbeiten</p>'
        + '<button type="button" data-phone-action="meta">Aktionsdaten ändern</button>'
        + '<button type="button" data-phone-action="reload">Gespeicherten Stand laden</button>'
        + '<p class="an-phone-menu-title" role="presentation">Anzeige</p>'
        + '<button type="button" data-phone-action="fullscreen">Vollbild</button>'
        + '<p class="an-phone-menu-title" role="presentation">Ausgabe</p>'
        + '<button type="button" data-phone-action="output">Ausgabe / Export</button></div>';
      var phoneNav = document.createElement('div'); phoneNav.className = 'an-phone-nav'; phoneNav.hidden = true;
      phoneNav.setAttribute('aria-label', 'Artikel und Flyerseite wechseln');
      var backIcon = window.CMSAngeboteForm.icon('chevron-left'), nextIcon = window.CMSAngeboteForm.icon('chevron-right');
      phoneNav.innerHTML = '<div data-phone-nav-group="article" role="group" aria-label="Artikel"><button type="button" data-phone-nav="prev" aria-label="Artikel zurück">' + backIcon + '</button><span data-phone-nav-label="article" role="status"></span><button type="button" data-phone-nav="next" aria-label="Artikel weiter">' + nextIcon + '</button></div>'
        + '<div data-phone-nav-group="page" role="group" aria-label="Flyerseite"><button type="button" data-phone-nav="page-prev" aria-label="Flyerseite zurück">' + backIcon + '</button><span data-phone-nav-label="page" role="status"></span><button type="button" data-phone-nav="page-next" aria-label="Flyerseite weiter">' + nextIcon + '</button></div>';
      phoneNav.addEventListener('click', function (event) {
        var button = event.target.closest('[data-phone-nav]');
        if (!button) return;
        var map = { prev: '[data-motiv-prev]', next: '[data-motiv-next]', 'page-prev': '#an-page-prev', 'page-next': '#an-page-next' };
        var target = root.querySelector(map[button.dataset.phoneNav]);
        if (target && !target.disabled) target.click();
      });
      overflow.addEventListener('click', function (event) {
        var action = event.target.closest('[data-phone-action]');
        if (!action) return;
        var targets = {
          meta: root.querySelector('[data-meta-edit]'),
          output: root.querySelector('[data-action-area=output]'),
          fullscreen: root.querySelector('[data-workspace-fullscreen]'),
          reload: $('an-reload-saved')
        };
        var target = targets[action.dataset.phoneAction];
        if (target && !target.disabled) target.click();
        overflow.open = false;
      });
      mobileTargetRow.appendChild(overflow);
      var metaStripNode = root.querySelector('.an-meta-strip');
      if (!metaStripNode) {
        metaStripNode = metaStrip();
        root.querySelector('.an-toolbar').after(metaStripNode);
      }
      metaStripNode.after(mobileTargetRow);
      mobileTargetRow.after(phoneNav);
      phoneTitle.querySelector('small').textContent = metaPeriod();
      var mobileBack = document.createElement('button'); mobileBack.type = 'button'; mobileBack.className = 'an-phone-back-button';
      mobileBack.setAttribute('aria-label', 'Zur Angebotsübersicht'); mobileBack.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m15 18-6-6 6-6M9 12h12"></path></svg>';
      mobileBack.onclick = function () { $('an-overview').click(); };
      var mobileUndo = document.createElement('button'); mobileUndo.type = 'button'; mobileUndo.dataset.phoneHistory = 'undo';
      mobileUndo.setAttribute('aria-label', 'Rückgängig'); mobileUndo.title = 'Rückgängig';
      mobileUndo.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5L4 10l5 5M4 10h9a6 6 0 010 12"/></svg>';
      mobileUndo.onclick = function () { var target = root.querySelector('.an-split-tools [data-history=undo]'); if (target && !target.disabled) target.click(); };
      var mobileRedo = document.createElement('button'); mobileRedo.type = 'button'; mobileRedo.dataset.phoneHistory = 'redo';
      mobileRedo.setAttribute('aria-label', 'Wiederholen'); mobileRedo.title = 'Wiederholen';
      mobileRedo.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l5 5-5 5M20 10h-9a6 6 0 000 12"/></svg>';
      mobileRedo.onclick = function () { var target = root.querySelector('.an-split-tools [data-history=redo]'); if (target && !target.disabled) target.click(); };
      var mobileSave = document.createElement('button'); mobileSave.type = 'button'; mobileSave.className = 'an-primary'; mobileSave.dataset.phoneSave = '';
      mobileSave.setAttribute('aria-label', 'Speichern'); mobileSave.title = 'Speichern';
      mobileSave.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8"/></svg><span>Speichern</span>';
      mobileSave.onclick = function () { var target = $('an-save'); if (target) target.click(); };
      var mobileActions = document.createElement('div'); mobileActions.className = 'an-phone-actions';
      mobileActions.append(mobileUndo, mobileRedo, mobileSave);
      var toolbar = root.querySelector('.an-toolbar');
      toolbar.prepend(mobileBack);
      toolbar.appendChild(mobileActions);
      if (window.MutationObserver) new MutationObserver(function () { setPhoneState(phoneStatus, $('an-state') ? $('an-state').textContent : ''); }).observe($('an-state'), { childList: true, characterData: true, subtree: true });
    }
    var panel = root.querySelector('.an-work-panel');
    panel.hidden = true;
    var previewPanel = $('an-preview');
    previewPanel.querySelector('h2').textContent = 'Vorschau';
    cmsPanel = document.createElement('section'); cmsPanel.className = 'an-cms-style-options';
    cmsPanel.setAttribute('aria-label', 'Vorlage und Gestaltung');
    cmsPanel.appendChild($('an-design-options'));
    cmsTabbar = document.createElement('nav'); cmsTabbar.className = 'an-tabs an-cms-tabbar an-task-tabs'; cmsTabbar.setAttribute('aria-label', 'Gestaltungsbereich');
    cmsTabbar.setAttribute('role', 'tablist');
    cmsTabbar.onkeydown = function (event) {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      var tabs = Array.from(cmsTabbar.querySelectorAll('button:not([hidden])')), index = tabs.indexOf(event.target);
      if (index < 0) return;
      event.preventDefault();
      var next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
      tabs[next].click(); tabs[next].focus();
    };
    cmsTabbar.onclick = function (event) {
      var button = event.target.closest('[data-cms-tab]'); if (!button) return;
      cmsTab = button.dataset.cmsTab; renderInspector(); preview().catch(M.error);
    };
    var workspace = document.createElement('div'); workspace.className = 'an-cms-workspace' + (data.layout.cms ? ' an-cms-weekly' : '');
    var canvasColumn = document.createElement('div'); canvasColumn.className = 'an-cms-canvas';
    var sideColumn = document.createElement('div'); sideColumn.className = 'an-cms-side';
    var article = document.createElement('div'); article.id = 'an-cms-article';
    var fields = document.createElement('div'); fields.className = 'an-task-fields';
    var view = document.createElement('div'); view.dataset.taskPanel = 'view';
    var output = document.createElement('div'); output.dataset.taskPanel = 'output';
    var notice = root.querySelector(':scope>.an-note');
    if (notice) output.appendChild(notice);
    var tabs = previewPanel.querySelector('.an-target-tabs');
    var context = document.createElement('label'); context.className = 'an-action-context';
    context.innerHTML = '<span>Gestalten für</span><select data-action-target aria-label="Gestaltungsziel">'
      + '<option value="sheet">Sammelflyer</option><option value="single">Einzelflyer</option><option value="card">Homepage / Kiosk</option><option value="scale">Waage</option></select>';
    context.lastElementChild.value = designTarget;
    context.lastElementChild.onchange = function () { tabs.querySelector('[data-layout-target="' + this.value + '"]').click(); };
    tabs.hidden = true;
    tabs.after(workspace); workspace.append(sideColumn, canvasColumn);
    canvasColumn.append($('an-other-preview'), $('an-stage'));
    var weeklyPicture = root.querySelector('.an-weekly-picture');
    if (weeklyPicture) canvasColumn.appendChild(weeklyPicture);
    view.append($('an-page-tools'), $('an-stage-help'));
    fields.append($('an-design-item-wrap'), $('an-inspector'), cmsPanel, view, output);
    sideColumn.append(context, cmsTabbar, fields);
    if (!weeklyTarget()) $('an-inspector').before(article);
    finishTaskFrame(workspace, sideColumn, canvasColumn, view);
    var presets = document.createElement('section'); presets.dataset.taskPanel = 'presets';
    var presetLabel = document.createElement('label'); presetLabel.className = 'an-field';
    var presetCaption = document.createElement('span'); presetCaption.textContent = 'Eigene Vorlage laden';
    presetLabel.append(presetCaption, root.querySelector('[data-action-preset]'));
    presets.appendChild(presetLabel); fields.appendChild(presets);
    var presetNote = document.createElement('p'); presetNote.className = 'an-muted'; presetNote.dataset.actionPresetNote = '';
    presets.appendChild(presetNote);
    createOutputControls(canvasColumn);
    phoneMotifBar(workspace, sideColumn);
    root.querySelectorAll('[data-article-prev],[data-motiv-prev],#an-page-prev').forEach(function (button) {
      button.innerHTML = window.CMSAngeboteForm.icon('chevron-left');
    });
    root.querySelectorAll('[data-article-next],[data-motiv-next],#an-page-next').forEach(function (button) {
      button.innerHTML = window.CMSAngeboteForm.icon('chevron-right');
    });
    createActionTools(workspace, sideColumn, fields);
    if (weeklyTarget()) renderInspectorBody();
    workspace.addEventListener('change', function (event) {
      if (event.target.matches('[aria-label=Arbeitsansicht]')) cmsLayout();
    });
    renderCmsArticle(); cmsLayout();
  }
  function createActionTools(workspace, side, fields) {
    var tabs = document.createElement('nav'); tabs.className = 'an-task-tabs an-action-tool-tabs';
    side.insertBefore(tabs, fields);
    var entries = [['look', 'Look'], ['presets', 'Vorlagen'], ['elements', 'Bearbeiten'],
      ['visibility', 'Sichtbarkeit'], ['view', 'Vorschauformat']].map(function (item) {
      var panel = document.createElement('section'); panel.dataset.actionToolPanel = item[0];
      return { key: item[0], label: item[1], panel: panel,
        buttonId: 'an-action-tool-' + item[0], panelId: 'an-action-tools-' + item[0] };
    });
    var active = root.dataset.actionTool || 'elements';
    if (weeklyTarget() && active === 'visibility') active = 'elements';
    var navigation = window.AngeboteUI.tabbedPanels(tabs, fields, entries, {
      buttonAttribute: 'actionTool', label: 'Gestaltungsbereiche',
      activate: function (key) {
        var changed = active !== key; active = key;
        workspace.dataset.actionTool = key;
        root.dataset.actionTool = key;
        if (changed && root._objectProperties) root._objectProperties.setContext(key === 'elements');
      }
    });
    workspace._actionTools = {
      select: function (key) { navigation.select(key); },
      sync: function () { navigation.select(weeklyTarget() && active === 'visibility' ? 'elements' : active); },
      panel: function (key) { return entries.find(function (entry) { return entry.key === key; }).panel; }
    };
    window.AngeboteUI.createSheetMode(side, side.querySelector('[data-sheet-cycle]'), function (key) {
      navigation.select(key);
    });
    entries.find(function (entry) { return entry.key === 'visibility'; }).panel.dataset.previewVisibilityHost = '';
    var view = entries.find(function (entry) { return entry.key === 'view'; }).panel;
    view.innerHTML = '<h3>Ausgabeziel</h3><div class="an-actions">'
      + [['sheet', 'Sammelflyer'], ['single', 'Einzelflyer'], ['scale', 'Waage'], ['card', 'Homepage / Kiosk']]
        .map(function (item) { return '<button type="button" data-action-view-target="' + item[0] + '">' + item[1] + '</button>'; }).join('')
      + '</div><p class="an-muted">Zoom und Arbeitsansicht bleiben direkt an der Vorschau erreichbar. Jede Ausgabe behält ihre eigene Gestaltung.</p>';
    view.onclick = function (event) {
      var target = event.target.closest('[data-action-view-target]');
      if (target) root.querySelector('[data-layout-target="' + target.dataset.actionViewTarget + '"]').click();
    };
    var hint = document.createElement('p'); hint.className = 'an-muted an-action-selection-hint';
    hint.textContent = 'Wähle ein Objekt in der Vorschau, um es zu bearbeiten.';
    entries.find(function (entry) { return entry.key === 'elements'; }).panel.appendChild(hint);
    var add = document.createElement('div'); add.className = 'an-actions'; add.dataset.actionAdd = '';
    add.setAttribute('aria-label', 'Element hinzufügen');
    add.innerHTML = [['image', 'Bild'], ['text', 'Text'], ['shape', 'Fläche'], ['logo', 'Logo']].map(function (item) {
      return '<button type="button" data-add-element="' + item[0] + '">+ ' + item[1] + '</button>';
    }).join('');
    entries.find(function (entry) { return entry.key === 'elements'; }).panel.appendChild(add);
    navigation.select(active);
  }
  function syncActionTools() {
    var workspace = root.querySelector('.an-cms-workspace'), ui = workspace && workspace._actionTools;
    if (!ui) return;
    root.querySelector('button[data-action-tool=visibility]').hidden = weeklyTarget();
    function move(node, key) { if (node && node.parentElement !== ui.panel(key)) ui.panel(key).appendChild(node); }
    move(cmsPanel, 'look');
    move(root.querySelector('[data-desktop-section=look]'), 'look');
    var presets = root.querySelector('[data-desktop-section=presets]');
    move(presets || root.querySelector('[data-task-panel=presets]'), 'presets');
    move($('an-inspector'), 'elements');
    move($('an-selection-host'), 'elements');
    move(root.querySelector('.an-object-inline'), 'elements');
    move(root.querySelector('[data-task-panel=view]'), 'view');
    var picker = $('an-design-item').closest('label');
    if (!outputMode()) move(picker, 'view');
    else if (picker.parentElement !== $('an-design-item-wrap')) $('an-design-item-wrap').appendChild(picker);
    var view = ui.panel('view').querySelector('[data-task-panel=view]');
    if (view) view.hidden = false;
    ui.panel('view').querySelectorAll('[data-action-view-target]').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.actionViewTarget === designTarget));
    });
    cmsPanel.hidden = false;
    var presetPanel = ui.panel('presets').querySelector('[data-task-panel=presets]');
    if (presetPanel) presetPanel.hidden = false;
    var object = root.querySelector('.an-object-inline:not([hidden])');
    var selectionHost = $('an-selection-host'), selectionPanel = root.querySelector('.an-preview-selection');
    if (selectionHost) selectionHost.hidden = false;
    if (selectionPanel) selectionPanel.hidden = false;
    ui.panel('elements').querySelector('[data-action-add]').hidden = weeklyTarget();
    ui.panel('elements').querySelectorAll('[data-action-add] [data-add-element]').forEach(function (button) {
      button.hidden = weeklyTarget() && button.dataset.addElement !== 'image';
    });
    var hint = ui.panel('elements').querySelector('.an-action-selection-hint');
    hint.hidden = !!object || actionMultiMode || !!(weeklySurface && weeklySurface.isMultiMode());
    ui.sync();
    if (!weeklyTarget()) {
      if (!workspace._freeVisibility) {
        workspace._freeVisibility = window.AngeboteVorschauEditor.mountVisibility(ui.panel('visibility'), {
          toggle: function (id) {
            var element = elements().find(function (entry) { return entry.id === id; });
            if (!element) { M.error(M.problem('Das ausgewählte Element ist nicht mehr vorhanden.')); return; }
            edit(function () { element.hidden = !element.hidden; }, true);
          }
        });
      }
      workspace._freeVisibility.update(M.groupedElements(data, elements(), controlLayout()).map(function (element) {
        var pricePart = element.type === 'old_price' || element.type === 'shape' && M.priceShape(elements(), element);
        return { id: element.id, type: element.type, label: roleNames[element.type], hidden: element.hidden,
          visibilityLocked: !!controlLayout().price_preset && pricePart,
          visibilityNote: 'Über die Preisvorlage unter Look gesteuert',
          itemId: element.item_id, itemName: data.items.find(function (item) { return item.id === element.item_id; })?.name || '' };
      }));
    } else if (workspace._freeVisibility) {
      workspace._freeVisibility.destroy(); workspace._freeVisibility = null;
    }
  }
  /* The selected element stays visible above the property sheet while its controls
     live in the Position property group rather than on a floating toolbar. */
  function selectedElementSource() {
    return root.querySelector('.an-split-tools [data-preview-element], .an-split-tools #an-select-element');
  }
  function syncMobileSelectionView() {
    placeSelectionAboveSheet(true);
    syncSheetHead();
  }
  /* F73: Kopf des Eigenschaften-Blatts – Auswahlname bzw. „Seite · Ziel", Zielzeile und Bereichs-Chips. */
  function syncSheetHead() {
    var head = root.querySelector('.an-motiv-sheet-head'); if (!head) return;
    var source = selectedElementSource();
    var selection = source && source.value && source.selectedOptions[0] ? source.selectedOptions[0].textContent : '';
    var target = root.querySelector('[data-action-target]');
    var targetButton = root.querySelector('[data-layout-target][aria-pressed=true]');
    var ziel = target && target.selectedOptions[0] ? target.selectedOptions[0].textContent : targetButton ? targetButton.textContent : '';
    var phoneTarget = root.querySelector('[data-phone-target-select]');
    if (phoneTarget) {
      var flyerPrefix = data.kind === 'drinks' ? 'Getränke' : 'Wochen';
      var targetNames = { sheet: flyerPrefix + ' · Sammelflyer', single: flyerPrefix + ' · Einzelflyer',
        scale: 'Waage', card: 'Homepage / Kiosk' };
      phoneTarget.value = designTarget;
      phoneTarget.dataset.targetValue = designTarget;
      phoneTarget.setAttribute('aria-label', 'Flyer auswählen: ' + targetNames[designTarget]);
      var targetIcon = phoneTarget.querySelector('[data-phone-target-icon]');
      if (targetIcon) targetIcon.outerHTML = phoneTargetIcon(designTarget);
      var targetLabel = phoneTarget.querySelector('[data-phone-target-label]');
      if (targetLabel) targetLabel.textContent = targetNames[designTarget];
      var picker = root.querySelector('.an-phone-flyer-picker');
      if (picker) picker.querySelectorAll('[data-phone-target-option]').forEach(function (option) {
        option.setAttribute('aria-pressed', String(option.dataset.phoneTargetOption === designTarget));
      });
    }
    var selectionPanel = root.querySelector('#an-selection-host .an-preview-selection');
    var activeElement = selectedElementSource();
    var selectedCount = selectionPanel ? selectionPanel.querySelectorAll('[data-preview-check]:checked').length : 0;
    var hasSelection = selectedCount > 0 || !!(activeElement && activeElement.value);
    head.dataset.hasSelection = String(hasSelection);
    var selectionHost = $('an-selection-host');
    if (selectionHost) selectionHost.hidden = !hasSelection;
    if (selectionPanel) {
      var selectedCountLabel = selectionPanel.querySelector('[data-preview-selection-count]');
      var countText = hasSelection ? '1 Element ausgewählt' : '0 ausgewählt';
      if (selectedCountLabel && !selectedCount && selectedCountLabel.textContent !== countText) selectedCountLabel.textContent = countText;
      var propertiesButton = selectionPanel.querySelector('[data-preview-properties-for]');
      if (propertiesButton && !selectedCount && activeElement && activeElement.value) {
        propertiesButton.dataset.previewPropertiesFor = activeElement.value;
        propertiesButton.disabled = false;
        propertiesButton.setAttribute('aria-label', 'Größe / Eigenschaften öffnen');
      }
    }
    var sheetTools = head.querySelector('.an-sheet-tools');
    if (sheetTools) sheetTools.hidden = false;
    var multiOn = !!(selectionPanel && selectionPanel.querySelector('[data-preview-multi][aria-pressed=true]'));
    var multiCount = selectedCount || (hasSelection ? 1 : 0);
    var objectOpen = !!root.querySelector('.an-object-inline:not([hidden])');
    head.querySelector('[data-sheet-title]').textContent = multiOn ? multiCount + (multiCount === 1 ? ' Element' : ' Elemente') + ' ausgewählt' : (selection && objectOpen ? selection : ('Seite · ' + ziel));
    head.querySelector('[data-sheet-sub]').textContent = multiOn ? (multiCount < 2 ? 'Weitere Elemente in der Vorschau antippen' : 'Gemeinsam ausrichten') : hasSelection ? '' : 'Nur Gestaltung';
    D.syncRemoveButton(head.querySelector('.an-sheet-names').closest('.an-ui-sheet-row'), removalAction());
  }
  /* Keep the selected object reachable above the sheet without covering the preview
     with a separate action toolbar. */
  function sheetScrollSpacer(picture) {
    var spacer = picture.querySelector(':scope>.an-sheet-spacer');
    if (!spacer) {
      spacer = document.createElement('div'); spacer.className = 'an-sheet-spacer';
      spacer.setAttribute('aria-hidden', 'true');
      picture.appendChild(spacer);
    }
    return spacer;
  }
  function reserveSheetScrollSpace(picture, height) {
    var spacer = sheetScrollSpacer(picture);
    if (spacer.style.height !== height + 'px') spacer.style.height = height + 'px';
  }
  function placeSelectionAboveSheet(adjust) {
    var picture = root.querySelector('.an-cms-workspace>.an-split-picture');
    if (!picture) return;
    if (!root.classList.contains('an-phone-design')) { reserveSheetScrollSpace(picture, 0); return; }
    var area = picture.getBoundingClientRect(), limit = area.bottom;
    root.querySelectorAll('.an-cms-side,.an-phone-object[open]').forEach(function (panel) {
      if (!panel.getClientRects().length) return;
      var box = panel.getBoundingClientRect();
      if (box.bottom > area.top && box.top < area.bottom) limit = Math.min(limit, box.top);
    });
    reserveSheetScrollSpace(picture, Math.max(0, area.bottom - limit) + 8);
    if (!adjust) return;
    var selectedBox = picture.querySelector('.an-selected');
    if (!selectedBox) return;
    var item = selectedBox.dataset.previewItem;
    var boxes = item ? Array.from(picture.querySelectorAll('[data-preview-item]')).filter(function (node) {
      return node.dataset.previewItem === item;
    }).map(function (node) { return node.getBoundingClientRect(); }) : [selectedBox.getBoundingClientRect()];
    var top = Math.min.apply(null, boxes.map(function (box) { return box.top; }));
    var bottom = Math.max.apply(null, boxes.map(function (box) { return box.bottom; }));
    var ceiling = area.top + 52; limit -= 8;
    var delta = top < ceiling || bottom - top > limit - ceiling ? top - ceiling : Math.max(0, bottom - limit);
    picture.scrollTop = Math.max(0, Math.min(picture.scrollHeight - picture.clientHeight, picture.scrollTop + delta));
  }
  function watchSheetScroll(workspace, sideColumn) {
    var picture = workspace.querySelector('.an-split-picture'), frame = 0;
    function later(adjust) { cancelAnimationFrame(frame); frame = requestAnimationFrame(function () { placeSelectionAboveSheet(adjust); }); }
    picture.addEventListener('scroll', function () { later(false); }, { passive: true });
    if (window.ResizeObserver) {
      var observer = new ResizeObserver(function () { later(true); });
      observer.observe(picture); observer.observe(sideColumn);
    }
    if (window.MutationObserver) new MutationObserver(function () { later(false); }).observe(picture, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    sideColumn.addEventListener('transitionend', function () { later(true); });
  }
  var SHEET_REST = ['peek', 'expanded'], SHEET_GROUPS = ['marker', 'style'];
  var SHEET_CHIPS = [['template', 'Vorlage'], ['background', 'Hintergrund'], ['card', 'Karte'], ['accent', 'Akzent']];
  var SHEET_CHIP_ICONS = {
    template: '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></svg>',
    background: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3c-3 4-6 7-6 11a6 6 0 0 0 12 0c0-4-3-7-6-11Z"/><path d="M9 15a3 3 0 0 0 3 3"/></svg>',
    card: '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h6"/></svg>',
    accent: '<span class="an-sheet-icon-text" aria-hidden="true">€</span>'
  };
  var GROUP_LABELS = { style: 'Stil', marker: 'Ersparnis-Marker' };
  function phoneMotifBar(workspace, sideColumn) {
    var sheetHeader = window.AngeboteUI.createSheetHeader({
      wrapperTag: 'div',
      className: 'an-motiv-sheet-head',
      gripClass: 'an-sheet-grip',
      title: 'Seite',
      titleTag: 'strong',
      subtitle: '',
      toggleClass: 'an-sheet-cycle',
      toggleAttribute: 'data-sheet-cycle',
      collapsedLabel: 'Blatt erweitern',
      expandedLabel: 'Blatt verkleinern',
      collapsedText: '⌃',
      expandedText: '⌄'
    });
    var head = sheetHeader.element;
    var closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'an-sheet-close';
    closeButton.dataset.sheetClose = '';
    closeButton.setAttribute('aria-label', 'Blatt schließen');
    closeButton.hidden = true;
    closeButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    sheetHeader.row.appendChild(closeButton);
    sideColumn.prepend(head);
    var sheetFoot = document.createElement('div');
    sheetFoot.className = 'an-sheet-row an-sheet-tools an-motiv-sheet-foot an-ui-sheet-foot';
    sheetFoot.innerHTML = '<div class="an-sheet-chips" role="group" aria-label="Bereiche">'
      + SHEET_CHIPS.map(function (chip) { return '<button type="button" data-sheet-chip="' + chip[0] + '">' + SHEET_CHIP_ICONS[chip[0]] + '<span>' + chip[1] + '</span></button>'; }).join('') + '</div>';
    sideColumn.appendChild(sheetFoot);
    var bar = document.createElement('div'); bar.className = 'an-motiv-bar'; bar.hidden = true;
    bar.setAttribute('aria-label', 'Hauptfunktionen');
    bar.innerHTML = '<button type="button" data-motiv-history="undo" aria-label="Rückgängig" title="Rückgängig"' + (undo.length ? '' : ' disabled') + '>↶</button>'
      + '<button type="button" data-motiv-history="redo" aria-label="Wiederholen" title="Wiederholen"' + (redo.length ? '' : ' disabled') + '>↷</button>'
      + '<div class="an-article-navigation">'
      + '<button type="button" data-motiv-prev aria-label="Vorheriger Artikel">←</button>'
      + '<span data-motiv-position role="status"></span>'
      + '<button type="button" data-motiv-next aria-label="Nächster Artikel">→</button></div>'
      + '<button type="button" class="an-primary an-motiv-save" data-motiv-save>Speichern</button>';
    workspace.appendChild(bar);
    watchSheetScroll(workspace, sideColumn);
    /* Gruppen: aufklappbare Bereiche des Blatts. Zustand als Klasse am Workspace, damit er Neurendern überlebt. */
    var options = $('an-design-options');
    function toggle(group) {
      var button = document.createElement('button'); button.type = 'button'; button.className = 'an-g-toggle';
      button.dataset.group = group; button.textContent = GROUP_LABELS[group]; button.setAttribute('aria-expanded', 'false');
      return button;
    }
    if (options) { options.prepend(toggle('marker')); options.querySelector('[data-group=marker]').after(toggle('style')); }
    workspace.classList.add(weeklyTarget() ? 'an-g-marker' : 'an-g-style');
    function syncGroups() {
      SHEET_GROUPS.forEach(function (group) {
        var button = sideColumn.querySelector('[data-group=' + group + ']');
        if (button) button.setAttribute('aria-expanded', String(workspace.classList.contains('an-g-' + group)));
      });
    }
    function setGroup(group, open) {
      workspace.classList.toggle('an-g-' + group, open); syncGroups();
    }
    syncGroups();
    /* Das Blatt überlagert die Vorschau: es liegt über der Hauptleiste, die Vorschau behält ihre Größe. */
    function applySheetOffset() {
      sideColumn.style.bottom = bar.hidden ? '0px' : bar.offsetHeight + 'px';
      workspace.style.setProperty('--an-motiv-bar-height', (bar.hidden ? 0 : bar.offsetHeight) + 'px');
    }
    if (window.ResizeObserver) new ResizeObserver(applySheetOffset).observe(bar);
    function applyRest() {
      phoneSheetOpen = window.AngeboteUI.setSheetState(workspace, sheetHeader.toggle, phoneSheetRest, {
        collapsedState: 'peek',
        openClass: 'an-motiv-sheet-open',
        collapsedLabel: 'Blatt erweitern',
        expandedLabel: 'Blatt verkleinern',
        collapsedText: '⌃',
        expandedText: '⌄'
      });
      head.querySelector('[data-sheet-close]').hidden = !phoneSheetOpen;
      applySheetOffset(); placeSelectionAboveSheet(true);
    }
    function setRest(next) {
      if (next === phoneSheetRest) return;
      phoneSheetRest = next; phoneSheetOpen = next !== 'peek';
      if (phoneSheetOpen) pushLayer('sheet'); else { dropLayer('sheet'); sideColumn.scrollTop = 0; }
      applyRest();
    }
    head.querySelector('[data-sheet-cycle]').onclick = function () {
      setRest(SHEET_REST[(SHEET_REST.indexOf(phoneSheetRest) + 1) % SHEET_REST.length]);
    };
    head.querySelector('[data-sheet-close]').onclick = function () { setRest('peek'); };
    sheetFoot.onclick = function (event) {
      var chip = event.target.closest('[data-sheet-chip]'); if (!chip) return;
      var key = chip.dataset.sheetChip;
      if (phoneSheetRest === 'peek') setRest('expanded');
      setGroup('style', true);
      var settingKeys = { template: 'family', background: 'background', card: 'card_background', accent: 'color' };
      var field = root.querySelector('#an-design-options [data-style="' + settingKeys[key] + '"]');
      var anchor = field && (field.closest('fieldset,label') || field);
      if (!anchor) anchor = root.querySelector('#an-design-options');
      sheetFoot.querySelectorAll('[data-sheet-chip]').forEach(function (other) { other.setAttribute('aria-pressed', String(other === chip)); });
      if (anchor) requestAnimationFrame(function () { anchor.scrollIntoView({ block: 'start' }); });
    };
    sideColumn.addEventListener('click', function (event) {
      var button = event.target.closest('.an-g-toggle'); if (!button) return;
      if (button.dataset.group === 'marker' && root.dataset.actionNavigation === 'objects') {
        root._objectProperties.open('price', button, 'marker'); return;
      }
      var open = !workspace.classList.contains('an-g-' + button.dataset.group);
      setGroup(button.dataset.group, open);
      if (open) requestAnimationFrame(function () { button.scrollIntoView({ block: 'nearest' }); });
    });
    bar.querySelector('[data-motiv-save]').onclick = function () { var save = $('an-save'); if (save) save.click(); };
    bar.addEventListener('click', function (event) {
      var button = event.target.closest('[data-motiv-history]'); if (!button || button.disabled) return;
      var target = root.querySelector('.an-split-tools [data-history="' + button.dataset.motivHistory + '"]');
      if (target && !target.disabled) target.click();
    });
    bar._motivSetOpen = function (open) { setRest(open ? (phoneSheetRest === 'peek' ? 'expanded' : phoneSheetRest) : 'peek'); };
    /* Das Flag gilt für alle Aktionen; der Splitter verschiebt den Ansichtsknopf erst danach in die Leiste. */
    workspace.classList.add('an-motiv-first');
    if (workspace._splitView) workspace._splitView.resize();
    applyRest();
  }
  function createOutputControls(picture) {
    var bar = document.createElement('section'); bar.className = 'an-output-bar'; bar.hidden = true;
    bar.setAttribute('aria-label', 'Ausgabe der Vorschau');
    bar.innerHTML = '<div class="an-output-controls"><label class="an-field"><span>Ausgabeformat</span><select data-output-target aria-label="Ausgabeformat">'
      + '<option value="sheet">Sammelflyer</option><option value="single">Einzelflyer</option><option value="card">Homepage / Kiosk</option><option value="scale">Waage</option></select></label></div>'
      + '<div class="an-output-zoom"></div>'
      + '<div class="an-output-actions"><button type="button" class="an-primary" data-cms-print>Drucken / PDF</button>'
      + '<button type="button" data-cms-print-page hidden>Nur diese Seite drucken</button>'
      + '<details class="an-output-more"><summary aria-label="Weitere Ausgabeaktionen"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg></summary><div class="an-output-menu">'
      + '<button type="button" data-cms-download>Als PNG speichern</button><button type="button" data-cms-singles>Weitere Artikel …</button>'
      + '<button type="button" data-cms-print-all hidden title="Druckt jeden Einzelflyer auf einer eigenen A4-Seite">Alle Einzelflyer drucken</button>'
      + '<button type="button" data-cms-all-pages>Alle Seiten als PNG</button><button type="button" data-cms-scale title="Plakat und Einzelartikel im Wechsel auf die Waage">⚖ Waage</button>'
      + (!cmsAction ? '<button type="button" data-output-publish>Für Homepage veröffentlichen</button>' : '')
      + '</div></details></div><p data-export-state role="status"></p><button type="button" data-output-back>Zur Gestaltung</button>';
    picture.prepend(bar);
    bar.querySelector('[data-output-target]').onchange = function () {
      root.querySelector('[data-layout-target="' + this.value + '"]').click();
    };
    bar.querySelector('[data-cms-download]').onclick = function () { run(function () { return exportOutput('png'); }); };
    bar.querySelector('[data-cms-all-pages]').onclick = function () { run(function () { return exportOutput('png', null, true); }); };
    bar.querySelector('[data-cms-print]').onclick = function () { run(function () { return exportOutput('print'); }); };
    bar.querySelector('[data-cms-print-page]').onclick = function () { run(function () { return exportOutput('print', null, 'current'); }); };
    bar.querySelector('[data-cms-print-all]').onclick = function () {
      run(function () { return exportOutput('print', data.items.map(function (item) { return item.id; })); });
    };
    bar.querySelector('[data-cms-singles]').onclick = choosePrintArticles;
    bar.querySelector('[data-cms-scale]').onclick = function () { run(scale); };
    var publishButton = bar.querySelector('[data-output-publish]');
    if (publishButton) publishButton.onclick = function () { run(publish); };
    bar.querySelector('[data-output-back]').onclick = function () {
      if (cmsAction) { cmsTab = 'element'; renderInspector(); preview().catch(M.error); }
      else setStep('design');
    };
    /* Auf dem Desktop stehen alle Aktionen sichtbar in der Leiste; der Chromium-Bug
       mit display:contents auf geschlossenem details erfordert open=true.
       Am Telefon bleibt das Menue zu und oeffnet per ⋯. */
    var wide = matchMedia('(min-width:600px) and (pointer:fine)');
    var more = bar.querySelector('.an-output-more');
    function syncMore() { more.open = wide.matches; }
    if (wide.addEventListener) wide.addEventListener('change', syncMore); else wide.addListener(syncMore);
    syncMore();
    syncOutput();
  }
  function choosePrintArticles() {
    var dlg = document.createElement('dialog'); dlg.className = 'an-dialog an-batch-print';
    dlg.setAttribute('aria-label', 'Einzelflyer auswählen');
    dlg.innerHTML = '<form><h2>Einzelflyer auswählen</h2><p>Ein A4-Blatt je ausgewähltem Artikel.</p>'
      + '<div class="an-actions"><button type="button" data-batch-all>Alle auswählen</button><button type="button" data-batch-none>Auswahl aufheben</button></div>'
      + '<div class="an-batch-items">' + data.items.map(function (item) { return '<label class="an-check"><input type="checkbox" value="'
        + M.esc(item.id) + '"' + (item.id === designItemId ? ' checked' : '') + '> ' + M.esc(item.name || 'Neuer Artikel') + '</label>'; }).join('')
      + '</div><div class="an-actions"><button type="button" data-batch-cancel>Abbrechen</button><button type="submit" class="an-primary" data-batch-print></button></div></form>';
    var previous = document.activeElement;
    function ids() { return Array.from(dlg.querySelectorAll('input:checked'), function (box) { return box.value; }); }
    function update() { var button = dlg.querySelector('[data-batch-print]'), count = ids().length; button.disabled = !count; button.textContent = 'Ausgewählte Einzelflyer drucken / PDF (' + count + ')'; }
    function close() { dlg.close(); dlg.remove(); if (previous && previous.isConnected) previous.focus(); }
    dlg.onchange = update;
    dlg.querySelector('[data-batch-all]').onclick = function () { dlg.querySelectorAll('input').forEach(function (box) { box.checked = true; }); update(); };
    dlg.querySelector('[data-batch-none]').onclick = function () { dlg.querySelectorAll('input').forEach(function (box) { box.checked = false; }); update(); };
    dlg.querySelector('[data-batch-cancel]').onclick = close;
    dlg.oncancel = function (event) { event.preventDefault(); close(); };
    dlg.querySelector('form').onsubmit = function (event) {
      event.preventDefault();
      var chosen = ids();
      if (!chosen.length) return;
      if (chosen.length >= data.items.length) chosen = data.items.map(function (item) { return item.id; });
      close();
      run(function () { return exportOutput('print', chosen); });
    };
    document.body.appendChild(dlg); dlg.showModal(); update();
  }
  async function exportOutput(method, itemIds, allPages) {
    var draft = M.clone(data), target = itemIds ? 'single' : designTarget, currentPage = page;
    var ids = itemIds ? itemIds.slice() : [designItemId], names = [], canvases = [];
    if (!draft.items.length) throw M.problem('Bitte zuerst einen Artikel erfassen.');
    if (target === 'sheet') {
      var pages = allPages === 'current' ? [currentPage]
        : method === 'print' || allPages ? draft.layout.pages.map(function (_, index) { return index; }) : [currentPage];
      for (var n of pages) {
        var rendered = await M.render(draft, n, 2);
        if (rendered.errors.length) throw M.problem(rendered.errors[0]);
        canvases.push(rendered.canvas); names.push(draft.title + ' · Seite ' + (n + 1));
      }
    } else {
      for (var id of ids) {
        var item = draft.items.find(function (entry) { return entry.id === id; });
        if (!item) throw M.problem('Der ausgewählte Artikel ist nicht mehr verfügbar. Bitte erneut auswählen.');
        var result = await M.renderTarget(draft, target, id, 2);
        if (result.errors.length) throw M.problem(result.errors[0]);
        canvases.push(result.canvas); names.push(draft.title + ' · ' + item.name);
      }
    }
    if (method === 'print') return printCanvases(canvases, names);
    for (var index = 0; index < canvases.length; index++) {
      var blob = imageDataBlob(canvases[index].toDataURL('image/png'));
      if (!blob) throw M.problem('Das Bild konnte nicht erstellt werden.');
      var url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = (names[index] + '-' + target).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 160) + '.png';
      link.click(); setTimeout(function (value) { URL.revokeObjectURL(value); }, 10000, url);
    }
  }
  function addItem(it) {
    addItems([it]);
  }
  function addItems(items) {
    edit(function () {
      data.items.push.apply(data.items, items);
      if (data.layout.mode === 'template') M.applyTemplate(data);
      else {
        items.forEach(function (it) {
          var extra = M.clone(data); extra.items = [it]; M.applyTemplate(extra);
          data.layout.pages.push(extra.layout.pages[0]);
        });
      }
      M.ensureTargets(data);
    });
    if (!designItemId) designItemId = items[0].id;
    renderItems(); renderInspector();
  }
  async function upload(file) {
    if (!file) return '';
    if (cmsAction) return (await window.AngeboteDataverse.productImage(file, 'ANG-' + M.uid())).image_id;
    var response = await M.request('/api/angebote-bilder', { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file });
    return response.image_id;
  }
  async function saveMasterImage(file, barcode) {
    var encoded = await new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(M.problem('Das Bild konnte nicht gelesen werden. Bitte erneut auswählen.')); };
      reader.readAsDataURL(file);
    });
    var result = await M.request('/api/werbebilder', M.json('POST', { dl_artikelnummer: barcode, dl_bild_base64: encoded }));
    if (!result.success || !result.id) throw M.problem('Das Produktbild konnte nicht in StrichcodeBilder gespeichert werden. Bitte erneut versuchen.');
  }
  async function picker() {
    var response = await M.request('/api/preisliste?all=1');
    if (!response.groups || typeof response.groups !== 'object') throw M.problem('Der Artikelstamm konnte nicht gelesen werden.');
    var catalog = Object.keys(response.groups).reduce(function (all, group) {
      return all.concat((response.groups[group] || []).filter(function (item) { return item.bezeichnung; }));
    }, []);
    var chosen = new Set();
    var dlg = document.createElement('dialog'); dlg.className = 'an-dialog';
    dlg.innerHTML = '<div class="an-dialog-top"><h2>Artikel aus dem Artikelstamm wählen</h2><button class="an-close" aria-label="Artikelauswahl schließen">×</button></div>'
      + '<p>Suche nach Artikelname, Nummer oder EAN. Der VK wird nur als Vergleich übernommen.</p>'
      + '<label class="an-field"><span>Artikel suchen</span><input type="search" autofocus></label>'
      + '<label class="an-check"><input id="an-copy-vk" type="checkbox">Stamm-VK auch als Angebotspreis vorbelegen</label>'
      + '<div class="an-picker-results"></div><p class="an-muted" id="an-picker-status" role="status"></p>'
      + '<div class="an-dialog-actions"><button type="button" class="an-primary" id="an-master-add" disabled>Auswahl übernehmen</button></div>';
    function close() { dlg.close(); dlg.remove(); }
    function updateSelection() {
      dlg.querySelector('#an-master-add').disabled = chosen.size === 0;
      dlg.querySelector('#an-master-add').textContent = 'Auswahl übernehmen (' + chosen.size + ')';
    }
    function results() {
      var q = dlg.querySelector('input').value.toLocaleLowerCase('de');
      var matches = catalog.map(function (article, index) { return { article: article, index: index }; }).filter(function (entry) {
        var a = entry.article;
        return [a.bezeichnung, a.artikelnummer, a.strichcode].join(' ').toLocaleLowerCase('de').includes(q);
      });
      dlg.querySelector('.an-picker-results').innerHTML = matches.map(function (entry) {
        var a = entry.article, index = entry.index, price = M.cents(a.vk);
        return '<button type="button" data-master-index="' + index + '" aria-pressed="' + chosen.has(index) + '"><span><strong>'
          + M.esc(a.bezeichnung) + '</strong><br><small>' + M.esc(a.artikelnummer || 'ohne Artikelnummer') + (a.strichcode ? ' · EAN ' + M.esc(a.strichcode) : '')
          + (a.menge ? ' · ' + M.esc(a.menge) : '') + '</small></span><span>' + (price == null ? 'VK —' : 'VK ' + M.money(price) + ' €')
          + '<span data-master-selected>' + (chosen.has(index) ? ' · ✓' : ' · + Auswählen') + '</span></span></button>';
      }).join('') || '<p>Kein Artikel gefunden. Du kannst einen eigenen Artikel erfassen.</p>';
      updateSelection();
    }
    dlg.querySelector('.an-close').onclick = close; dlg.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    dlg.querySelector('input').oninput = results;
    dlg.addEventListener('click', function (e) {
      var b = e.target.closest('[data-master-index]');
      if (b) {
        var index = Number(b.dataset.masterIndex);
        if (chosen.has(index)) chosen.delete(index); else chosen.add(index);
        b.setAttribute('aria-pressed', String(chosen.has(index)));
        b.querySelector('[data-master-selected]').textContent = chosen.has(index) ? ' · ✓' : ' · + Auswählen';
        updateSelection();
      }
    });
    dlg.querySelector('#an-master-add').onclick = function () {
      run(async function () {
        var selectedSources = Array.from(chosen).map(function (index) { return catalog[index]; });
        var imageResults = await lookupMasterImages(selectedSources.map(function (source) {
          return { article_number: String(source.artikelnummer || ''), barcode: String(source.strichcode || '') };
        }));
        var missingImageCount = 0, items = [];
        for (var source of selectedSources) {
          var it = masterItem(source, dlg.querySelector('#an-copy-vk').checked);
          var blob = imageForMaster(imageResults, it);
          if (blob) it.image_id = await upload(blob);
          else missingImageCount++;
          items.push(it);
        }
        addItems(items);
        close();
        $('an-image-status').textContent = missingImageCount
          ? 'Für ' + missingImageCount + ' Artikel wurde kein Bild gefunden. Du kannst es über „Bild“ ergänzen.'
          : 'Artikelbilder automatisch übernommen.';
      });
    };
    document.body.appendChild(dlg); results(); dlg.showModal();
  }
  function openItemDialog(itemId) {
    var item = data.items.find(function (entry) { return entry.id === itemId; });
    if (!item) return;
    var drinks = data.kind === 'drinks', dlg = document.createElement('dialog');
    dlg.className = 'an-dialog an-item-dialog'; dlg.dataset.itemId = itemId;
    dlg.innerHTML = '<div class="an-dialog-top"><div><h2>Artikel und Bild bearbeiten</h2><p class="an-badge">'
      + (item.article_number ? 'Artikelstamm · Preise nur in diesem Angebot' : 'Manuell · eigenes Bild hinzufügen') + '</p></div>'
      + '<button type="button" class="an-close" aria-label="Artikelbearbeitung schließen">×</button></div>'
      + '<section class="an-image-tools"><div class="an-image-preview">' + (item.image_id
        ? '<img data-image-id="' + M.esc(item.image_id) + '" alt="Aktuelles Artikelbild">'
        : '<span>Kein Artikelbild</span>') + '</div><div class="an-image-actions"><strong>Artikelbild – auch bei manueller Anlage</strong>'
      + '<div class="an-actions"><label class="an-btn an-upload">Bilddatei wählen / ersetzen<input type="file" accept="image/jpeg,image/png,image/webp"></label>'
      + '<button type="button" data-image-search>🔍 Bild per Nummer / EAN suchen</button>'
      + '<button type="button" data-image-paste>📋 Zwischenablage einfügen</button>'
      + '<button type="button" data-image-remove' + (item.image_id ? '' : ' disabled') + '>Bild entfernen</button></div>'
      + '<details class="an-image-more"><summary>Weitere Bildfunktionen</summary><p class="an-muted">Eigene Produktbilder mit EAN / Strichcode werden zusätzlich in StrichcodeBilder gespeichert und ersetzen dort das gemeinsame Produktbild. Ohne Strichcode bleibt das Bild nur in diesem Angebot. Gefundene Bilder werden nicht zurückgeschrieben.</p></details>'
      + '<p class="an-muted" data-image-status role="status">Die Bildauswahl wird erst beim Speichern dem Angebot zugeordnet.</p></div></section>'
      + '<div class="an-fields an-core-fields"><label class="an-field wide"><span>Artikelname</span><input data-item-field="name" maxlength="160" value="' + M.esc(item.name) + '"></label>'
      + '<label class="an-field"><span>Regulärer VK · Artikelstamm</span><input value="' + (item.retail_price_cents == null ? '—' : M.money(item.retail_price_cents) + ' €') + '" readonly></label>'
      + '<label class="an-field"><span>Angebotspreis €</span><input data-item-field="price_cents" inputmode="decimal" value="' + (item.price_cents == null ? '' : M.money(item.price_cents)) + '"></label>'
      + '<label class="an-field"><span>Stattpreis €</span><input data-item-field="old_price_cents" inputmode="decimal" value="' + (item.old_price_cents == null ? '' : M.money(item.old_price_cents)) + '"></label>'
      + (drinks ? '<label class="an-field"><span>Anzahl Flaschen / Einheiten</span><input data-item-field="units" type="number" min="1" step="1" value="' + (item.units || '') + '"></label>'
        + '<label class="an-field"><span>Liter je Einheit</span><input data-item-field="volume" inputmode="decimal" value="' + M.litres(item.volume_ml) + '"></label>'
        + '<label class="an-field"><span>Gebindeart</span><select data-item-field="packaging"><option value="">Bitte wählen</option>'
        + ['Mehrweg', 'Einweg', 'Dose', 'Flasche', 'Kiste', 'Karton', 'Fass'].map(function (value) {
          return '<option value="' + value + '"' + (item.packaging === value ? ' selected' : '') + '>' + value + '</option>';
        }).join('') + '</select></label>'
        + '<label class="an-field"><span>Pfandentscheidung</span><select data-item-field="deposit_mode"><option value="">Bitte wählen</option>'
        + '<option value="yes"' + (!item.deposit_free && item.deposit_cents > 0 ? ' selected' : '') + '>Mit Pfand</option>'
        + '<option value="no"' + (item.deposit_free ? ' selected' : '') + '>Pfandfrei</option></select></label>'
        + '<label class="an-field"><span>Gesamtpfand €</span><input data-item-field="deposit_cents" inputmode="decimal" value="' + (item.deposit_cents == null ? '' : M.money(item.deposit_cents)) + '"' + (item.deposit_free ? ' disabled' : '') + '></label>' : '')
      + '<details class="an-extra-fields"><summary>Zusatzangaben</summary><div class="an-fields">'
      + '<label class="an-field"><span>Artikelnummer</span><input data-item-field="article_number" maxlength="80" value="' + M.esc(item.article_number) + '"></label>'
      + '<label class="an-field"><span>EAN / Strichcode</span><input data-item-field="barcode" maxlength="80" value="' + M.esc(item.barcode) + '"></label>'
      + '<label class="an-field wide"><span>Beschreibung / Inhalt</span><input data-item-field="description" maxlength="500" value="' + M.esc(item.description) + '"></label></div></details>'
      + '<div class="an-dialog-actions"><button type="button" class="an-primary" data-item-save>Übernehmen</button></div>';
    var preview = dlg.querySelector('.an-image-preview'), status = dlg.querySelector('[data-image-status]');
    var imageBlob = null, imageUrl = '', clearImage = false, pasteEnabled = false, closed = false, ownImage = false;
    function setPreview(blob, own) {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      imageBlob = blob; ownImage = !!own; clearImage = false; imageUrl = blob ? URL.createObjectURL(blob) : '';
      preview.innerHTML = imageUrl ? '<img alt="Ausgewähltes Artikelbild" src="' + imageUrl + '">' : '<span>Kein Artikelbild</span>';
      dlg.querySelector('[data-image-remove]').disabled = !imageUrl && !item.image_id;
    }
    function close() {
      if (closed) return; closed = true;
      document.removeEventListener('paste', onPaste);
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      dlg.close(); dlg.remove();
    }
    function onPaste(event) {
      if (!dlg.open || !pasteEnabled) return;
      var files = Array.from(event.clipboardData && event.clipboardData.items || [])
        .map(function (entry) { return entry.getAsFile(); }).filter(function (file) { return file && /^image\/(png|jpeg|webp)$/.test(file.type); });
      if (!files.length) { status.textContent = 'In der Zwischenablage wurde kein PNG-, JPEG- oder WebP-Bild gefunden.'; return; }
      event.preventDefault(); setPreview(files[0], true); pasteEnabled = false;
      status.textContent = 'Zwischenablagebild ausgewählt. Mit „Übernehmen“ wird es diesem Angebot hinzugefügt.';
    }
    dlg.querySelector('.an-close').onclick = close;
    dlg.addEventListener('cancel', function (event) { event.preventDefault(); close(); });
    dlg.querySelector('input[type=file]').onchange = function (event) {
      var file = event.target.files && event.target.files[0];
      if (!file) return;
      if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) {
        status.textContent = 'Bitte ein PNG-, JPEG- oder WebP-Bild bis 8 MB wählen.'; return;
      }
      setPreview(file, true); status.textContent = 'Bild ausgewählt. Mit „Übernehmen“ wird es dem Angebot und bei vorhandenem Strichcode auch StrichcodeBilder hinzugefügt.';
    };
    dlg.querySelector('[data-image-paste]').onclick = function () {
      pasteEnabled = true; status.textContent = 'Jetzt das Bild mit Strg+V einfügen.';
      dlg.querySelector('[data-image-paste]').focus();
    };
    dlg.querySelector('[data-image-remove]').onclick = function () {
      setPreview(null); clearImage = true; status.textContent = 'Das Artikelbild wird beim Übernehmen entfernt.';
    };
    if (drinks) {
      var depositMode = dlg.querySelector('[data-item-field="deposit_mode"]');
      var depositInput = dlg.querySelector('[data-item-field="deposit_cents"]');
      depositMode.addEventListener('change', function () {
        var free = depositMode.value === 'no';
        depositInput.disabled = free;
        if (free) depositInput.value = '0.00';
        else if (depositInput.value === '0.00') depositInput.value = '';
      });
    }
    dlg.querySelector('[data-image-search]').onclick = function () {
      run(async function () {
        var key = dlg.querySelector('[data-item-field="barcode"]').value.trim()
          || dlg.querySelector('[data-item-field="article_number"]').value.trim()
          || dlg.querySelector('[data-item-field="name"]').value.trim();
        if (!key) { status.textContent = 'Bitte zuerst Artikelnummer, EAN oder Artikelnamen eingeben.'; return; }
        status.textContent = 'Die vorhandene Bildquelle wird durchsucht …';
        var query = { article_number: dlg.querySelector('[data-item-field="article_number"]').value.trim(),
          barcode: dlg.querySelector('[data-item-field="barcode"]').value.trim() || key };
        var result = await lookupMasterImages([query]);
        var blob = imageForMaster(result, query);
        if (!blob) { status.textContent = 'Kein Bild für diese Nummer oder EAN gefunden. Du kannst eine Datei wählen oder ein Bild einfügen.'; return; }
        setPreview(blob); status.textContent = 'Bild gefunden. Mit „Übernehmen“ wird es nur diesem Angebot zugeordnet.';
      });
    };
    dlg.querySelector('[data-item-save]').onclick = function () {
      run(async function () {
        var value = function (key) { return dlg.querySelector('[data-item-field="' + key + '"]'); };
        var name = value('name').value.trim();
        if (!name) { status.textContent = 'Bitte einen Artikelnamen eingeben.'; value('name').focus(); return; }
        var volume = drinks ? readVolume(value('volume')) : null;
        if (drinks && !value('volume').checkValidity()) { status.textContent = value('volume').validationMessage; return; }
        var imageId = item.image_id;
        if (imageBlob) {
          status.textContent = 'Das Bild wird sicher dem Angebotsentwurf zugeordnet …';
          if (ownImage && value('barcode').value.trim()) {
            try { await saveMasterImage(imageBlob, value('barcode').value.trim()); }
            catch (error) {
              console.error('[Angebote] Stammbild speichern', error);
              status.textContent = 'Das Produktbild konnte nicht in StrichcodeBilder gespeichert werden. Bitte erneut versuchen. Das Bild wurde nicht übernommen.';
              return;
            }
          }
          imageId = await upload(imageBlob);
        } else if (clearImage) imageId = '';
        edit(function () {
          item.name = name;
          item.price_cents = M.cents(value('price_cents').value);
          item.old_price_cents = M.cents(value('old_price_cents').value);
          item.article_number = value('article_number').value.trim();
          item.barcode = value('barcode').value.trim();
          item.description = value('description').value.trim();
          if (drinks) {
            item.units = value('units').value === '' ? null : Number(value('units').value);
            item.volume_ml = volume;
            item.packaging = value('packaging').value;
            item.deposit_free = value('deposit_mode').value === 'no';
            item.deposit_cents = item.deposit_free ? 0 : M.cents(value('deposit_cents').value);
          }
          item.image_id = imageId;
        });
        if (imageBlob || clearImage) pendingImageUrls.delete(itemId);
        renderItems(); renderInspector(); close();
      });
    };
    document.addEventListener('paste', onPaste);
    dlg.addEventListener('change', function (event) {
      if (event.target.dataset.itemField === 'volume') readVolume(event.target);
    });
    document.body.appendChild(dlg); dlg.showModal();
    var existingImage = preview.querySelector('[data-image-id]');
    if (existingImage) loadThumbnail(existingImage);
  }
  async function save() {
    $('an-state').textContent = 'Wird gespeichert …';
    if (cmsAction) {
      var saved = cmsSession ? await cmsSession.save(data) : await window.AngeboteDataverse.save(cmsAction, data);
      if (!saved) { await closeCmsPreview(); return; }
      cmsAction = saved;
      if (cmsSession) data = M.clone(cmsAction.data);
      dirty = false; renderEditor(); return;
    }
    var response = record ? await M.request('/api/angebote-verwaltung/' + record.id, M.json('PUT', { version: record.version, data: data }))
      : await M.request('/api/angebote-verwaltung', M.json('POST', { data: data }));
    record = response.action; data = M.clone(record.draft); config = response.config; dirty = false;
    renderEditor(); $('an-state').textContent = 'Entwurf gespeichert · Veröffentlichung bleibt getrennt';
  }
  async function transfer() {
    var target = designTarget, current = !weeklyTarget() && selection();
    var sourceId = current && current.item_id || designItemId, source = data.items.find(function (it) { return it.id === sourceId; });
    if (!source) throw M.problem('Bitte zuerst einen Artikel als Quelle wählen.');
    var others = data.items.filter(function (it) { return it.id !== sourceId; }), options = M.transferOptions(data, target);
    if (!others.length) throw M.problem('Zum Übertragen werden mindestens zwei Artikel benötigt.');
    var names = { card: 'Homepage-/Kioskkachel', single: 'Einzelflyer', sheet: 'Sammelflyer', scale: 'Waagenmotiv' };
    var dlg = document.createElement('dialog'); dlg.className = 'an-dialog an-transfer'; dlg.setAttribute('aria-label', 'Gestaltung übertragen');
    dlg.innerHTML = '<form method="dialog"><h2>Gestaltung übertragen</h2><p>Quelle: Artikel „' + M.esc(source.name) + '“ · Ziel: ' + names[target]
      + '. Artikeldaten, Preise und Bildzuordnungen sowie andere Ausgabeziele bleiben unverändert.</p>'
      + '<fieldset><legend>Zielkacheln</legend>' + others.map(function (it) {
        return '<label class="an-check"><input type="checkbox" data-transfer-item="' + it.id + '"> ' + M.esc(it.name || 'Neuer Artikel') + '</label>'; }).join('') + '</fieldset>'
      + '<fieldset><legend>Eigenschaften</legend>' + options.map(function (option) {
        return '<label class="an-check"><input type="checkbox" data-transfer-prop="' + option.id + '"> ' + option.label + '</label>'; }).join('') + '</fieldset>'
      + '<p role="status" data-transfer-summary>Bitte Zielkacheln und Eigenschaften auswählen.</p><ul class="an-quality-list" data-transfer-changes></ul>'
      + '<div class="an-actions"><button type="button" data-transfer-cancel>Abbrechen</button><button type="submit" class="an-primary" data-transfer-apply disabled>Übertragen</button></div></form>';
    var previous = document.activeElement;
    function chosen(name) { return Array.from(dlg.querySelectorAll('[data-transfer-' + name + ']:checked'), function (box) { return box.dataset['transfer' + name[0].toUpperCase() + name.slice(1)]; }); }
    function swatch(value) { return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : String(value); }
    function update() {
      var items = chosen('item'), props = chosen('prop'), list = dlg.querySelector('[data-transfer-changes]'), total = 0;
      list.replaceChildren();
      M.transferPlan(data, target, sourceId, items, props).forEach(function (plan) {
        plan.changes.forEach(function (change) {
          total++; var row = document.createElement('li');
          row.textContent = plan.item_name + ' · ' + change.label + ': ' + swatch(change.from) + ' → ' + swatch(change.to); list.appendChild(row);
        });
      });
      dlg.querySelector('[data-transfer-summary]').textContent = !items.length || !props.length ? 'Bitte Zielkacheln und Eigenschaften auswählen.'
        : total ? items.length + ' Kachel(n) · ' + props.length + ' Eigenschaft(en) · ' + total + ' Änderung(en)' : 'Die gewählten Kacheln haben bereits diese Werte. Es wird nichts geändert.';
      dlg.querySelector('[data-transfer-apply]').disabled = !total;
    }
    function close() { dlg.close(); dlg.remove(); if (previous && previous.isConnected) previous.focus(); }
    dlg.addEventListener('change', update);
    dlg.querySelector('[data-transfer-cancel]').onclick = close;
    dlg.addEventListener('cancel', function (event) { event.preventDefault(); close(); });
    dlg.querySelector('form').onsubmit = function (event) {
      event.preventDefault();
      var items = chosen('item'), props = chosen('prop');
      close(); edit(function () { M.transferApply(data, target, sourceId, items, props); }, true); renderInspector();
    };
    document.body.appendChild(dlg); dlg.showModal();
  }
  async function publish() {
    await M.preflight(data);
    if (!(await M.dialog('Für Kunden veröffentlichen?', data.items.length + ' Angebote · ' + M.date(data.valid_from) + ' bis ' + M.date(data.valid_to)
        + '. Die bisherige Kundenfassung wird ersetzt. Druck und Waage werden nicht ausgelöst.', 'Jetzt freigeben'))) return;
    if (dirty || !record) await save();
    var response = await M.request('/api/angebote-verwaltung/' + record.id + '?action=publish', M.json('POST', { version: record.version }));
    record = response.action; data = M.clone(record.draft); dirty = false; renderEditor();
    $('an-output-status').textContent = 'Freigegeben für den gewählten Gültigkeitszeitraum. Es wurde nichts an die Waage gesendet.';
  }
  async function printCanvases(canvases, labels) {
    var container = $('an-print');
    if (!container) { container = document.createElement('div'); container.id = 'an-print'; document.body.appendChild(container); }
    container.replaceChildren();
    canvases.forEach(function (canvas, index) {
      var div = document.createElement('div'); div.className = 'an-print-page';
      var image = document.createElement('img'); image.src = canvas.toDataURL('image/png'); image.alt = labels[index]; div.appendChild(image); container.appendChild(div);
    });
    await Promise.all(Array.from(container.querySelectorAll('img'), function (img) { return img.decode(); }));
    document.body.classList.add('an-printing'); window.print();
  }
  async function print() {
    await printCanvases(await M.preflight(data), data.layout.pages.map(function () { return data.title; }));
  }
  async function printSingles() {
    M.validate(data);
    var layouts = data.layout.targets && data.layout.targets.single;
    if (!Array.isArray(layouts) || layouts.length !== data.items.length) {
      throw M.problem('Bitte erst für jeden Artikel einen Einzelflyer gestalten.');
    }
    var canvases = [];
    for (var item of data.items) {
      var result = await M.renderTarget(data, 'single', item.id, 2);
      if (result.errors.length) throw M.problem(result.errors[0]);
      canvases.push(result.canvas);
    }
    await printCanvases(canvases, data.items.map(function (item) { return data.title + ' · ' + item.name; }));
  }
  window.addEventListener('afterprint', function () {
    document.body.classList.remove('an-printing');
    var container = $('an-print'); if (container) container.replaceChildren();
  });
  async function applyWeeklyDesign(source, presetName) {
    var updated = M.clone(data); await M.adoptWeekly(updated, source, presetName);
    checkpoint();
    if (!data.layout.cms) {
      data = updated;
      var firstOrigin = M.designProvenanceState(updated.layout, 'sheet');
      M.setDesignProvenance(data.layout, 'sheet', firstOrigin.known ? firstOrigin.name : 'Gespeicherter Bereichsstandard');
      M.rememberDesign(data); page = 0; selected = ''; designTarget = 'sheet'; changed(); renderEditor(); return;
    }
    if (designTarget === 'sheet') {
      M.cmsFor(data, 'sheet', true);
      var keptTargets = data.layout.cms.targets;
      data.layout.cms = M.clone(updated.layout.cms); data.layout.cms.targets = keptTargets;
      data.layout.template = updated.layout.template; data.layout.pages = updated.layout.pages;
    } else {
      M.cmsFor(data, designTarget, true);
      data.layout.cms.targets[designTarget] = M.clone(updated.layout.cms);
    }
    var inherited = M.designProvenanceState(updated.layout, 'sheet');
    M.setDesignProvenance(data.layout, designTarget, inherited.known ? inherited.name : 'Gespeicherter Bereichsstandard');
    M.rememberDesign(data, designTarget); page = 0; selected = ''; changed(); renderEditor();
  }
  // Eigene Vorlagen (Design-Einstellungen → Eigene Vorlagen) für Plakat bzw. Einzelflyer in der Aktion wählbar machen.
  var presetCache = null;
  async function refreshPresetPicker() {
    var picker = root.querySelector('[data-action-preset]'); if (!picker) return;
    var usable = !!data && !!data.layout.cms && !M.isScaleTarget(designTarget);
    var presetKind = designTarget === 'single' ? 'flyer' : 'plakat', key = usable + ':' + presetKind;
    if (picker.dataset.key === key && presetCache) return;
    var note = root.querySelector('[data-action-preset-note]');
    if (note) note.textContent = usable ? '' : 'Eigene Vorlagen für dieses Ausgabeziel werden in den Designstandards verwaltet.';
    picker.hidden = !usable; if (!usable) { picker.dataset.key = key; return; }
    if (!presetCache) { try { var result = await M.request('/api/cms-config'); presetCache = result.data && result.data.design_presets || {}; } catch (error) { presetCache = {}; } }
    var list = presetCache[presetKind] || [];
    picker.dataset.key = key;
    picker.innerHTML = '<option value="">Eigene Vorlage laden …</option>' + list.map(function (entry, index) {
      return '<option value="' + index + '">' + M.esc(entry.name) + '</option>';
    }).join('');
    picker.hidden = !list.length;
    if (note) note.textContent = list.length ? '' : 'Noch keine eigenen Vorlagen für dieses Ausgabeziel gespeichert.';
  }
  async function saveOwnPreset() {
    var field = root.querySelector('[data-desktop-preset-name]'), name = field.value.trim();
    var status = root.querySelector('[data-desktop-preset-status]'); status.textContent = '';
    if (!name) { field.setCustomValidity('Bitte einen Vorlagennamen eingeben.'); field.reportValidity(); field.oninput = function () { field.setCustomValidity(''); }; return; }
    var result = await M.request('/api/cms-config');
    if (!result.data || typeof result.data !== 'object') throw M.problem('Die eigenen Vorlagen konnten nicht geladen werden.');
    var all = M.clone(result.data.design_presets || {}), kind = designTarget === 'single' ? 'flyer' : 'plakat';
    var list = all[kind] || (all[kind] = []), index = list.findIndex(function (entry) { return entry.name === name; });
    if (index >= 0 && !(await M.dialog('Vorlage ersetzen?', '„' + name + '“ wird durch die aktuelle Gestaltung ersetzt.', 'Vorlage ersetzen'))) return;
    var design = M.clone(M.cmsFor(data, designTarget).config); delete design.design_provenance;
    var entry = { name: name, data: design, ts: Date.now() };
    if (index < 0) list.push(entry); else list[index] = entry;
    await M.request('/api/cms-config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'design_presets', wert: all }) });
    presetCache = all; delete root.querySelector('[data-action-preset]').dataset.key;
    field.value = ''; await refreshPresetPicker();
    status.textContent = 'Vorlage „' + name + '“ gespeichert.';
  }
  async function loadOwnPreset(picker) {
    var list = presetCache && presetCache[designTarget === 'single' ? 'flyer' : 'plakat'] || [], entry = list[Number(picker.value)];
    picker.value = ''; if (!entry) return;
    if (!(await M.dialog('Eigene Vorlage laden?', '„' + entry.name + '“ ersetzt die Gestaltung des gewählten Ausgabeziels. Andere Ausgaben, Artikel und Preise bleiben erhalten. Zum Behalten bitte die Aktion speichern.', 'Vorlage laden'))) return;
    run(function () { return applyWeeklyDesign(entry.data, entry.name); });
  }
  async function scale() {
    await M.preflight(data);
    if (dirty || !record) await save();
    await (async function () {
        var draft = M.clone(data), actionHash = await M.hash(record.id, 12), revision = await M.hash(M.uid(), 12);
        var prefix = '21_' + config.scale_scope + '_' + actionHash + '_';
        window.KWerbebilder.uebertragen({
          titel: 'Angebot „' + draft.title + '“ · Plakat und Einzelartikel',
          art: 'dauer', praefix: prefix, aktion: actionHash, scope: config.scale_scope, nurAktion: true, nurVorschau: !config.scale_enabled, verwaltetesAngebot: true,
          hinweisDauer: 'Gültig ' + M.date(draft.valid_from) + ' – ' + M.date(draft.valid_to) + '. Abgelaufene Bilder werden beim nächsten Online-Abgleich deaktiviert.',
          erzeuge: async function (art, progress, cancelled, dimensions) {
            var posters = await M.scaleImages(draft, 'full', dimensions), singles = await M.scaleImages(draft, 'single', dimensions), result = [];
            var scaleTargets = draft.layout.targets && draft.layout.targets.scale && draft.layout.targets.scale.length ? draft.layout.targets.scale : null;
            var itemIds = scaleTargets ? scaleTargets.map(function (entry) { return entry.item_id; }) : draft.items.map(function (entry) { return entry.id; });
            var images = posters.map(function (canvas, n) { return { canvas: canvas, titel: posters.length > 1 ? 'Plakat – Seite ' + (n + 1) : 'Plakat' }; })
              .concat(singles.map(function (canvas, n) {
                var article = draft.items.find(function (entry) { return entry.id === itemIds[n]; });
                return { canvas: canvas, titel: article ? article.name + ' · ' + (article.price_cents == null ? 'Preis offen' : M.money(article.price_cents) + ' €') : 'Bild ' + (n + 1) };
              }));
            for (var n = 0; n < images.length; n++) {
              if (cancelled()) return [];
              progress(n + 1, images.length);
              var blob = await new Promise(function (resolve) { images[n].canvas.toBlob(resolve, 'image/jpeg', .94); });
              if (!blob) throw M.problem('Das Waagenbild konnte nicht erstellt werden.');
              result.push({ name: prefix + revision + '_' + draft.valid_from.replace(/-/g, '') + '_' + draft.valid_to.replace(/-/g, '') + '_' + String(n + 1).padStart(2, '0') + '.jpg', blob: blob, an: true,
                titel: images[n].titel });
            }
            return result;
          }
        });
    })();
  }
  function move(dx, dy) {
    var e = selection(); if (!e) return;
    var size = activeSize();
    edit(function () { e.x = Math.max(0, Math.min(size.w - e.w, e.x + dx)); e.y = Math.max(0, Math.min(size.h - e.h, e.y + dy)); }, true);
    renderInspector();
  }
  function bind() {
    root.onkeydown = function (event) {
      if (outputMode() || objectTransaction) return;
      if (event.ctrlKey || event.metaKey) liveControl = null;
      var undoButton = root.querySelector('[data-history=undo]'), redoButton = root.querySelector('[data-history=redo]');
      if (undoButton && redoButton) D.historyShortcut(event, function () { undoButton.click(); }, function () { redoButton.click(); });
    };
    $('an-overview').onclick = function () { run(overview); };
    $('an-reload-saved').onclick = function () { if (record || cmsAction) run(async function () {
      if (!(await discard())) return;
      var previous = M.clone(data), previousUndo = undo.slice(), previousRedo = redo.slice();
      if (cmsAction) {
        var fresh = (await window.AngeboteDataverse.load()).find(function (entry) { return entry.id === cmsAction.id; });
        if (!fresh) throw M.problem('Diese Aktion ist nicht mehr vorhanden. Bitte die Übersicht erneut öffnen.');
        cmsAction = fresh; data = M.clone(fresh.data); dirty = false; selected = '';
        designItemId = data.items[0]?.id || '';
      } else await open(record.id);
      if (JSON.stringify(previous) !== JSON.stringify(data)) {
        previousUndo.push(previous); if (previousUndo.length > 30) previousUndo.shift();
        undo = previousUndo; redo = [];
      } else { undo = previousUndo; redo = previousRedo; }
      renderEditor();
    }); };
    $('an-save').onclick = function () { run(save); };
    $('an-add-manual').onclick = function () { var item = M.item(); addItem(item); openItemDialog(item.id); };
    if ($('an-add-catalog')) $('an-add-catalog').onclick = function () { run(picker); };
    $('an-page-prev').onclick = function () { page--; selected = ''; renderInspector(); preview().catch(M.error); };
    $('an-page-next').onclick = function () { page++; selected = ''; renderInspector(); preview().catch(M.error); };
    $('an-publish').onclick = function () { run(publish); }; $('an-print-single').onclick = function () { run(printSingles); };
    $('an-print-action').onclick = function () { run(print); };     $('an-scale').onclick = function () { run(scale); };
    $('an-transfer').onclick = function () { run(transfer); };
    root.onclick = async function (event) {
      var b = event.target.closest('button');
      if (!b || b.disabled || busy) return;
      if (b.hasAttribute('data-article-prev') || b.hasAttribute('data-article-next')
        || b.hasAttribute('data-motiv-prev') || b.hasAttribute('data-motiv-next')) {
        var index = data.items.findIndex(function (item) { return item.id === designItemId; });
        var back = b.hasAttribute('data-article-prev') || b.hasAttribute('data-motiv-prev');
        var next = data.items[index + (back ? -1 : 1)];
        if (next) selectArticle(next.id);
        return;
      }
      if (b.dataset.editorMode) {
        previewMode = b.dataset.editorMode; D.selectPreview(root, previewMode, 'data-editor-mode');
        preview().catch(M.error); return;
      }
      if (b.dataset.layoutTarget) {
        var objectPanel = root.querySelector('.an-object-inline:not([hidden])');
        var objectGroup = objectPanel && objectPanel.dataset.objectGroup;
        if (root._objectProperties) root._objectProperties.close(false);
        designTarget = b.dataset.layoutTarget;
        if (!data.items.some(function (item) { return item.id === designItemId; })) designItemId = data.items[0] ? data.items[0].id : '';
        $('an-style-controls').innerHTML = D.controls(controlLayout()); D.expandGroups($('an-style-controls'));
        selected = ''; previewMode = 'paper'; renderInspector();
        try {
          await preview();
          if (objectGroup) root._objectProperties.open(objectGroup);
        } catch (error) { M.error(error); }
        return;
      }
      if (b.dataset.editItem) { openItemDialog(b.dataset.editItem); return; }
      if (b.dataset.cmsPalette) {
        run(async function () {
          var kind = b.dataset.cmsKind, cfg = M.cmsFor(data, designTarget).config;
          var palette = M.palettes.find(function (entry) { return entry.id === b.dataset.cmsPalette; });
          if (!palette) throw M.problem('Diese Farbpalette ist nicht mehr verfügbar. Bitte die Gestaltung erneut öffnen.');
          if (D.cmsPaletteState(cfg, kind).custom
            && !(await M.dialog('Eigene Farben ersetzen?', 'Die Farbpalette ersetzt die eigenen Farben nur im aktuellen Ausgabeziel. Positionen, Schrift und andere Ausgaben bleiben erhalten.', 'Palette übernehmen'))) return;
          var values = D.cmsPaletteValues(palette.colors, cfg, kind);
          edit(function () { D.applyCmsPaletteValues(M.cmsFor(data, designTarget, true).config, kind, values); });
          renderEditor();
        });
        return;
      }
      if (b.dataset.offerPalette) {
        run(async function () {
          var target = designTarget, palette = M.clone(M.styleOf(data.layout, target));
          if (!(await D.applyPalette(palette, b.dataset.offerPalette))) return;
          edit(function () { M.applyPaletteColors(data, target, M.effectiveColors(palette)); });
          renderEditor();
        });
        return;
      }
      if (b.dataset.step) setStep(b.dataset.step);
      if (outputMode()) return;
      if (b.dataset.select) {
        var stufe = $('an-stage');
        if (stufe && stufe._pointerDone && event.detail) { stufe._pointerDone = false; return; }
        activateSelection(b.dataset.select, event, stufe && stufe._dragMoved);
      }
      if (b.dataset.remove) {
        var removedIndex = data.items.findIndex(function (item) { return item.id === b.dataset.remove; });
        var remaining = data.items.filter(function (it) { return it.id !== b.dataset.remove; });
        /* Vor dem Umbau zurücksetzen, damit die Live-Vorschau nicht noch mit der
           gelöschten Artikel-ID rendert (Fehlerdialog „Zielgestaltung nicht
           vorhanden" blockierte dann die ganze Oberfläche). */
        if (designItemId === b.dataset.remove) designItemId = remaining.length ? remaining[Math.min(removedIndex, remaining.length - 1)].id : '';
        edit(function () { data.items = data.items.filter(function (it) { return it.id !== b.dataset.remove; });
          data.layout.pages.forEach(function (p) { p.elements = p.elements.filter(function (e) { return e.item_id !== b.dataset.remove; }); });
          M.ensureTargets(data);
          if (data.layout.mode === 'template') M.applyTemplate(data); page = Math.min(page, data.layout.pages.length - 1);
        });
        pendingImages.delete(b.dataset.remove); pendingImageUrls.delete(b.dataset.remove);
        renderItems(); renderInspector();
      }
      if (b.dataset.up || b.dataset.highlight) {
        edit(function () {
          var i = data.items.findIndex(function (it) { return it.id === (b.dataset.up || b.dataset.highlight); });
          if (b.dataset.up && i > 0) { var old = data.items[i - 1]; data.items[i - 1] = data.items[i]; data.items[i] = old; }
          if (b.dataset.highlight) {
            data.items[i].highlight = !data.items[i].highlight;
            Object.keys(data.layout.targets || {}).forEach(function (target) {
              var entry = data.layout.targets[target].find(function (candidate) { return candidate.item_id === data.items[i].id; });
              var frame = entry && entry.elements.find(function (element) { return element.type === 'shape'; });
              if (frame) frame.fill = data.items[i].highlight ? '#f2ead8' : data.layout.card_background;
            });
          }
          if (data.layout.mode === 'template') M.applyTemplate(data);
          M.ensureTargets(data);
        }); renderItems();
      }
      if (b.dataset.addElement || b.hasAttribute('data-replace-image')) {
        var type = b.dataset.addElement, imageId = '';
        if (weeklyTarget()) {
          if (type === 'image') {
            var select = root.querySelector('.an-weekly-tools [data-preview-element]');
            if (!select.value) {
              var item = designItemId || data.items[0].id;
              var option = Array.from(select.options).find(function (entry) { return entry.value === item + ':img'; });
              if (option) { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })); }
            }
            root.querySelector('[data-x-image]').click();
          }
          return;
        }
        if (type === 'image' || b.hasAttribute('data-replace-image')) {
          var replace = b.hasAttribute('data-replace-image') ? selection() : null;
          var input = document.createElement('input'); input.type = 'file'; input.accept = 'image/jpeg,image/png,image/webp';
          input.onchange = function () { run(async function () {
            var id = await upload(input.files[0]);
            if (!id) return;
            if (replace) { edit(function () { replace.image_id = id; }, true); renderInspector(); }
            else insertElement(type, id);
          }); }; input.click(); return;
        }
        insertElement(type, imageId);
      }
      if (b.dataset.nudge) { var nudge = b.dataset.nudge.split(',').map(Number); move(nudge[0], nudge[1]); }
      if (b.dataset.transform && selection()) {
        edit(function () {
          var e = selection(), action = b.dataset.transform;
          if (action === 'straight') e.rotation = 0;
          else if (action === 'left' || action === 'right') e.rotation = ((e.rotation + (action === 'right' ? 15 : -15) + 540) % 360) - 180;
          else {
            var size = activeSize(), factor = action === 'larger' ? 1.1 : 1 / 1.1;
            factor = Math.max(8 / e.w, 8 / e.h, Math.min(factor, size.w / e.w, size.h / e.h));
            var w = e.w * factor, h = e.h * factor;
            e.x = Math.max(0, Math.min(size.w - w, e.x + (e.w - w) / 2));
            e.y = Math.max(0, Math.min(size.h - h, e.y + (e.h - h) / 2));
            e.w = w; e.h = h;
          }
          constrainElement(e);
        }, true); renderInspector();
      }
      if (b.dataset.elementAction && selection()) {
        if (b.dataset.elementAction === 'delete' && !canRemoveElement(selection())) {
          await M.error(M.problem('Standardelemente bleiben erhalten. Bitte über „Sichtbarkeit“ ausblenden.'));
          return;
        }
        edit(function () {
          var e = selection(), i = elements().indexOf(e), action = b.dataset.elementAction;
          if (action === 'delete') { elements().splice(i, 1); selected = ''; }
          if (action === 'copy' || action === 'ghost') { var size = activeSize(), copy = M.clone(e); copy.id = M.uid(); copy.added = true; copy.x = Math.min(size.w - copy.w, e.x + 12); copy.y = Math.min(size.h - copy.h, e.y + 12); if (action === 'ghost') copy.opacity = .35; elements().push(copy); selected = copy.id; }
          if (action === 'forward' && i < elements().length - 1) { elements().splice(i, 1); elements().splice(i + 1, 0, e); }
          if (action === 'back' && i > 0) { elements().splice(i, 1); elements().splice(i - 1, 0, e); }
        }, true); renderInspector();
      }
      if (b.dataset.history) {
        var source = b.dataset.history === 'undo' ? undo : redo, dest = b.dataset.history === 'undo' ? redo : undo;
        if (source.length) { dest.push(M.clone(data)); data = source.pop(); page = Math.min(page, data.layout.pages.length - 1); changed(); renderEditor(); }
      }
      if (b.id === 'an-template' || b.id === 'an-defaults') {
        if (b.id === 'an-defaults' && data.kind === 'weekly' && (!data.layout.cms || !M.isScaleTarget(designTarget))) {
          if (!(await M.dialog('CMS-Wochenvorlage übernehmen?', 'Die aktuelle CMS-Vorlage ersetzt nur die Gestaltung des gewählten Ausgabeziels. Andere Ausgaben, Artikel und Preise bleiben erhalten. Alte freie Wochenlayouts werden dabei insgesamt auf die CMS-Vorlage umgestellt.', 'CMS-Vorlage übernehmen'))) return;
          run(function () { return applyWeeklyDesign(); });
          return;
        }
        var standards = b.id === 'an-defaults' && designTarget !== 'sheet';
        if (!(await M.dialog('Gestaltung ersetzen?', standards
          ? 'Alle Artikel im aktuellen Ausgabeziel erhalten die gespeicherten Designstandards. Freie Positionen und eigene Gestaltungselemente dieses Ziels werden ersetzt. Andere Ausgaben, Artikel und Preise bleiben erhalten.'
          : 'Die freien Positionen und eigenen Gestaltungselemente im aktuellen Ausgabeziel werden durch die gewählte Vorlage ersetzt. Bei Einzelansichten betrifft das nur den ausgewählten Artikel. Andere Ausgaben, Artikel und Preise bleiben erhalten.', 'Vorlage anwenden'))) return;
        run(async function () {
          var layout = data.layout;
          if (b.id === 'an-defaults') {
            var result = await M.request('/api/angebote-verwaltung?view=design'); layout = result.design[data.kind];
            if (data.kind === 'drinks' && designTarget === 'single' && result.design.drinks_single)
              layout = result.design.drinks_single;
            if (M.isScaleTarget(designTarget)) layout = result.design.scale_large || layout;
          }
          edit(function () {
            M.preserveBackgrounds(data);
            if (b.id === 'an-defaults') {
              var targets = data.layout.targets, pages = data.layout.pages, mode = data.layout.mode, kept = {}, oldLayout = data.layout;
              Object.keys(data.layout.adjustments || {}).forEach(function (key) {
                if (key.split(':')[0] !== designTarget) kept[key] = data.layout.adjustments[key];
              });
              if (designTarget === 'sheet') {
                data.layout = M.clone(layout); data.layout.targets = targets; data.layout.pages = pages; data.layout.mode = mode;
                data.layout.design_origin = oldLayout.design_origin;
                if (oldLayout.design_provenance) data.layout.design_provenance = M.clone(oldLayout.design_provenance);
                else delete data.layout.design_provenance;
                data.layout.target_styles = {};
                ['card', 'single', 'scale'].forEach(function (target) {
                  var style = M.styleOf(oldLayout, target); delete style.density; data.layout.target_styles[target] = style;
                });
              } else {
                M.setTargetStyle(data.layout, designTarget, function (style) { Object.assign(style, M.styleOf(layout, designTarget)); delete style.density; });
              }
              Object.keys(layout.adjustments || {}).forEach(function (key) {
                if (key.split(':')[0] === designTarget) kept[key] = M.clone(layout.adjustments[key]);
              });
              data.layout.adjustments = kept;
            }
            if (designTarget === 'sheet') { M.applyTemplate(data); page = 0; }
            else if (standards) M.applyTargetStyleToAll(data, designTarget);
            else M.applyTargetTemplate(data, designTarget, designItemId);
            if (b.id === 'an-defaults') {
              var inherited = M.designProvenanceState(layout, designTarget);
              M.setDesignProvenance(data.layout, designTarget, inherited.known ? inherited.name : 'Gespeicherter Bereichsstandard');
              M.rememberDesign(data, designTarget);
            }
            selected = '';
          });
          renderEditor();
        });
      }
      if (b.id === 'an-add-page') {
        edit(function () { var empty = M.clone(data); empty.items = []; M.applyTemplate(empty); data.layout.pages.push(empty.layout.pages[0]); page = data.layout.pages.length - 1; }, true);
        selected = ''; renderInspector(); preview().catch(M.error);
      }
      if (b.id === 'an-remove-page') {
        if (data.layout.pages.length <= 1) { await M.dialog('Eine Seite bleibt', 'Ein Flyer benötigt mindestens eine Seite.'); return; }
        if (!(await M.dialog('Seite entfernen?', 'Alle Gestaltungselemente dieser Seite werden entfernt. Artikel bleiben in der Erfassung und müssen vor der Ausgabe auf einer Seite platziert sein.', 'Seite entfernen'))) return;
        edit(function () { data.layout.pages.splice(page, 1); page = Math.min(page, data.layout.pages.length - 1); selected = ''; }, true); renderInspector();
      }
      if (b.id === 'an-undo' || b.id === 'an-undo-toolbar') {
        if (undo.length) { redo.push(M.clone(data)); data = undo.pop(); page = Math.min(page, data.layout.pages.length - 1); M.ensureTargets(data); changed(); renderEditor(); }
      }
    };
    root.onchange = function (event) {
      if (outputMode()) {
        if (event.target.id === 'an-design-item') selectArticle(event.target.value);
        return;
      }
      var target = event.target;
      if (target.matches('[data-action-preset]')) { loadOwnPreset(target); return; }
      if (event.type === 'change' && target === liveControl) {
        liveControl = null;
        if (!target.validity.valid || target.type === 'number' && target.value === '') {
          target.value = liveValue;
          M.error(M.problem('Bitte einen gültigen Zahlenwert eingeben. Der letzte gültige Wert bleibt erhalten.'));
        }
        return;
      }
      if (target.hasAttribute('data-cms-family') || target.hasAttribute('data-cms-variant')) {
        var kind = target.dataset.cmsKind;
        var family = M.styleFamilies.find(function (entry) { return entry[0] === target.value; });
        var template = target.hasAttribute('data-cms-family') ? family && family[2] : target.value;
        if (!template) { M.error(M.problem('Dieser Stil ist nicht mehr verfügbar. Bitte die Gestaltung erneut öffnen.')); return; }
        edit(function () {
          M.cmsFor(data, designTarget, true).config[kind + 'Template'] = template;
          if (kind === 'plakat' && designTarget === 'sheet') data.layout.template = template;
        });
        renderEditor(); return;
      }
      if (target.dataset.cmsConfig) {
        if (!target.reportValidity()) return;
        edit(function () {
          var currentConfig = M.cmsFor(data, designTarget, true).config;
          currentConfig[target.dataset.cmsConfig] = target.type === 'number' ? Number(target.value) : target.value;
          if (target.dataset.cmsConfig.endsWith('_tagPreset')) {
            var prefix = target.dataset.cmsConfig.split('_')[0], preset = window.WochenangeboteRenderer.TAG_PRESETS[target.value], cfg = currentConfig;
            if (preset) {
              cfg[prefix + '_tagShape'] = preset.tagShape; cfg[prefix + '_tagRadius'] = preset.tagRadius;
              cfg[prefix + '_priceStripColor'] = preset.tagShape === 'price-image' ? '#fff000' : preset.tagColor;
              cfg[prefix + '_priceImageColor'] = preset.tagShape === 'price-image' ? preset.tagColor : '#ffffff';
              if (root.querySelector('.an-object-dialog[open],.an-price-panel')) root._objectProperties.syncValues();
              else { $('an-style-controls').innerHTML = D.controls(controlLayout()); D.expandGroups($('an-style-controls')); }
            }
          }
          if (target.dataset.cmsConfig === 'plakatTemplate') data.layout.template = target.value;
        });
      }
      if (target.id === 'an-cms-item') { selectArticle(target.value); return; }
      if (target.dataset.cmsOverride) {
        if (!target.reportValidity()) return;
        edit(function () {
          var item = data.items.find(function (it) { return it.id === target.dataset.cmsItem; });
          var key = M.weeklyKey(item), overrides = M.cmsFor(data, designTarget, true)[target.dataset.cmsGroup];
          if (!overrides[key]) overrides[key] = {};
          overrides[key][target.dataset.cmsOverride] = Number(target.value);
        });
      }
      if (target.dataset.prop) {
        var it = data.items.find(function (item) { return item.id === target.closest('[data-item-id]').dataset.itemId; });
        edit(function () {
          var prop = target.dataset.prop;
          if (prop.endsWith('_cents')) it[prop] = M.cents(target.value);
          else if (prop === 'units') it.units = target.value === '' ? null : Number(target.value);
          else if (prop === 'volume_ml') it.volume_ml = readVolume(target);
          else if (prop === 'deposit_mode') {
            it.deposit_free = target.value === 'no';
            if (it.deposit_free) it.deposit_cents = 0;
            else if (!target.value || it.deposit_cents === 0) it.deposit_cents = null;
            var pfand = target.closest('[data-item-id]').querySelector('[data-prop=deposit_cents]');
            pfand.disabled = it.deposit_free; pfand.value = it.deposit_cents == null ? '' : M.money(it.deposit_cents);
          }
          else it[prop] = target.value;
        });
        updateItemValues(target.closest('[data-item-id]'), it);
      }
      if (target.dataset.actionProp) {
        edit(function () { data[target.dataset.actionProp] = target.value; });
        $('an-action-summary').textContent = data.title + ' · ' + M.date(data.valid_from) + ' – ' + M.date(data.valid_to);
      }
      if (target.dataset.style && designTarget === 'sheet' && /^(family|variant|template|density)$/.test(target.dataset.style)) {
        run(function () { return changeSheetStructure(target); });
      } else if (target.dataset.style === 'price_preset') {
        edit(function () {
          if (designTarget === 'sheet') D.change(data.layout, target);
          else M.setTargetStyle(data.layout, designTarget, function (style) { D.change(style, target); });
        });
        if (root._objectProperties) root._objectProperties.syncValues();
      } else if (target.dataset.style && (designTarget === 'sheet' || weeklyTarget())) {
        edit(function () { M.preserveBackgrounds(data); D.change(data.layout, target); if (data.layout.mode === 'template' && designTarget === 'sheet') M.applyTemplate(data); });
      } else if (target.dataset.style) {
        var applyStyle = function () { edit(function () { M.setTargetStyle(data.layout, designTarget, function (style) { D.change(style, target); }); M.applyTargetStyleToAll(data, designTarget); }); };
        if (!M.targetCustomized(data, designTarget)) applyStyle();
        else run(async function () {
          if (await M.dialog('Gestaltung ersetzen?', 'Dieses Ausgabeziel enthält frei verschobene oder eigene Elemente. Sie werden durch den gewählten Stil ersetzt. Andere Ausgaben bleiben unverändert.', 'Stil anwenden')) applyStyle();
          else preview().catch(M.error);
        });
      }
      if (target.id === 'an-design-item') { selectArticle(target.value); return; }
      if (target.id === 'an-select-element') {
        selected = target.value; actionSelectedIds.clear(); if (selected) actionSelectedIds.add(selected);
        syncSelectedArticle(); renderInspector(); overlay(); syncMobileSelectionView();
      }
      if (target.dataset.elementProp && selection()) {
        var e = selection();
        edit(function () { e[target.dataset.elementProp] = target.type === 'checkbox' ? target.checked : target.type === 'number' || target.type === 'range' ? Number(target.value) : target.value; }, true);
      }
      if (target.dataset.cmsArticle) {
        var holder = target.closest('[data-cms-article-id]');
        var article = data.items.find(function (it) { return it.id === holder.dataset.cmsArticleId; });
        var field = target.dataset.cmsArticle;
        var value = field === 'name' ? target.value.trim() : M.cents(target.value);
        if (!article || (field === 'name' && !value) || (field === 'price_cents' && value == null) || (field === 'old_price_cents' && target.value.trim() !== '' && value == null)) {
          M.dialog('Bitte prüfen', field === 'name' ? 'Bitte einen Artikelnamen eingeben.' : 'Bitte einen gültigen Preis, z. B. 1,99, eingeben.');
          renderCmsArticle(); return;
        }
        edit(function () { article[field] = value; }, false);
        target.value = field === 'name' ? value : value == null ? '' : M.money(value);
        var option = $('an-design-item') && Array.from($('an-design-item').options).find(function (entry) { return entry.value === article.id; });
        if (option) option.textContent = article.name || 'Neuer Artikel';
        if (data.layout.cms && field === 'name') renderInspector();
      }
    };
    root.oninput = function (event) {
      var target = event.target;
      if (busy || outputMode() || !target.matches('input[type=color],input[type=range],input[type=number]')) return;
      if (!target.matches('[data-cms-config],[data-cms-override],[data-style],[data-element-prop]')) return;
      if (!target.validity.valid || (target.type === 'number' && target.value === '')) return;
      if (liveControl !== target) { checkpoint(); liveControl = target; }
      liveValue = target.value;
      liveApplying = true;
      try { root.onchange(event); } finally { liveApplying = false; }
    };
    var previewStage = $('an-stage'), pointerSelection = null;
    // Pointerdown unterdrueckt native Mausklicks; Loslassen aktiviert auch bei erneuertem Overlay.
    previewStage.addEventListener('pointerup', function (event) {
      var pending = pointerSelection; pointerSelection = null;
      if (!pending || pending.pointerId !== event.pointerId || event.button !== 0) return;
      previewStage._pointerDone = true;
      activateSelection(pending.id, event, previewStage._dragMoved);
    });
    previewStage.addEventListener('pointercancel', function () { pointerSelection = null; });
    previewStage.onpointerdown = function (event) {
      if (outputMode()) return;
      previewStage._dragMoved = false; previewStage._pointerDone = false; pointerSelection = null;
      var resize = event.target.closest('[data-resize]'), rotate = event.target.closest('[data-rotate]'), grab = event.target.closest('[data-move]');
      var seite = event.target.closest('[data-wleft],[data-wright]');
      var seitlich = seite ? (seite.dataset.wleft ? -1 : 1) : 0;
      var hit = seite || resize || rotate || grab || event.target.closest('[data-select]');
      if (!hit || busy || event.button !== 0) return;
      if (hit.dataset.select) pointerSelection = { id: hit.dataset.select, pointerId: event.pointerId };
      if (!(resize || rotate || grab || seite) && (actionMultiMode || event.ctrlKey || event.metaKey || event.shiftKey)) return;
      /* Touch: Antippen wählt beim Loslassen, Ziehen am Element scrollt die Vorschau; Verschieben, Größe
         und Drehen starten nur an den Griffen, damit reines Berühren nie etwas verändert. */
      if (event.pointerType === 'touch' && !(resize || rotate || grab || seite)) return;
      event.preventDefault();
      selected = seite ? hit.dataset.wleft || hit.dataset.wright : resize ? hit.dataset.resize : rotate ? hit.dataset.rotate : grab ? hit.dataset.move : hit.dataset.select;
      var groupDrag = !(resize || rotate || seite) && actionSelectedIds.size > 1 && actionSelectedIds.has(selected);
      if (!groupDrag) { actionSelectedIds.clear(); actionSelectedIds.add(selected); }
      syncSelectedArticle(); renderInspector();
      var e = selection(), size = activeSize(), rect = $('an-stage').getBoundingClientRect(), startX = event.clientX, startY = event.clientY, x = e.x, y = e.y, w = e.w, h = e.h, moved = false;
      var surface = window.AngeboteVorschauEditor;
      var group = groupDrag ? elements().filter(function (item) { return actionSelectedIds.has(item.id) && !item.hidden; }).map(function (item) {
        return { element: item, x: item.x, y: item.y, w: item.w, h: item.h, rotation: item.rotation };
      }) : [];
      var centerX = rect.left + (x + w / 2) / size.w * rect.width, centerY = rect.top + (y + h / 2) / size.h * rect.height;
      function drag(ev) {
        if (ev.pointerId !== event.pointerId) return;
        if (!moved && Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 5) return;
        if (!moved) { checkpoint(); moved = true; $('an-stage')._dragMoved = true; }
        var dx = (ev.clientX - startX) * size.w / rect.width, dy = (ev.clientY - startY) * size.h / rect.height;
        if (rotate) {
          var turn = surface.pointerAngle(centerX, centerY, ev) + 90;
          var snapped = Math.round(turn / 15) * 15;
          e.rotation = Math.round(surface.normalizeTurn(Math.abs(turn - snapped) < 3 ? snapped : turn) * 10) / 10;
        } else if (seite) {
          /* Breite allein: die gegenüberliegende Kante bleibt stehen. */
          var winkel = e.rotation * Math.PI / 180, laengs = dx * Math.cos(winkel) + dy * Math.sin(winkel);
          e.w = Math.max(8, Math.min(size.w, w + seitlich * laengs));
          var halbeAenderung = (e.w - w) / 2;
          e.x = x + halbeAenderung * (seitlich * Math.cos(winkel) - 1);
          e.y = y + halbeAenderung * seitlich * Math.sin(winkel);
        } else if (resize) {
          var angle = e.rotation * Math.PI / 180, along = dx * Math.cos(angle) + dy * Math.sin(angle), across = -dx * Math.sin(angle) + dy * Math.cos(angle);
          if (e.type === 'image' || e.type === 'logo') {
            if (!anAspektFest) {
              e.w = Math.max(8, Math.min(size.w - x, w + along));
              e.h = Math.max(8, Math.min(size.h - y, h + across));
            } else {
              var factor = 1 + (Math.abs(along / w) > Math.abs(across / h) ? along / w : across / h);
              factor = Math.max(8 / w, 8 / h, Math.min(factor, (size.w - x) / w, (size.h - y) / h));
              e.w = w * factor; e.h = h * factor;
            }
          } else { e.w = Math.max(8, Math.min(size.w - x, w + along)); e.h = Math.max(8, Math.min(size.h - y, h + across)); }
        } else if (groupDrag) {
          var delta = surface.constrainedMove(group, dx, dy, size.w, size.h);
          group.forEach(function (item) { item.element.x = item.x + delta.dx; item.element.y = item.y + delta.dy; });
        } else {
          e.x = Math.max(0, Math.min(size.w - e.w, x + dx));
          e.y = Math.max(0, Math.min(size.h - e.h, y + dy));
        }
        if (!groupDrag) constrainElement(e);
        else group.forEach(function (item) {
          var box = $('an-hit-layer').querySelector('[data-select="' + item.element.id + '"]');
          if (box) { box.style.left = item.element.x / size.w * 100 + '%'; box.style.top = item.element.y / size.h * 100 + '%'; }
        });
        var box = $('an-hit-layer').querySelector('[data-select="' + selected + '"]');
        if (box) {
          box.style.left = e.x / size.w * 100 + '%'; box.style.top = e.y / size.h * 100 + '%';
          box.style.width = e.w / size.w * 100 + '%'; box.style.height = e.h / size.h * 100 + '%';
          box.style.transform = 'rotate(' + e.rotation + 'deg)';
        }
        var points = surface.handlePoints(e, size.w, size.h, $('an-hit-layer'));
        var handle = $('an-hit-layer').querySelector('[data-resize]');
        if (handle) {
          handle.style.left = 'clamp(var(--an-handle-edge),' + points.resize.x + '%,calc(100% - var(--an-handle-edge)))';
          handle.style.top = 'clamp(var(--an-handle-edge),' + points.resize.y + '%,calc(100% - var(--an-handle-edge)))';
        }
        var turner = $('an-hit-layer').querySelector('[data-rotate]');
        if (turner) {
          turner.style.left = 'clamp(var(--an-handle-edge),' + points.rotate.x + '%,calc(100% - var(--an-handle-edge)))';
          turner.style.top = 'clamp(var(--an-handle-edge),' + points.rotate.y + '%,calc(100% - var(--an-handle-edge)))';
        }
        var mover = $('an-hit-layer').querySelector('[data-move]');
        if (mover) {
          mover.style.left = 'clamp(var(--an-handle-edge),' + points.move.x + '%,calc(100% - var(--an-handle-edge)))';
          mover.style.top = 'clamp(var(--an-handle-edge),' + points.move.y + '%,calc(100% - var(--an-handle-edge)))';
        }
        if (designTarget === 'sheet') data.layout.mode = 'free'; changed();
      }
      function end(ev) {
        if (ev.pointerId !== event.pointerId) return;
        document.removeEventListener('pointermove', drag); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end);
        if (moved) { renderInspector(); preview().catch(M.error); }
      }
      document.addEventListener('pointermove', drag); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    };
    $('an-stage').onkeydown = function (e) {
      if (outputMode() || objectTransaction) return;
      var key = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (key && selection()) { e.preventDefault(); move(key[0] * (e.shiftKey ? 10 : 1), key[1] * (e.shiftKey ? 10 : 1)); }
    };
  }
  function insertElement(type, imageId) {
    var size = activeSize();
    edit(function () { var w = Math.min(type === 'image' ? 200 : 300, size.w - 24), h = Math.min(type === 'image' ? 220 : 80, size.h - 24);
      var e = M.el(type, Math.round((size.w - w) / 2), Math.round((size.h - h) / 2), w, h,
      { added: true, text: type === 'text' ? 'Dein eigener Text' : '', image_id: imageId || '', fill: type === 'shape' ? '#e5ecd9' : data.layout.text_color, font: data.layout.font, font_size: 28 });
      elements().push(e); selected = e.id;
    }, true); renderInspector();
  }
  window.addEventListener('beforeunload', function (event) { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    if (!cmsAction || !data) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (cmsAction && data) preview().catch(M.error); }, 150);
  });
  var started = false;
  function start() {
    if (started) { if (data) preview().catch(M.error); return; }
    started = true;
    var load = overview;
    if (window.CMSAngebote && !new URLSearchParams(location.search).has('bestand')) {
      cmsHost = window.CMSAngebote.mount(root, {
        preview: cmsPreview,
        legacy: function () { cmsAction = null; dirty = false; root.classList.remove('an-cms-preview', 'an-cms-overview'); overview().catch(M.error); }
      });
      load = cmsHost.start;
    }
    load().catch(function (e) {
      started = false;
      root.innerHTML = header('Angebote') + '<p class="an-status an-error" role="alert">Die Angebotsverwaltung ist gerade nicht verfügbar.</p><button id="an-retry">Erneut versuchen</button>';
      $('an-retry').onclick = start; M.error(e);
    });
  }
  if (root.closest('#panel-angebote')) {
    window.KAngebote = { onShow: start, hasUnsavedChanges: function () { return dirty || !!(cmsHost && cmsHost.hasUnsavedChanges()); } };
    if (root.closest('#panel-angebote').classList.contains('active')) start();
  } else start();
})();
