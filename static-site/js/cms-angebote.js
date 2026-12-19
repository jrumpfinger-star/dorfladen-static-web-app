window.CMSAngebote = (function () {
  'use strict';
  var M = window.AngeboteModel, A = window.AngeboteDataverse;
  function mount(root, options) {
    var list = [], filter = 'this', activeDialog = null, dirty = false, catalogPromise = null;
    async function catalog() {
      if (!catalogPromise) {
        catalogPromise = M.request('/api/preisliste?all=1').then(function (response) {
          if (!response.groups || typeof response.groups !== 'object') throw M.problem('Der Artikelstamm konnte nicht gelesen werden.');
          return Object.values(response.groups).flat().filter(function (item) { return item.bezeichnung; });
        });
        catalogPromise.catch(function () { catalogPromise = null; });
      }
      return catalogPromise;
    }
    function overlaps(data) {
      if (filter === 'all') return true;
      var range = M.weekRange(filter);
      return data.valid_from <= range.to && data.valid_to >= range.from;
    }
    async function overview() {
      root.innerHTML = '<p role="status">Die Angebote werden geladen …</p>';
      try { list = await A.load(); loadedAt = Date.now(); render(); }
      catch (error) {
        root.innerHTML = '<p class="an-status an-error" role="alert">Die Angebote konnten nicht geladen werden.</p><button data-retry>Erneut versuchen</button>';
        root.querySelector('[data-retry]').onclick = overview;
        await M.error(error);
      }
    }
    /* Rückweg aus Vorschau/Bearbeitung: die Liste wird nur neu geladen, wenn sich
       seit dem letzten Laden Daten geändert haben können (Speichern/Löschen oder
       unsauberer Editor-Zustand). Sonst genügt das Neu-Zeichnen aus dem Cache. */
    var loadedAt = 0;
    async function refreshOverview(result) {
      var changed = A.lastWrite > loadedAt || !!(result && result.dirty);
      if (changed || !list.length) { await overview(); return; }
      render();
    }
    function render() {
      root.classList.add('an-cms-overview');
      root.classList.remove('an-filters-open');
      var selected = list.filter(function (action) { return overlaps(action.data); });
      var help = typeof window.cmsSwitchHelpTopic === 'function'
        ? ' <span class="an-overview-help" role="button" tabindex="0" title="Hilfe anzeigen" aria-label="Hilfe anzeigen" data-help-topic="ang-help">?</span>' : '';
      root.innerHTML = '<div class="an-overview-toolbar"><h2>Sonderangebote' + help + '</h2>'
        + '<button type="button" data-filter-toggle aria-expanded="false">Zeitraum: ' + ({ this: 'Diese Woche', next: 'Nächste Woche', all: 'Alle' })[filter] + '</button>'
        + '<div class="an-new-actions"><button class="an-primary" data-create-kind="weekly">+ Sonderaktion</button>'
        + '<button data-create-kind="drinks">+ Getränkeaktion</button></div></div>'
        + '<nav class="an-tabs an-week-filter" aria-label="Aktionszeitraum">'
        + [['this', 'Diese Woche'], ['next', 'Nächste Woche'], ['all', 'Alle']].map(function (entry) {
          return '<button data-week="' + entry[0] + '" aria-pressed="' + (filter === entry[0]) + '">' + entry[1] + '</button>';
        }).join('') + '</nav><div class="an-list an-action-list">'
        + selected.map(function (action) {
          var data = action.data;
          var card = window.CMSAngeboteForm.action({
            aktion_id: action.id, titel: data.title, von: M.date(data.valid_from), bis: M.date(data.valid_to),
            aktionstyp: data.kind === 'drinks' ? 'Getränkeaktion' : 'Sonderaktion',
            items: data.items.map(function (item) { return { produkt: item.name, preis: item.price_cents == null ? null : item.price_cents / 100,
              statt_preis: item.old_price_cents == null ? null : item.old_price_cents / 100 }; })
          }, M.esc, function (value) { return M.money(Math.round(value * 100)) + ' €'; });
          var commands = { editAktion: 'edit', previewAktion: 'previewAction', shareAktion: 'shareAction', waageAktion: 'scaleAction', deleteAktion: 'deleteAction' };
          card.querySelectorAll('[data-action]').forEach(function (element) {
            var command = commands[element.dataset.action];
            if (command) element.dataset[command] = action.id;
            else element.dataset.cmsToggle = '';
            delete element.dataset.action; delete element.dataset.id;
          });
          var duplicate = document.createElement('button'); duplicate.type = 'button';
          duplicate.textContent = 'Duplizieren'; duplicate.dataset.duplicateAction = action.id;
          var buttons = card.querySelector('.cms-akt-btns'), summary = card.querySelector('.cms-ang-summary');
          summary.dataset.cmsToggle = '';
          var state = document.createElement('div'); state.className = 'an-save-state';
          M.savedState(data, false).split(' · ').forEach(function (label, index) {
            var chip = document.createElement('span'); chip.className = 'an-state-chip';
            chip.classList.add(index === 0 ? 'an-state-saved' : label === 'Aktiv' ? 'an-state-active' : label === 'Geplant' ? 'an-state-planned' : 'an-state-expired');
            chip.textContent = label; state.appendChild(chip);
          });
          card.querySelector('.cms-ang-status').appendChild(state);
          var more = document.createElement('details'); more.className = 'an-action-more';
          var moreLabel = document.createElement('summary'); moreLabel.innerHTML = window.CMSAngeboteForm.icon('ellipsis');
          moreLabel.setAttribute('aria-label', 'Weitere Aktionsfunktionen'); moreLabel.title = 'Weitere Aktionsfunktionen';
          var metaAction = document.createElement('button'); metaAction.type = 'button';
          metaAction.textContent = 'Aktionsdaten ändern'; metaAction.dataset.metaAction = action.id;
          var menu = document.createElement('div'); more.append(moreLabel, menu);
          menu.prepend(metaAction, duplicate); buttons.querySelector('.cms-akt-secondary').appendChild(more);
          card.classList.add('an-overview-action');
          return card.outerHTML;
        }).join('') + (selected.length ? '' : '<p>Keine Aktionen in diesem Zeitraum.</p>') + '</div>';
      root.onclick = function (event) {
        var helpLink = event.target.closest('[data-help-topic]');
        if (helpLink) { window.cmsTab('help'); window.cmsSwitchHelpTopic(helpLink.dataset.helpTopic); return; }
        var b = event.target.closest('button');
        var toggle = event.target.closest('[data-cms-toggle]');
        if (!b && toggle) {
          var collapsed = toggle.closest('.cms-card').querySelector('.cms-ang-items').classList.toggle('collapsed');
          toggle.querySelector('.cms-ang-chevron').classList.toggle('collapsed', collapsed);
          toggle.querySelector('.cms-ang-disclosure span:last-child').textContent = collapsed ? 'Artikel und Bilder anzeigen' : 'Artikel und Bilder ausblenden';
          toggle.setAttribute('aria-expanded', String(!collapsed)); return;
        }
        if (!b) return;
        if (b.hasAttribute('data-filter-toggle')) {
          var open = b.getAttribute('aria-expanded') !== 'true';
          b.setAttribute('aria-expanded', String(open)); root.classList.toggle('an-filters-open', open); return;
        }
        if (b.dataset.week) { filter = b.dataset.week; render(); return; }
        if (b.dataset.createKind) { capture(null, b.dataset.createKind).catch(M.error); return; }
        if (b.hasAttribute('data-create')) { choose().catch(M.error); return; }
        var id = b.dataset.edit || b.dataset.previewAction || b.dataset.shareAction || b.dataset.scaleAction || b.dataset.deleteAction || b.dataset.duplicateAction || b.dataset.metaAction;
        var action = list.find(function (item) { return item.id === id; });
        if (!action) return;
        if (b.dataset.duplicateAction) capture(null, action.data.kind, M.duplicateAction(action.data)).catch(M.error);
        else if (b.dataset.metaAction) capture(action, undefined, undefined, true).catch(M.error);
        else if (b.dataset.edit) capture(action).catch(M.error);
        else if (b.dataset.deleteAction) {
          (async function () {
            if (!(await M.dialog('Aktion löschen?', '„' + action.data.title + '“ mit allen Artikeln löschen? Bereits an die Waage gesendete Motive werden hierdurch nicht entfernt.', 'Aktion löschen'))) return;
            b.disabled = true;
            try { await A.remove(action); await overview(); }
            catch (error) {
              if (error.status !== 409) throw error;
              await M.error(error); await overview();
            } finally { b.disabled = false; }
          })().catch(M.error);
        } else options.preview(action, b.dataset.scaleAction ? 'scale' : b.dataset.shareAction ? 'share' : 'preview', refreshOverview);
      };
      root.onkeydown = function (event) {
        if (event.target.matches('[data-cms-toggle],[data-help-topic]') && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault(); event.target.click();
        }
      };
    }
    async function choose() {
      var dlg = document.createElement('dialog'); dlg.className = 'an-dialog';
      dlg.setAttribute('aria-label', 'Aktionsart wählen');
      dlg.innerHTML = '<h2>Neue Aktion erstellen</h2><p>Welche Aktion möchtest du erfassen?</p><div class="an-actions">'
        + '<button data-kind="weekly" class="an-primary">Sonderaktion</button><button data-kind="drinks">Getränkeaktion</button><button data-cancel>Abbrechen</button></div>';
      function close() { dlg.close(); dlg.remove(); }
      dlg.onclick = function (event) {
        var b = event.target.closest('button'); if (!b) return;
        close();
        if (b.dataset.kind) capture(null, b.dataset.kind).catch(M.error);
      };
      dlg.addEventListener('cancel', function (event) { event.preventDefault(); close(); });
      document.body.appendChild(dlg); dlg.showModal();
    }
    async function capture(action, kind, initial, openMeta) {
      var draft = initial || (action ? M.clone(action.data) : M.blank(kind));
      var isNew = !action, drinks = draft.kind === 'drinks', changedRows = false;
      if (action && action.needs_weekly_template) await M.adoptWeekly(draft);
      if (isNew) {
        if (!initial) {
          var standards = null, useDrinks = drinks && A.settings().feature_archive_enabled !== false;
          try { standards = (await M.request('/api/angebote-verwaltung?view=design')).design; }
          catch (error) { if (useDrinks) throw error; console.error('[Angebote] Waagen-Standards nicht geladen', error); }
          var waage = standards ? { large: standards.scale_large, small: standards.scale_small } : null;
          if (useDrinks || waage) draft = M.blank(kind, useDrinks ? standards.drinks : undefined, waage);
          if (drinks && standards && standards.drinks_single)
            M.inheritTargetStyle(draft.layout, 'single', standards.drinks_single);
        }
        var d = new Date(M.today() + 'T12:00:00Z'), day = d.getUTCDay();
        d.setUTCDate(d.getUTCDate() + (day === 0 ? 1 : 8 - day));
        draft.valid_from = d.toISOString().slice(0, 10); d.setUTCDate(d.getUTCDate() + 5);
        draft.valid_to = d.toISOString().slice(0, 10);
        if (!initial) {
          var weekDate = new Date(draft.valid_from + 'T12:00:00Z');
          weekDate.setUTCDate(weekDate.getUTCDate() + 4 - (weekDate.getUTCDay() || 7));
          var weekYear = weekDate.getUTCFullYear(), yearStart = new Date(Date.UTC(weekYear, 0, 1, 12));
          var week = Math.ceil(((weekDate - yearStart) / 86400000 + 1) / 7);
          draft.title = (drinks ? 'Getränkeangebote' : 'Sonderangebote') + ' KW ' + week + '/' + weekYear;
          draft.layout.density = 6;
          if (!drinks) await M.adoptWeekly(draft);
          M.rememberDesign(draft);
        }
      }
      var dlg = document.createElement('dialog'); dlg.className = 'an-dialog an-cms-capture';
      dlg.setAttribute('aria-label', drinks ? 'Getränkeaktion erfassen' : 'Sonderaktion erfassen');
      dlg.innerHTML = '<div class="an-dialog-top"><h2>' + (action ? 'Aktion bearbeiten' : 'Neue Aktion erstellen') + ' · '
        + (drinks ? 'Getränke' : 'Sonderangebote') + '</h2><div class="an-actions"><button class="an-primary" data-save>Speichern</button>'
        + (action ? '<button data-reload>Gespeicherten Stand laden</button>' : '')
        + '<button data-cancel>Abbrechen</button><button data-cancel aria-label="Erfassung schließen">×</button></div></div>'
        + '<div class="an-capture-body"><div class="an-capture-meta">'
        + '<label class="an-field"><span>Titel</span><input data-meta="title" value="' + M.esc(draft.title) + '" maxlength="120"></label>'
        + '<label class="an-field"><span>Gültig von</span><input type="date" data-meta="valid_from" value="' + draft.valid_from + '"></label>'
        + '<label class="an-field"><span>Gültig bis</span><input type="date" data-meta="valid_to" value="' + draft.valid_to + '"></label>'
        + (drinks ? '<label class="an-field an-density-field"><span>Kacheln je Sammelflyer-Seite</span><select data-density><option value="4"'
          + (draft.layout.density === 4 ? ' selected' : '') + '>4 Kacheln (2×2)</option><option value="6"'
          + (draft.layout.density === 6 ? ' selected' : '') + '>6 Kacheln (2×3)</option></select></label>' : '') + '</div>'
        + '<div class="an-overview-toolbar"><strong>Artikel</strong><button data-add>+ Artikel</button></div>'
        + '<div class="an-capture-items"></div><p class="an-muted" data-capture-status role="status">Angebotspreis separat eingeben. Speichern übernimmt die Aktion für den gewählten Gültigkeitszeitraum.</p></div>';
      var host = dlg.querySelector('.an-capture-items'), status = dlg.querySelector('[data-capture-status]');
      var states = new Map(), pending = new Map(), imageTasks = new Set(), imageRequests = new WeakMap();
      var filePreviews = new Map(), workspaceState = null, selectedRow = null;
      var phone = matchMedia('(max-width:599px), (max-width:899px) and (max-height:500px)');
      var top = dlg.querySelector('.an-dialog-top'), footer = document.createElement('footer');
      footer.className = 'an-capture-footer';
      var actions = top.querySelector('.an-actions'), closeButton = actions.querySelector('[aria-label="Erfassung schließen"]');
      top.appendChild(closeButton); footer.appendChild(actions); dlg.appendChild(footer);
      var saveNote = document.createElement('small'); saveNote.className = 'an-capture-save-note';
      saveNote.textContent = 'Änderungen werden erst mit „Speichern“ übernommen.'; footer.prepend(saveNote);
      var titlebar = document.createElement('header'); titlebar.className = 'an-capture-titlebar';
      titlebar.append(top.querySelector('h2'), closeButton); top.before(titlebar);
      titlebar.querySelector('h2').textContent = (drinks ? 'Getränkeaktion' : 'Sonderaktion') + (action ? ' bearbeiten' : ' erstellen');
      var area = document.createElement('select'); area.dataset.captureArea = ''; area.setAttribute('aria-label', 'Aktionsbereich');
      area.innerHTML = '<option value="articles">Artikel / Bilder</option><option value="design">Gestaltung</option><option value="output">Ausgabe</option>';
      top.appendChild(area);
      var areaNav = window.CMSAngeboteForm.areaNavigation(area);
      var availabilityNote = document.createElement('small'); availabilityNote.className = 'an-capture-area-note';
      availabilityNote.id = 'an-capture-area-note'; availabilityNote.textContent = 'Gestaltung und Ausgabe: zuerst die Aktion speichern.';
      top.after(availabilityNote);
      function syncAreaAvailability() {
        var locked = isNew;
        availabilityNote.hidden = !locked;
        areaNav.querySelectorAll('[data-action-area]').forEach(function (button) {
          button.disabled = locked && button.dataset.actionArea !== 'articles';
          button.title = button.disabled ? 'Zuerst die Aktion speichern, um Gestaltung und Ausgabe zu öffnen.' : button.dataset.actionArea === 'articles' ? 'Artikel und Bilder' : button.textContent;
          if (button.disabled) button.setAttribute('aria-describedby', availabilityNote.id);
          else button.removeAttribute('aria-describedby');
        });
        Array.from(area.options).forEach(function (option) {
          option.disabled = locked && option.value !== 'articles';
        });
      }
      syncAreaAvailability();
      if (isNew) status.textContent = 'Gestaltung und Ausgabe werden nach dem ersten erfolgreichen Speichern freigeschaltet.';
      areaNav.classList.add('an-capture-nav');
      areaNav.querySelectorAll('button').forEach(function (button) {
        button.setAttribute('aria-label', button.textContent);
        var value = button.dataset.actionArea, label = value === 'articles' ? 'Artikel' : area.querySelector('[value=' + value + ']').textContent;
        button.title = button.disabled ? 'Zuerst die Aktion speichern, um Gestaltung und Ausgabe zu öffnen.' : value === 'articles' ? 'Artikel und Bilder' : label;
        button.innerHTML = window.CMSAngeboteForm.icon({ articles: 'list', design: 'palette', output: 'printer' }[value])
          + '<span class="an-step-label">' + label + '</span>';
      });
      var metaToggle = document.createElement('button'); metaToggle.type = 'button'; metaToggle.dataset.metaToggle = '';
      metaToggle.innerHTML = window.CMSAngeboteForm.icon('calendar-days'); metaToggle.setAttribute('aria-label', 'Aktionsdaten ein- oder ausblenden');
      metaToggle.title = 'Aktionsdaten'; metaToggle.setAttribute('aria-expanded', String(!!openMeta));
      closeButton.innerHTML = window.CMSAngeboteForm.icon('x'); closeButton.title = 'Zur Angebotsübersicht';
      closeButton.setAttribute('aria-label', 'Zur Angebotsübersicht');
      var headerTools = document.createElement('div'); headerTools.className = 'an-capture-header-tools';
      headerTools.append(metaToggle, closeButton); titlebar.appendChild(headerTools);
      var mobileList = document.createElement('div'); mobileList.className = 'an-capture-mobile-list';
      host.before(mobileList);
      var metaBar = document.createElement('div'); metaBar.className = 'an-meta-bar';
      metaBar.innerHTML = '<div class="an-meta-text"><strong data-meta-bar-title></strong><small data-meta-bar-period></small></div>'
        + '<button type="button" data-meta-bar-edit aria-expanded="false">✎ <span>Aktionsdaten ändern</span></button>';
      dlg.querySelector('.an-capture-meta').before(metaBar);
      metaBar.querySelector('button').onclick = function () { metaToggle.click(); };
      var stepper = document.createElement('div'); stepper.className = 'an-capture-stepper';
      stepper.innerHTML = '<button type="button" data-capture-back aria-label="Zur Artikelliste">← Liste</button><span data-capture-count></span>'
        + '<button type="button" data-capture-prev aria-label="Vorheriger Artikel">←</button><button type="button" data-capture-next aria-label="Nächster Artikel">→</button>';
      host.before(stepper);
      var more = document.createElement('details'); more.className = 'an-capture-more';
      more.open = !phone.matches;
      more.innerHTML = '<summary>Weitere Aktionen</summary><div></div>';
      Array.from(actions.children).filter(function (button) { return !button.hasAttribute('data-save') && !button.hasAttribute('data-cancel'); }).forEach(function (button) { more.lastElementChild.appendChild(button); });
      actions.prepend(more);
      actions.appendChild(actions.querySelector('[data-save]'));
      var layerAnchors = new Map();
      var pointerLayer = null;
      function clearLayerPointer() { pointerLayer = null; }
      function releaseLayerPointer() {
        var layer = pointerLayer; pointerLayer = null;
        if (layer && layer.classList.contains('open') && (!document.activeElement || document.activeElement === document.body)) {
          var anchor = layerAnchors.get(layer); if (anchor) anchor.focus({ preventScroll: true });
        }
      }
      var sequence = 0, dragRow = null, pasteRow = null, saving = false, resetApproved = false;
      dlg.classList.toggle('an-capture-drinks', drinks);
      function hideLayer(layer) {
        layer.classList.remove('open');
        layerAnchors.delete(layer);
        if (layer.matches(':popover-open')) layer.hidePopover();
      }
      function positionLayer(layer, anchor) {
        var r = anchor.getBoundingClientRect(), body = dlg.querySelector('.an-capture-body').getBoundingClientRect();
        if (r.bottom <= body.top || r.top >= body.bottom || !anchor.isConnected) { hideLayer(layer); return; }
        var gap = 6, margin = 12, below = Math.max(0, innerHeight - r.bottom - margin - gap);
        var above = Math.max(0, r.top - margin - gap), desired = layer.classList.contains('cms-art-dd') ? 280 : 400;
        var up = below < desired && above > below, available = up ? above : below;
        layer.style.width = Math.min(innerWidth - 2 * margin, Math.max(r.width, 320)) + 'px';
        layer.style.maxHeight = Math.min(desired, available) + 'px';
        var height = layer.getBoundingClientRect().height, width = layer.getBoundingClientRect().width;
        layer.style.left = Math.max(margin, Math.min(r.left, innerWidth - width - margin)) + 'px';
        layer.style.top = (up ? r.top - height - gap : r.bottom + gap) + 'px';
      }
      function showLayer(layer, anchor) {
        layer.classList.add('open');
        layerAnchors.set(layer, anchor);
        if (!layer.matches(':popover-open')) layer.showPopover();
        positionLayer(layer, anchor);
      }
      function updateLayers() { layerAnchors.forEach(function (anchor, layer) { positionLayer(layer, anchor); }); }
      function dismissArtLayer(event) {
        layerAnchors.forEach(function (anchor, layer) {
          if (!layer.classList.contains('cms-art-dd') || layer.contains(event.target)) return;
          var rect = layer.getBoundingClientRect(), style = getComputedStyle(layer);
          var border = parseFloat(style.borderRightWidth) || 0;
          var gutter = layer.offsetWidth - layer.clientWidth;
          var onScrollbar = gutter > 0 && event.clientX >= rect.right - border - gutter
            && event.clientX <= rect.right - border && event.clientY >= rect.top
            && event.clientY <= rect.bottom;
          if (onScrollbar) pointerLayer = layer;
          else hideLayer(layer);
        });
      }
      function prepareLayer(layer) {
        layer.setAttribute('popover', layer.classList.contains('cms-art-dd') ? 'manual' : 'auto');
        layer.addEventListener('pointerdown', function () { pointerLayer = layer; });
        layer.addEventListener('toggle', function (event) {
          if (event.newState === 'closed') {
            layer.classList.remove('open'); layerAnchors.delete(layer);
          }
        });
      }
      function imagePresence(row, present) {
        row.querySelector('.an-image-trigger').classList.toggle('an-has-image', present);
        row.querySelector('.cms-bild-clear').style.display = present ? '' : 'none';
      }
      function invalidateImage(row) {
        var token = (imageRequests.get(row) || 0) + 1; imageRequests.set(row, token); return token;
      }
      function input(row, field) { return row.querySelector('[data-f="' + field + '"]'); }
      function renumber() {
        Array.from(host.children).forEach(function (row, index) {
          row.querySelector('.cms-ang-row-num').textContent = index + 1;
          row.querySelector('[data-row-title]').textContent = input(row, 'produkt').value.trim() || 'Artikel ' + (index + 1);
          row.querySelector('[data-row-up]').disabled = index === 0;
          row.querySelector('[data-row-down]').disabled = index === host.children.length - 1;
        });
        renderMobile();
      }
      function mark(event) {
        if (event && event.target === area) return;
        dirty = true; status.textContent = isNew
          ? 'Ungespeicherte Änderungen · Speichern schaltet Gestaltung und Ausgabe frei.'
          : 'Ungespeicherte Änderungen · Speichern steuert die Sichtbarkeit im Gültigkeitszeitraum.';
        renderMobile();
      }
      function renderMobile() {
        var rows = Array.from(host.children), narrow = phone.matches;
        if (selectedRow && !rows.includes(selectedRow)) selectedRow = null;
        if (dlg.classList.contains('an-capture-phone') !== narrow) more.open = !narrow;
        dlg.classList.toggle('an-capture-phone', narrow);
        dlg.classList.toggle('an-capture-detail', narrow && !!selectedRow);
        dlg.classList.toggle('an-meta-open', metaToggle.getAttribute('aria-expanded') === 'true');
        var metaTitle = dlg.querySelector('[data-meta="title"]').value.trim(), metaFrom = dlg.querySelector('[data-meta="valid_from"]').value, metaTo = dlg.querySelector('[data-meta="valid_to"]').value;
        metaBar.querySelector('[data-meta-bar-title]').textContent = metaTitle || 'Ohne Titel';
        metaBar.querySelector('[data-meta-bar-period]').textContent = metaFrom && metaTo ? M.date(metaFrom) + ' – ' + M.date(metaTo) : 'Zeitraum wählen';
        metaBar.querySelector('button').setAttribute('aria-expanded', metaToggle.getAttribute('aria-expanded'));
        mobileList.hidden = !narrow || !!selectedRow; stepper.hidden = !narrow || !selectedRow;
        rows.forEach(function (row, index) {
          row.hidden = narrow && row !== selectedRow;
          row.querySelector('[data-row-title]').textContent = input(row, 'produkt').value.trim() || 'Artikel ' + (index + 1);
        });
        if (selectedRow) {
          var index = rows.indexOf(selectedRow);
          stepper.querySelector('[data-capture-count]').textContent = (index + 1) + ' / ' + rows.length;
          stepper.querySelector('[data-capture-prev]').disabled = index === 0;
          stepper.querySelector('[data-capture-next]').disabled = index === rows.length - 1;
        }
        mobileList.replaceChildren();
        rows.forEach(function (row, index) {
          var button = document.createElement('button'); button.type = 'button'; button.dataset.captureItem = row.id;
          var image = row.querySelector('.cms-bild-preview'), copy = document.createElement('span');
          if (image && image.style.display !== 'none' && image.src) { var thumb = document.createElement('img'); thumb.src = image.src; thumb.alt = ''; button.appendChild(thumb); }
          var name = document.createElement('strong'); name.textContent = (index + 1) + ' · ' + (input(row, 'produkt').value || 'Neuer Artikel');
          var detail = document.createElement('small'); detail.textContent = [input(row, 'preis').value ? input(row, 'preis').value + ' €' : 'Preis fehlt', input(row, 'details').value].filter(Boolean).join(' · ');
          copy.append(name, detail); button.appendChild(copy);
          button.onclick = function () { selectRow(row); }; mobileList.appendChild(button);
        });
      }
      function setRowOpen(row, open) {
        if (!open) row.querySelectorAll('[popover]').forEach(hideLayer);
        row.querySelector('.an-capture-row-body').hidden = !open;
        row.querySelector('[data-row-toggle]').setAttribute('aria-expanded', String(open));
      }
      function selectRow(row) {
        layerAnchors.forEach(function (anchor, layer) { hideLayer(layer); });
        if (selectedRow && selectedRow !== row) setRowOpen(selectedRow, false);
        if (row) setRowOpen(row, true);
        selectedRow = row; metaToggle.setAttribute('aria-expanded', 'false'); renderMobile();
        dlg.querySelector('.an-capture-body').scrollTop = 0;
        if (row) input(row, 'produkt').focus({ preventScroll: true });
        else mobileList.querySelector('button')?.focus({ preventScroll: true });
      }
      metaToggle.onclick = function () { metaToggle.setAttribute('aria-expanded', String(metaToggle.getAttribute('aria-expanded') !== 'true')); renderMobile(); };
      stepper.querySelector('[data-capture-back]').onclick = function () { selectRow(null); };
      stepper.querySelector('[data-capture-prev]').onclick = function () { selectRow(selectedRow.previousElementSibling); };
      stepper.querySelector('[data-capture-next]').onclick = function () { selectRow(selectedRow.nextElementSibling); };
      function resizeCapture() {
        var focused = document.activeElement && document.activeElement.closest('.cms-ang-row');
        if (phone.matches && focused && host.contains(focused)) {
          selectedRow = focused; metaToggle.setAttribute('aria-expanded', 'false');
        }
        renderMobile();
      }
      phone.addEventListener('change', resizeCapture);
      function imageStatus(row, text, failed) {
        var note = row.querySelector('[data-image-status]');
        note.textContent = text; note.classList.toggle('an-image-error', !!failed);
      }
      async function imagePreview(row, item, token) {
        if (!item.image_id) return;
        var img = await M.image(item.image_id);
        if (!row.isConnected || imageRequests.get(row) !== token) return;
        var canvas = document.createElement('canvas'), factor = Math.min(1, 150 / Math.max(img.width, img.height));
        canvas.width = Math.max(1, img.width * factor); canvas.height = Math.max(1, img.height * factor);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        var preview = row.querySelector('.cms-bild-preview'); preview.src = canvas.toDataURL(); preview.style.display = '';
        imagePresence(row, true);
        imageStatus(row, '', false);
        renderMobile();
      }
      function rowItem(row) {
        var it = states.get(row);
        it.name = input(row, 'produkt').value.trim(); it.description = input(row, 'details').value.trim();
        it.price_cents = M.cents(input(row, 'preis').value);
        it.old_price_cents = M.cents(input(row, 'statt_preis').value);
        it.barcode = input(row, 'artikelnummer').value.trim();
        if (drinks) {
          it.units = input(row, 'units').value === '' ? null : Number(input(row, 'units').value);
          it.volume_ml = M.millilitres(input(row, 'volume_ml').value);
          it.packaging = input(row, 'packaging').value;
          it.deposit_free = input(row, 'deposit_mode').value === 'no';
          it.deposit_cents = it.deposit_free ? 0 : M.cents(input(row, 'deposit_cents').value);
        }
        return it;
      }
      function add(item) {
        item = item || Object.assign(M.item(), { id: crypto.randomUUID() });
        item.layout_key = item.id;
        if (!Object.prototype.hasOwnProperty.call(item, 'werbebild_id')) item.werbebild_id = '';
        var row = window.CMSAngeboteForm.row({ id: item.id, produkt: item.name, details: item.description,
          preis: item.price_cents == null ? null : item.price_cents / 100,
          statt_preis: item.old_price_cents == null ? null : item.old_price_cents / 100, artikelnummer: item.barcode }, ++sequence);
        row.id = 'cms-offer-row-' + sequence;
        row.querySelectorAll('[data-action]').forEach(function (el) { el.dataset.offerAction = el.dataset.action; delete el.dataset.action; });
        var imageBox = row.querySelector('.cms-ang-row-img'), preview = imageBox.querySelector('img');
        var imageMenu = document.createElement('div'); imageMenu.className = 'an-capture-image-menu';
        imageMenu.id = row.id + '-images'; imageMenu.setAttribute('role', 'group'); imageMenu.setAttribute('aria-label', 'Produktbild bearbeiten');
        imageMenu.innerHTML = '<div class="an-image-menu-head"><strong>Produktbild bearbeiten</strong><button type="button" data-image-close aria-label="Bildmenü schließen">×</button></div>';
        var labels = {
          loadBildSharePoint: ['Bild im Bestand suchen', 'Zum Strichcode oder zur Artikelnummer'],
          uploadBildSP: ['Bilddatei auswählen', 'PNG, JPEG oder WebP · Upload beim Speichern'],
          pasteBildSP: ['Aus Zwischenablage einfügen', 'Bild mit Strg+V / Cmd+V einfügen'],
          clearBild: ['Bildzuordnung entfernen', 'Artikel und Stammbild bleiben erhalten']
        };
        ['loadBildSharePoint', 'uploadBildSP', 'pasteBildSP', 'clearBild'].forEach(function (cmd) {
          var button = imageBox.querySelector('[data-offer-action="' + cmd + '"]');
          button.innerHTML = '<strong>' + labels[cmd][0] + '</strong><small>' + labels[cmd][1] + '</small>';
          imageMenu.appendChild(button);
        });
        var trigger = document.createElement('button'); trigger.type = 'button'; trigger.className = 'an-image-trigger';
        trigger.setAttribute('aria-label', 'Produktbild bearbeiten'); trigger.setAttribute('aria-expanded', 'false');
        trigger.setAttribute('aria-controls', imageMenu.id);
        trigger.appendChild(preview);
        var placeholder = document.createElement('span'); placeholder.className = 'an-image-placeholder'; placeholder.textContent = '+ Bild';
        trigger.appendChild(placeholder);
        imageBox.appendChild(trigger); row.appendChild(imageMenu);
        prepareLayer(imageMenu);
        imageMenu.addEventListener('toggle', function (event) { trigger.setAttribute('aria-expanded', String(event.newState === 'open')); });
        trigger.onclick = function () {
          if (imageMenu.matches(':popover-open')) hideLayer(imageMenu);
          else {
            showLayer(imageMenu, trigger);
            imageMenu.querySelector('[data-offer-action]:not([disabled])').focus({ preventScroll: true });
          }
        };
        var imageLabel = document.createElement('span'); imageLabel.className = 'an-image-edit-label';
        imageLabel.textContent = 'Bild ändern'; trigger.appendChild(imageLabel);
        row.querySelector('[data-image-close]').onclick = function () { hideLayer(imageMenu); trigger.focus(); };
        imageMenu.addEventListener('keydown', function (event) {
          if (event.key === 'Escape') {
            event.preventDefault(); event.stopPropagation(); hideLayer(imageMenu); trigger.focus();
          }
        });
        var dd = row.querySelector('.cms-art-dd'); prepareLayer(dd);
        function labelField(node, text, className) {
          var label = document.createElement('label'); label.className = 'an-field ' + (className || '');
          var caption = document.createElement('span'); caption.textContent = text; label.appendChild(caption);
          node.parentNode.insertBefore(label, node); label.appendChild(node); return label;
        }
        labelField(row.querySelector('.cms-art-wrap'), 'Produkt', 'an-capture-product');
        labelField(input(row, 'preis'), 'Angebotspreis €', 'an-capture-price');
        labelField(input(row, 'statt_preis'), 'Stattpreis €', 'an-capture-old');
        var barcode = labelField(input(row, 'artikelnummer'), 'Strichcode', 'an-capture-barcode');
        var details = labelField(input(row, 'details'), 'Details / Beschreibung', 'an-capture-description');
        var extra = document.createElement('div'); extra.className = 'an-capture-extra';
        extra.appendChild(details); row.appendChild(extra);
        var note = document.createElement('span'); note.dataset.imageStatus = ''; note.className = 'an-image-status';
        note.setAttribute('role', 'status'); row.appendChild(note);
        states.set(row, item);
        if (drinks) {
          extra.classList.add('an-drinks-fields');
          function field(name, label, value, attrs) {
            return '<label class="an-field"><span>' + label + '</span><input data-f="' + name + '" value="' + M.esc(value == null ? '' : value) + '" ' + (attrs || '') + '></label>';
          }
          extra.insertAdjacentHTML('beforeend', field('units', 'Anzahl', item.units, 'type="number" min="1" step="1"')
            + field('volume_ml', 'Liter je Einheit', M.litres(item.volume_ml), 'inputmode="decimal"')
            + '<label class="an-field"><span>Gebinde</span><select data-f="packaging"><option value="">Bitte wählen</option>'
            + ['Mehrweg', 'Einweg', 'Dose', 'Flasche', 'Kiste', 'Karton', 'Fass'].map(function (value) { return '<option' + (item.packaging === value ? ' selected' : '') + '>' + value + '</option>'; }).join('')
            + '</select></label><label class="an-field"><span>Pfand</span><select data-f="deposit_mode"><option value="">Bitte wählen</option>'
            + '<option value="yes"' + (!item.deposit_free && item.deposit_cents > 0 ? ' selected' : '') + '>Mit Pfand</option>'
            + '<option value="no"' + (item.deposit_free ? ' selected' : '') + '>Pfandfrei</option></select></label>'
            + field('deposit_cents', 'Gesamtpfand €', item.deposit_cents == null ? '' : M.money(item.deposit_cents), 'inputmode="decimal"' + (item.deposit_free ? ' disabled' : ''))
            + '<output class="an-muted" data-base-price></output>');
        }
        var head = document.createElement('header'); head.className = 'an-capture-row-head';
        var heading = document.createElement('button'); heading.type = 'button'; heading.className = 'an-capture-row-heading';
        heading.dataset.rowToggle = ''; heading.setAttribute('aria-expanded', 'false');
        heading.setAttribute('aria-controls', row.id + '-body');
        var rowTitle = document.createElement('strong'); rowTitle.dataset.rowTitle = '';
        heading.innerHTML = window.CMSAngeboteForm.icon('chevron-down');
        heading.append(row.querySelector('.cms-ang-row-num'), rowTitle);
        heading.onclick = function () {
          var open = heading.getAttribute('aria-expanded') !== 'true';
          if (phone.matches && !open) selectRow(null);
          else setRowOpen(row, open);
        };
        var order = document.createElement('div'); order.className = 'an-capture-row-order';
        var orderLabel = document.createElement('span'); orderLabel.textContent = 'Reihenfolge';
        var handle = document.createElement('button'); handle.type = 'button'; handle.className = 'cms-ang-drag';
        handle.dataset.rowUp = ''; handle.textContent = '↑'; handle.title = 'Nach oben'; handle.setAttribute('aria-label', 'Artikel nach oben verschieben');
        row.querySelector('.cms-ang-drag').replaceWith(handle);
        var down = document.createElement('button'); down.type = 'button'; down.dataset.rowDown = ''; down.textContent = '↓';
        down.title = 'Nach unten'; down.setAttribute('aria-label', 'Artikel nach unten verschieben');
        order.append(orderLabel, handle, down); head.append(heading, order); row.prepend(head);
        handle.onpointerdown = function () { row.draggable = true; };
        handle.onclick = function () {
          if (row.previousElementSibling) { host.insertBefore(row, row.previousElementSibling); changedRows = true; mark(); renumber(); }
        };
        down.onclick = function () {
          if (row.nextElementSibling) { host.insertBefore(row.nextElementSibling, row); changedRows = true; mark(); renumber(); }
        };
        var body = document.createElement('div'); body.className = 'an-capture-row-body';
        body.id = row.id + '-body'; body.hidden = true;
        body.addEventListener('invalid', function (event) {
          setRowOpen(row, true);
          if (optional.contains(event.target)) { optional.hidden = false; detailsToggle.setAttribute('aria-expanded', 'true'); }
        }, true);
        var content = document.createElement('div'); content.className = 'an-capture-row-content';
        var optional = document.createElement('div'); optional.className = 'an-capture-row-details'; optional.hidden = true;
        optional.id = row.id + '-details'; optional.append(details, barcode);
        var detailsToggle = document.createElement('button'); detailsToggle.type = 'button'; detailsToggle.dataset.rowDetailsToggle = '';
        detailsToggle.textContent = 'Details'; detailsToggle.setAttribute('aria-expanded', 'false');
        detailsToggle.setAttribute('aria-controls', optional.id);
        detailsToggle.onclick = function () {
          optional.hidden = !optional.hidden; detailsToggle.setAttribute('aria-expanded', String(!optional.hidden));
        };
        var remove = row.querySelector('.cms-ang-row-close'); remove.innerHTML = window.CMSAngeboteForm.icon('trash-2');
        remove.title = 'Artikel entfernen';
        order.insertBefore(detailsToggle, handle); order.appendChild(remove);
        content.append(row.querySelector('.cms-ang-fields'), extra, optional);
        body.append(imageBox, content); head.after(body);
        host.appendChild(row); renumber();
        if (item.image_id) {
          var token = invalidateImage(row);
          imageStatus(row, 'Bild wird geladen …', false);
          track(imagePreview(row, item, token)).catch(function (error) {
            console.error('[Angebote] Artikelbild', error);
            if (row.isConnected && imageRequests.get(row) === token) imageStatus(row, error.userMessage || 'Artikelbild konnte nicht geladen werden. Bitte erneut suchen.', true);
          });
        } else if (action && action.restore_images && item.name) find(row, true).catch(function (error) {
          console.error('[Angebote] Artikelbild', error);
          if (row.isConnected) imageStatus(row, error.userMessage || 'Artikelbild konnte nicht geladen werden. Bitte erneut suchen.', true);
        });
        return row;
      }
      function track(task) {
        imageTasks.add(task);
        function done() { imageTasks.delete(task); }
        task.then(done, done);
        return task;
      }
      async function find(row, automatic) {
        var token = invalidateImage(row);
        imageStatus(row, 'Bild wird geladen …', false);
        var task = (async function () {
          var it = rowItem(row), button = row.querySelector('[data-offer-action="loadBildSharePoint"]'); button.disabled = true;
          try {
            var result = await A.findImage(it);
            if (!row.isConnected || imageRequests.get(row) !== token) return;
            if (!result) { imageStatus(row, 'Kein Bild gefunden. Bildsuche oder eigene Datei verwenden.', false); return; }
            Object.assign(it, result); pending.delete(row); if (!automatic) mark(); await imagePreview(row, it, token);
            status.textContent = 'Artikelbild gefunden.';
          } finally { button.disabled = false; }
        })();
        return track(task);
      }
      function setFile(row, file) {
        if (!file || !/^image\/(?:png|jpeg|webp)$/.test(file.type)) throw M.problem('Bitte ein PNG-, JPEG- oder WebP-Bild auswählen.');
        var token = invalidateImage(row);
        imageStatus(row, '', false);
        pending.set(row, file); filePreviews.delete(row); mark();
        var reader = new FileReader();
        track(new Promise(function (resolve, reject) {
          reader.onload = function () {
            if (row.isConnected && imageRequests.get(row) === token) {
              filePreviews.set(row, reader.result);
              var preview = row.querySelector('.cms-bild-preview'); preview.src = reader.result; preview.style.display = '';
              imagePresence(row, true); renderMobile();
            }
            resolve();
          };
          reader.onerror = function () { reject(M.problem('Das Bild konnte nicht gelesen werden.')); };
          reader.readAsDataURL(file);
        })).catch(function (error) { imageStatus(row, error.userMessage, true); M.error(error); });
      }
      function onPaste(event) {
        if (!pasteRow || saving) return;
        var files = event.clipboardData && Array.from(event.clipboardData.items || []);
        var found = files && files.find(function (entry) { return entry.type.startsWith('image/'); });
        if (found) { event.preventDefault(); try { setFile(pasteRow, found.getAsFile()); } catch (error) { M.error(error); } }
      }
      var initialItems = draft.items.slice();
      var arrangedItems = initialItems.map(function (item) { return item.id; }).join();
      initialItems.forEach(add);
      if (isNew) while (host.children.length < draft.layout.density) add();
      async function prepareDraft() {
        await Promise.all(Array.from(imageTasks));
        draft.title = dlg.querySelector('[data-meta="title"]').value.trim();
        draft.valid_from = dlg.querySelector('[data-meta="valid_from"]').value;
        draft.valid_to = dlg.querySelector('[data-meta="valid_to"]').value;
        draft.items = Array.from(host.children).filter(function (row) {
          var it = rowItem(row);
          if (it.name) return true;
          var hasValue = Array.from(row.querySelectorAll('input:not([type=hidden]),select')).some(function (field) { return field.value.trim() !== ''; });
          if (hasValue || pending.has(row) || it.image_id || it.article_number) {
            if (phone.matches) selectRow(row); else setRowOpen(row, true);
            throw M.problem('Bitte für jede ausgefüllte Zeile einen Produktnamen eingeben oder die Zeile entfernen.');
          }
          return false;
        }).map(rowItem);
        var layoutChanged = changedRows || draft.items.map(function (it) { return it.id; }).join() !== arrangedItems;
        if (layoutChanged && !resetApproved && draft.layout.mode === 'free') {
          if (!(await M.dialog('Sammelflyer neu anordnen?', 'Alle Artikel und Einzelflyer bleiben erhalten. Die geänderte Artikelanzahl oder Reihenfolge erfordert eine neue Anordnung des Sammelflyers.', 'Neu anordnen'))) return false;
          resetApproved = true;
        }
        for (var row of host.children) {
          var oldPrice = input(row, 'statt_preis');
          if (oldPrice.value.trim() && M.cents(oldPrice.value) == null) {
            if (phone.matches) selectRow(row); else setRowOpen(row, true);
            throw M.problem('Bitte einen gültigen Stattpreis eingeben oder das Feld leer lassen.');
          }
        }
        if (layoutChanged || draft.layout.mode === 'template') M.applyTemplate(draft);
        M.ensureTargets(draft);
        arrangedItems = draft.items.map(function (item) { return item.id; }).join(); changedRows = false;
        return true;
      }
      function acceptPreview(value, temporaryImages) {
        draft = M.clone(value);
        Array.from(host.children).forEach(function (row) {
          var previous = states.get(row), item = draft.items.find(function (entry) { return entry.id === previous.id; });
          if (!item) return;
          var temporary = temporaryImages.get(item.id);
          if (temporary && item.image_id === temporary.id) {
            item.image_id = pending.has(row) ? temporary.original : previous.image_id;
            if (!pending.has(row)) item.werbebild_id = previous.werbebild_id;
          }
          else if (temporary) { pending.delete(row); filePreviews.delete(row); }
          states.set(row, item);
          var fields = { produkt: item.name, details: item.description, preis: item.price_cents == null ? '' : M.money(item.price_cents),
            statt_preis: item.old_price_cents == null ? '' : M.money(item.old_price_cents), artikelnummer: item.barcode };
          if (drinks) Object.assign(fields, { units: item.units == null ? '' : item.units, volume_ml: M.litres(item.volume_ml),
            packaging: item.packaging, deposit_mode: item.deposit_free ? 'no' : item.deposit_cents > 0 ? 'yes' : '',
            deposit_cents: item.deposit_cents == null ? '' : M.money(item.deposit_cents) });
          Object.keys(fields).forEach(function (key) { input(row, key).value = fields[key] == null ? '' : fields[key]; });
          if (drinks) input(row, 'deposit_cents').disabled = !!item.deposit_free;
          if (!pending.has(row) && item.image_id !== previous.image_id) {
            if (item.image_id) track(imagePreview(row, item, invalidateImage(row))).catch(function (error) { imageStatus(row, error.userMessage || 'Artikelbild konnte nicht geladen werden.', true); });
            else { row.querySelector('.cms-bild-preview').style.display = 'none'; imagePresence(row, false); }
          }
        });
        ['title', 'valid_from', 'valid_to'].forEach(function (key) { dlg.querySelector('[data-meta="' + key + '"]').value = draft[key]; });
        renderMobile();
      }
      async function persist() {
        if (!(await prepareDraft())) return null;
        var issue = M.dataIssues(draft)[0];
        if (issue && issue.item_id) {
          var invalidRow = Array.from(host.children).find(function (row) { return states.get(row).id === issue.item_id; });
          if (invalidRow) { if (phone.matches) selectRow(invalidRow); else setRowOpen(invalidRow, true); }
        }
        M.validate(draft);
        for (var entry of pending) {
          var it = states.get(entry[0]); if (!draft.items.includes(it)) continue;
          Object.assign(it, await A.productImage(entry[1], it.barcode || 'ANG-' + it.id));
          pending.delete(entry[0]); filePreviews.delete(entry[0]);
        }
        var saved = await A.save(action, draft);
        action = saved; isNew = false; changedRows = false; resetApproved = false; dirty = false;
        syncAreaAvailability();
        initialItems = M.clone(saved.data.items);
        return saved;
      }
      area.onchange = function () {
        if (isNew && area.value !== 'articles') {
          area.value = 'articles'; window.CMSAngeboteForm.syncAreaNavigation(area);
          status.textContent = 'Gestaltung und Ausgabe werden nach dem ersten erfolgreichen Speichern freigeschaltet.';
          return;
        }
        if (area.value === 'articles' || saving) return;
        var mode = area.value; area.value = 'articles';
        window.CMSAngeboteForm.syncAreaNavigation(area);
        (async function () {
          if (!(await prepareDraft())) return;
          if (!draft.items.length) throw M.problem('Bitte zuerst mindestens einen Artikel eingeben.');
          var previewDraft = M.clone(draft), temporaryImages = new Map();
          for (var row of host.children) {
            var item = previewDraft.items.find(function (entry) { return entry.id === states.get(row).id; });
            if (!item || !pending.has(row)) continue;
            if (!filePreviews.has(row)) throw M.problem('Das ausgewählte Bild konnte nicht gelesen werden. Bitte erneut auswählen.');
            var id = 'cms:pending-' + item.id;
            temporaryImages.set(item.id, { id: id, original: item.image_id });
            M.registerImage(id, filePreviews.get(row)); item.image_id = id;
          }
          if (workspaceState) {
            ['undo', 'redo'].forEach(function (key) {
              workspaceState[key].forEach(function (snapshot) {
                var idsChanged = snapshot.items.map(function (item) { return item.id; }).join() !== previewDraft.items.map(function (item) { return item.id; }).join();
                snapshot.items = M.clone(previewDraft.items);
                snapshot.title = previewDraft.title; snapshot.valid_from = previewDraft.valid_from; snapshot.valid_to = previewDraft.valid_to;
                if (idsChanged) M.applyTemplate(snapshot);
              });
            });
          }
          layerAnchors.forEach(function (anchor, layer) { hideLayer(layer); });
          var captureDirty = dirty;
          dlg.classList.add('an-capture-suspended');
          await options.preview(Object.assign({}, action || {}, { data: previewDraft }), mode, async function (result) {
            if (result) {
              workspaceState = result; acceptPreview(result.data, temporaryImages);
              dirty = captureDirty || result.dirty;
            }
            dlg.classList.remove('an-capture-suspended');
            if (result && result.returnToOverview) {
              await cancel();
              if (!dlg.isConnected) await refreshOverview(result);
              else top.querySelector('[data-action-area=articles]').focus();
              return;
            }
            // Der Editor hat die Übersicht im Hintergrund ersetzt; sie muss für den Rückweg wieder stehen.
            await refreshOverview(result || {});
            // Im eingebetteten CMS kann das Schließen des Editors den Capture-Dialog mit schließen.
            if (dlg.isConnected && !dlg.open) dlg.showModal();
            (area.checkVisibility() ? area : top.querySelector('[data-action-area=articles]')).focus();
          }, {
            state: workspaceState, dirty: dirty,
            save: async function (value) {
              acceptPreview(value, temporaryImages);
              var saved = await persist();
              if (!saved) {
                throw M.problem('Speichern abgebrochen · alle Eingaben bleiben erhalten.');
              }
              captureDirty = false; temporaryImages.clear();
              return saved;
            }
          });
        })().catch(async function (error) {
          dlg.classList.remove('an-capture-suspended'); metaToggle.setAttribute('aria-expanded', 'true'); renderMobile();
          status.textContent = 'Bereichswechsel nicht abgeschlossen · Eingaben bleiben erhalten.'; await M.error(error);
        });
      };
      function close() {
        phone.removeEventListener('change', resizeCapture);
        document.removeEventListener('paste', onPaste);
        document.removeEventListener('pointerup', releaseLayerPointer);
        document.removeEventListener('pointercancel', releaseLayerPointer);
        document.removeEventListener('pointerdown', dismissArtLayer);
        window.removeEventListener('blur', clearLayerPointer);
        window.removeEventListener('resize', updateLayers);
        layerAnchors.forEach(function (anchor, layer) { hideLayer(layer); });
        dlg.close(); dlg.remove(); activeDialog = null; dirty = false;
      }
      async function cancel() {
        if (saving) return;
        if (dirty && !(await M.dialog('Änderungen verwerfen?', 'Nicht gespeicherte Eingaben gehen verloren.', 'Änderungen verwerfen'))) return;
        close();
      }
      var pickerOpened = 0;
      dlg.addEventListener('cancel', function (event) {
        event.preventDefault();
        /* Cancel-Events kurz nach dem Öffnen des Datei-Dialogs stammen vom
           abgebrochenen Datei-Picker, nicht vom Schließenwunsch des Nutzers. */
        if (Date.now() - pickerOpened < 2000) return;
        cancel().catch(M.error);
      });
      dlg.addEventListener('input', mark);
      dlg.addEventListener('change', function (event) {
        var row = event.target.closest('.cms-ang-row');
        if (row) {
          if (event.target.dataset.f === 'volume_ml') {
            var ml = M.millilitres(event.target.value);
            event.target.setCustomValidity(event.target.value.trim() && ml == null ? 'Bitte einen gültigen Literinhalt eingeben, zum Beispiel 0,5.' : '');
            if (ml != null) event.target.value = M.litres(ml);
            else if (event.target.value.trim()) event.target.reportValidity();
          }
          if (event.target.dataset.f === 'deposit_mode') {
            var pfand = input(row, 'deposit_cents'); pfand.disabled = event.target.value === 'no';
            pfand.value = pfand.disabled ? '0,00' : '';
          }
          var it = rowItem(row), output = row.querySelector('[data-base-price]');
          if (output) output.textContent = M.base(it) == null ? '' : M.money(M.base(it)) + ' €/l · ohne Pfand';
          if (event.target.dataset.f === 'artikelnummer' && !it.image_id && it.barcode) find(row).catch(M.error);
        }
      });
      dlg.querySelector('[data-density]')?.addEventListener('change', async function (event) {
        var value = Number(event.target.value);
        if (draft.layout.mode === 'free' && !(await M.dialog('Sammelraster ändern?', 'Alle Artikel und Einzelflyer bleiben erhalten. Freie Positionen des Sammelflyers werden für das neue Raster neu angeordnet.', 'Raster ändern'))) {
          event.target.value = draft.layout.density; return;
        }
        draft.layout.density = value; changedRows = true; mark();
        resetApproved = true;
        Array.from(host.children).slice(value).reverse().forEach(function (row) {
          var hasValue = Array.from(row.querySelectorAll('input:not([type=hidden]),select')).some(function (field) { return field.value.trim() !== ''; });
          if (!hasValue && !pending.has(row) && !states.get(row).image_id) { states.delete(row); row.remove(); }
        });
        while (host.children.length < value) add();
        renumber();
        status.textContent = value + ' Kacheln je Seite. Weitere Artikel erscheinen vollständig auf Folgeseiten.';
      });
      host.addEventListener('input', function (event) {
        if (event.target.dataset.f !== 'produkt') return;
        var inp = event.target, row = inp.closest('.cms-ang-row'), dd = row.querySelector('.cms-art-dd'), query = inp.value.trim().toLocaleLowerCase('de');
        dd.replaceChildren();
        if (!query) { hideLayer(dd); return; }
        catalog().then(function (items) {
          if (!row.isConnected || inp.value.trim().toLocaleLowerCase('de') !== query) return;
          dd.replaceChildren();
          items.map(function (item, index) {
            var name = String(item.bezeichnung || '').toLocaleLowerCase('de');
            var number = String(item.artikelnummer || '').toLocaleLowerCase('de');
            var barcode = String(item.strichcode || '').toLocaleLowerCase('de');
            var fields = [name, number, barcode];
            if (!fields.some(function (value) { return value.includes(query); })) return null;
            var rank = number === query || barcode === query ? 0
              : name === query ? 1
                : number.startsWith(query) || barcode.startsWith(query) ? 2
                  : name.startsWith(query) ? 3
                    : name.split(/[\s-]+/).some(function (word) { return word.startsWith(query); }) ? 4 : 5;
            return { item: item, index: index, rank: rank };
          }).filter(Boolean).sort(function (a, b) { return a.rank - b.rank || a.index - b.index; })
            .slice(0, 12).forEach(function (result) {
            var source = result.item;
            var b = document.createElement('button'); b.type = 'button'; b.className = 'cms-art-opt';
            var name = document.createElement('strong'); name.textContent = source.bezeichnung;
            var detail = document.createElement('small'); detail.textContent = (source.artikelnummer || '') + ' · ' + (source.strichcode || '') + ' · Stamm-VK ' + M.money(M.cents(source.vk)) + ' €';
            b.append(name, detail);
            b.onmousedown = function (e) { e.preventDefault(); };
            b.onclick = function (e) {
              e.stopPropagation();
              var it = states.get(row);
              input(row, 'produkt').value = source.bezeichnung; input(row, 'details').value = source.menge || '';
              input(row, 'artikelnummer').value = source.strichcode || '';
              it.image_id = ''; it.werbebild_id = ''; pending.delete(row);
              invalidateImage(row);
              row.querySelector('.cms-bild-preview').style.display = 'none';
              imagePresence(row, false);
              it.article_number = String(source.artikelnummer || ''); it.retail_price_cents = M.cents(source.vk);
              if (!input(row, 'statt_preis').value && it.retail_price_cents) input(row, 'statt_preis').value = M.money(it.retail_price_cents);
              if (drinks) {
                var match = /(\d+)\s*[x×]\s*(\d+(?:[,.]\d+)?)\s*(ml|cl|l)?/i.exec(source.menge || '');
                if (match) {
                  input(row, 'units').value = match[1];
                  input(row, 'volume_ml').value = M.litres(Math.round(Number(match[2].replace(',', '.')) * (/^ml$/i.test(match[3]) ? 1 : /^cl$/i.test(match[3]) ? 10 : 1000)));
                }
              }
              hideLayer(dd); mark(); inp.focus();
              find(row).catch(M.error);
            };
            dd.appendChild(b);
          });
          if (dd.children.length && document.activeElement === inp) showLayer(dd, inp);
          else hideLayer(dd);
        }).catch(M.error);
      });
      host.addEventListener('keydown', function (event) {
        var dd = event.target.closest('.cms-art-wrap')?.querySelector('.cms-art-dd');
        if (!dd || !dd.classList.contains('open')) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          var option = event.target.matches('.cms-art-opt'), forward = event.key === 'ArrowDown';
          var next = option ? (forward ? event.target.nextElementSibling : event.target.previousElementSibling) : null;
          (next || (forward ? dd.firstElementChild : dd.lastElementChild))?.focus();
        }
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); hideLayer(dd); input(event.target.closest('.cms-ang-row'), 'produkt').focus(); }
        if (event.key === 'Tab') { pointerLayer = null; hideLayer(dd); }
      });
      host.addEventListener('focusout', function (event) {
        var wrap = event.target.closest('.cms-art-wrap');
        if (wrap && !wrap.contains(event.relatedTarget)) {
          var layer = wrap.querySelector('.cms-art-dd');
          if (pointerLayer !== layer) hideLayer(layer);
        }
      });
      document.addEventListener('pointerdown', dismissArtLayer);
      host.addEventListener('dragstart', function (event) { dragRow = event.target.closest('.cms-ang-row'); if (dragRow) event.dataTransfer.setData('text/plain', dragRow.id); });
      host.addEventListener('dragover', function (event) { if (dragRow) event.preventDefault(); });
      host.addEventListener('drop', function (event) {
        var row = event.target.closest('.cms-ang-row'); if (!dragRow || !row) return;
        event.preventDefault();
        if (dragRow !== row) { host.insertBefore(dragRow, event.clientY < row.getBoundingClientRect().top + row.offsetHeight / 2 ? row : row.nextSibling); changedRows = true; mark(); renumber(); }
      });
      host.addEventListener('dragend', function () { if (dragRow) dragRow.draggable = false; dragRow = null; });
      dlg.onclick = function (event) {
        var b = event.target.closest('button'); if (!b || saving) return;
        if (b.hasAttribute('data-cancel')) { cancel().catch(M.error); return; }
        if (b.hasAttribute('data-reload')) {
          (async function () {
            if (dirty && !(await M.dialog('Änderungen verwerfen?', 'Der aktuelle gespeicherte Stand wird geladen. Deine ungespeicherten Eingaben werden verworfen.', 'Stand neu laden'))) return;
            var fresh = (await A.load()).find(function (entry) { return entry.id === action.id; });
            if (!fresh) throw M.problem('Diese Aktion ist nicht mehr vorhanden. Bitte die Übersicht neu laden.');
            close(); await capture(fresh);
          })().catch(M.error); return;
        }
        if (b.hasAttribute('data-add')) { add(); changedRows = true; mark(); if (phone.matches) selectRow(null); return; }
        var row = b.closest('.cms-ang-row'), cmd = b.dataset.offerAction;
        if (cmd === 'removeAngRow') {
          row.querySelectorAll('[popover]').forEach(hideLayer);
          if (pasteRow === row) pasteRow = null;
          pending.delete(row); states.delete(row); row.remove(); changedRows = true; mark(); renumber();
        }
        if (['clearBild', 'loadBildSharePoint', 'uploadBildSP', 'pasteBildSP'].includes(cmd)) hideLayer(row.querySelector('.an-capture-image-menu'));
        if (cmd === 'clearBild') {
          invalidateImage(row);
          imageStatus(row, '', false);
          Object.assign(states.get(row), { image_id: '', werbebild_id: '' }); pending.delete(row);
          row.querySelector('.cms-bild-preview').style.display = 'none'; imagePresence(row, false); mark();
        }
        if (cmd === 'loadBildSharePoint') find(row).catch(M.error);
        if (cmd === 'uploadBildSP') {
          var fileInput = document.createElement('input'); fileInput.type = 'file'; fileInput.accept = 'image/png,image/jpeg,image/webp';
          fileInput.onchange = function () { if (!fileInput.files.length) return; try { setFile(row, fileInput.files[0]); } catch (error) { M.error(error); } };
          /* Der Abbruch des nativen Datei-Dialogs feuert in Chromium ein cancel-Event
             auf dem offenen modalen Dialog und würde die Erfassung schließen. */
          pickerOpened = Date.now();
          fileInput.click();
        }
        if (cmd === 'pasteBildSP') {
          pasteRow = row;
          status.textContent = 'Zwischenablage für diese Zeile aktiv: Bild mit Strg+V einfügen.';
          imageStatus(row, 'Bild mit Strg+V oder Cmd+V für diesen Artikel einfügen.', false);
          if (navigator.clipboard && navigator.clipboard.read) {
            navigator.clipboard.read().then(async function (entries) {
              var found = entries.find(function (entry) { return entry.types.some(function (type) { return type.startsWith('image/'); }); });
              if (found) setFile(row, await found.getType(found.types.find(function (type) { return type.startsWith('image/'); })));
            }).catch(function (error) { console.warn('[Angebote] Zwischenablage', error); status.textContent = 'Bitte das kopierte Bild mit Strg+V einfügen oder eine Bilddatei auswählen.'; });
          }
        }
        if (b.hasAttribute('data-save')) {
          (async function () {
            saving = true; dlg.querySelectorAll('button,input,select').forEach(function (el) { el.disabled = true; });
            status.textContent = 'Wird gespeichert …';
            try {
              var saved = await persist(); if (!saved) return;
              status.textContent = 'Gespeichert. Gestaltung und Ausgabe sind jetzt verfügbar.';
              saving = false;
              area.value = 'design';
              window.CMSAngeboteForm.syncAreaNavigation(area);
              area.dispatchEvent(new Event('change', { bubbles: true }));
            } catch (error) {
              status.textContent = 'Speichern nicht abgeschlossen · Eingaben bleiben erhalten.';
              metaToggle.setAttribute('aria-expanded', 'true'); renderMobile(); await M.error(error);
            }
            finally {
              saving = false; dlg.querySelectorAll('button,input,select').forEach(function (el) { el.disabled = false; });
              syncAreaAvailability();
              host.querySelectorAll('[data-f="deposit_mode"]').forEach(function (el) { input(el.closest('.cms-ang-row'), 'deposit_cents').disabled = el.value === 'no'; });
              renderMobile();
            }
          })();
        }
      };
      dlg.addEventListener('scroll', updateLayers, true);
      document.addEventListener('pointerup', releaseLayerPointer);
      document.addEventListener('pointercancel', releaseLayerPointer);
      window.addEventListener('blur', clearLayerPointer);
      window.addEventListener('resize', updateLayers);
      activeDialog = dlg; document.addEventListener('paste', onPaste);
      document.body.appendChild(dlg); dlg.showModal();
      if (initial) mark();
    }
    window.addEventListener('beforeunload', function (event) { if (activeDialog && dirty) { event.preventDefault(); event.returnValue = ''; } });
    return { start: overview, capture: capture, hasUnsavedChanges: function () { return !!activeDialog && dirty; } };
  }
  return { mount: mount };
})();
