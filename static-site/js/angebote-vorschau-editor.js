window.AngeboteVorschauEditor = (function () {
  'use strict';
  function propertyFields(root, options) {
    var element = document.createElement('details'), selected = null, values = {}, editing = null, began = false;
    var objectFields = [], objectValues = {}, objectEditing = false;
    function objectField(key, labelText, type) {
      var field = document.createElement('label'), label = document.createElement('span');
      field.className = 'an-field an-preview-object-property'; field.hidden = true;
      label.textContent = labelText; field.appendChild(label);
      var control = document.createElement(type === 'color' ? 'input' : type);
      control.dataset.previewObjectProperty = key;
      control.setAttribute('aria-label', labelText);
      if (type === 'color') control.type = 'color';
      if (type === 'input') {
        control.type = 'number'; control.min = '12'; control.max = '100'; control.step = '1';
      }
      if (type === 'select') {
        (options.shapeOptions || []).forEach(function (option) {
          var item = document.createElement('option'); item.value = option[0]; item.textContent = option[1]; control.appendChild(item);
        });
      }
      field.appendChild(control);
      control.addEventListener('focusin', function () {
        if (!objectEditing && options.begin) { options.begin(); objectEditing = true; }
      });
      control.addEventListener('focusout', function () {
        if (objectEditing && options.end) options.end();
        objectEditing = false;
      });
      function apply() {
        if (!selected || control.disabled) return;
        if (type === 'input' && (!control.validity.valid || control.value === '')) return;
        var value = type === 'input' ? Number(control.value) : control.value;
        if (value === objectValues[key]) return;
        objectValues[key] = value;
        if (!objectEditing && options.begin) { options.begin(); objectEditing = true; }
        var delta = {}; delta[key] = value;
        options.objectChange(selected, delta);
      }
      control.addEventListener(type === 'select' ? 'change' : 'input', apply);
      if (type === 'input') control.addEventListener('change', apply);
      objectFields.push({ key: key, field: field, control: control });
      if (options.tools) options.tools.appendChild(field);
      return field;
    }
    if (options.textSizeTypes && options.textSizeTypes.length) objectField('font_size', 'Schriftgröße · dieses Textobjekt', 'input');
    if (options.shapeOptions && options.shapeOptions.length) {
      objectField('fill', 'Flächenfarbe · dieses Objekt', 'color');
      objectField('shape', 'Flächenform · dieses Objekt', 'select');
    }
    element.className = 'an-choice-group an-preview-properties';
    element.dataset.groupReady = 'true';
    element.hidden = true;
    element.innerHTML = '<summary>Position und Größe</summary><div class="an-preview-properties-grid">'
      + [['x', 'Position X (px)'], ['y', 'Position Y (px)'], ['w', 'Breite (px)'], ['h', 'Höhe (px)'],
        ['rotation', 'Drehung (°)'], ['scale', 'Skalierung (%)']].map(function (field) {
        return '<label class="an-preview-property"><span>' + field[1] + '</span><input type="number" step="any" data-preview-property="'
          + field[0] + '" aria-label="' + field[1] + '"><input type="range" data-preview-property-range="'
          + field[0] + '" aria-label="' + field[1] + ' · Regler"></label>';
      }).join('') + '</div><small data-preview-dimensions-hint hidden>Berechnete Maße ändern sich über die Skalierung; separat einstellbare Maße bleiben editierbar.</small>'
      + '<div class="an-preview-geometry-actions"></div>';
    var inputs = Array.from(element.querySelectorAll('[data-preview-property]'));
    function focusin(event) {
      if (!event.target.matches('input') || editing === event.target) return;
      if (began && options.end) options.end();
      editing = event.target;
      began = false;
    }
    function focusout() {
      if (began && options.end) options.end();
      editing = null; began = false;
    }
    function change(event) {
      var input = event.target;
      if (!input.matches('input') || input.readOnly || !selected) return;
      if (!input.validity.valid || input.value === '') {
        if (event.type === 'change') input.reportValidity();
        return;
      }
      var key = input.dataset.previewProperty, next = Number(input.value), previous = values[key];
      if (next === previous || next === Math.round(previous * 100) / 100) return;
      if (!began && options.begin) { options.begin(); began = true; }
      values[key] = next;
      options.change(key, previous, next, selected);
    }
    inputs.forEach(function (input) {
      var key = input.dataset.previewProperty;
      if (key === 'w' || key === 'h') input.min = '1';
      if (key === 'scale') { input.min = '20'; input.max = '300'; }
      if (key === 'rotation') { input.min = '-180'; input.max = '180'; }
      input.addEventListener('focusin', focusin);
      input.addEventListener('focusout', focusout);
      input.addEventListener('input', change);
      input.addEventListener('change', change);
      var range = element.querySelector('[data-preview-property-range=' + key + ']');
      range.step = '.01';
      range.addEventListener('focusin', focusin);
      range.addEventListener('focusout', focusout);
      ['input', 'change'].forEach(function (type) {
        range.addEventListener(type, function () {
          input.value = range.value;
          input.dispatchEvent(new Event(type, { bubbles: true }));
        });
      });
    });
    var api = {
      element: element,
      objectFields: objectFields.map(function (item) { return item.field; }),
      tools: options.tools,
      selected: function () { return selected; },
      update: function (entry) {
        if (!entry || !selected || entry.id !== selected.id) element.open = false;
        selected = entry || null;
        if (!entry) {
          inputs.forEach(function (input) { input.disabled = true; });
          objectFields.forEach(function (item) { item.field.hidden = true; item.control.disabled = true; });
          return;
        }
        objectFields.forEach(function (item) {
          var available = item.key === 'font_size' ? Number.isFinite(entry.fontSize)
            : entry.type === 'shape' && (item.key === 'fill' ? typeof entry.fill === 'string' : typeof entry.shape === 'string');
          item.field.hidden = !available;
          item.control.disabled = !available;
          if (available && document.activeElement !== item.control) {
            var value = item.key === 'font_size' ? entry.fontSize : entry[item.key];
            item.control.value = String(value);
            objectValues[item.key] = item.key === 'font_size' ? Number(value) : value;
          }
        });
        values = { x: entry.x, y: entry.y, w: entry.w, h: entry.h, rotation: entry.rotation || 0, scale: entry.scalePercent };
        inputs.forEach(function (input) {
          var key = input.dataset.previewProperty, available = Number.isFinite(values[key]);
          var range = element.querySelector('[data-preview-property-range=' + key + ']');
          var bounds = options.bounds();
          input.disabled = !available;
          range.disabled = !available;
          input.closest('label').hidden = !available;
          input.readOnly = (key === 'w' || key === 'h') && !!entry.ovKey
            && !entry.resizeWidth && !(entry.ovKey === 'name' && key === 'w');
          input.title = input.readOnly ? 'Berechnetes Maß. Größe über Skalierung (%) ändern.' : '';
          if (key === 'scale') input.max = String(entry.scaleLimit || 300);
          range.min = key === 'x' ? String(Math.floor(-entry.w * 100) / 100)
            : key === 'y' ? String(Math.floor(-entry.h * 100) / 100) : input.min || '0';
          range.max = key === 'x' || key === 'w' ? String(Math.max(bounds.w, values[key]))
            : key === 'y' || key === 'h' ? String(Math.max(bounds.h, values[key])) : input.max;
          range.hidden = input.readOnly;
          range.disabled = !available || input.readOnly;
          if (available) input.value = String(Math.round(values[key] * 100) / 100);
          if (available) range.value = input.value;
        });
        element.querySelector('[data-preview-dimensions-hint]').hidden = !inputs.some(function (input) { return input.readOnly; });
      },
      destroy: function () {
        if (root._previewProperties === api) {
          if (root._objectProperties) root._objectProperties.close(false);
          delete root._previewProperties;
        }
        if (began && options.end) options.end();
        objectFields.forEach(function (item) { item.field.remove(); });
        element.remove();
      }
    };
    root._previewProperties = api;
    return api;
  }
  var menuPopHandlers = [], menuFieldId = 0;
  function handleIcon(kind) {
    var paths = {
      move: 'M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20',
      rotate: 'M3 11a9 9 0 1 1 2.6 6.4M3 4v7h7',
      resize: 'M15 3h6v6M21 3l-7 7M9 21H3v-6M3 21l7-7',
      side: 'M8 5v14M16 5v14'
    };
    return '<svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="' + paths[kind] + '"/></svg>';
  }
  // Vor den Dialoghandlern registrieren: popstate hat window selbst als Ziel.
  window.addEventListener('popstate', function (event) {
    if (menuPopHandlers.some(function (handle) { return handle(); })) event.stopImmediatePropagation();
  }, true);
  function handleBox(entry, width, layer) {
    if (!layer || !(entry.resizeWidth || entry.ovKey === 'img' || entry.type === 'image' || entry.type === 'logo')) return entry;
    var rect = layer.getBoundingClientRect();
    if (!rect.width) return entry;
    var hit = parseFloat(getComputedStyle(layer).getPropertyValue('--an-handle-hit')) || 32;
    // Keep square hit targets apart even on small, rotated elements.
    var gap = (hit * Math.SQRT2 + 4) * width / rect.width;
    var w = Math.max(entry.w, gap), h = Math.max(entry.h, gap * 2);
    return Object.assign({}, entry, { x: entry.x + (entry.w - w) / 2, y: entry.y + (entry.h - h) / 2, w: w, h: h });
  }
  // Handle anchors follow the element's rotation; values are percentages of the stage.
  function handlePoints(entry, width, height, layer) {
    entry = handleBox(entry, width, layer);
    var angle = (entry.rotation || 0) * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    var cx = entry.x + entry.w / 2, cy = entry.y + entry.h / 2, reach = entry.h / 2 + Math.max(30, width * .045);
    return {
      resize: { x: (cx + cos * entry.w / 2 - sin * entry.h / 2) / width * 100, y: (cy + sin * entry.w / 2 + cos * entry.h / 2) / height * 100 },
      rotate: { x: (cx + sin * reach) / width * 100, y: (cy - cos * reach) / height * 100 },
      move: { x: (cx - cos * entry.w / 2 + sin * entry.h / 2) / width * 100, y: (cy - sin * entry.w / 2 - cos * entry.h / 2) / height * 100 }
    };
  }
  function pointerAngle(centerX, centerY, event) { return Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180 / Math.PI; }
  function normalizeTurn(value) { return ((value + 540) % 360) - 180; }
  function constrainedMove(entries, dx, dy, width, height) {
    var minX = -Infinity, maxX = Infinity, minY = -Infinity, maxY = Infinity;
    entries.forEach(function (item) {
      var angle = (item.rotation || 0) * Math.PI / 180;
      var boxW = Math.abs(Math.cos(angle)) * item.w + Math.abs(Math.sin(angle)) * item.h;
      var boxH = Math.abs(Math.sin(angle)) * item.w + Math.abs(Math.cos(angle)) * item.h;
      var x = item.x + (item.w - boxW) / 2, y = item.y + (item.h - boxH) / 2;
      minX = Math.max(minX, -x); maxX = Math.min(maxX, width - x - boxW);
      minY = Math.max(minY, -y); maxY = Math.min(maxY, height - y - boxH);
    });
    return { dx: Math.max(minX, Math.min(maxX, dx)), dy: Math.max(minY, Math.min(maxY, dy)) };
  }
  function alignmentMoves(entries, action) {
    var selected = entries.map(function (entry) {
      var angle = (entry.rotation || 0) * Math.PI / 180;
      var w = Math.abs(Math.cos(angle)) * entry.w + Math.abs(Math.sin(angle)) * entry.h;
      var h = Math.abs(Math.sin(angle)) * entry.w + Math.abs(Math.cos(angle)) * entry.h;
      return { entry: entry, x: entry.x + (entry.w - w) / 2, y: entry.y + (entry.h - h) / 2, w: w, h: h };
    });
    var distribute = action.indexOf('distribute-') === 0;
    if (selected.length < (distribute ? 3 : 2)) return [];
    var horizontal = ['left', 'center', 'right', 'distribute-x'].includes(action);
    var axis = horizontal ? 'x' : 'y', size = horizontal ? 'w' : 'h', moves;
    var start = Math.min.apply(null, selected.map(function (box) { return box[axis]; }));
    var end = Math.max.apply(null, selected.map(function (box) { return box[axis] + box[size]; }));
    if (distribute) {
      selected.sort(function (a, b) { return a[axis] - b[axis]; });
      var first = selected[0], last = selected[selected.length - 1], position = first[axis];
      var gap = (last[axis] + last[size] - first[axis] - selected.reduce(function (sum, box) { return sum + box[size]; }, 0)) / (selected.length - 1);
      moves = selected.map(function (box, index) {
        var delta = index === 0 || index === selected.length - 1 ? 0 : position - box[axis];
        position += box[size] + gap;
        return { entry: box.entry, dx: horizontal ? delta : 0, dy: horizontal ? 0 : delta };
      });
    } else {
      moves = selected.map(function (box) {
        var position = action === 'left' || action === 'top' ? start
          : action === 'right' || action === 'bottom' ? end - box[size] : (start + end - box[size]) / 2;
        return { entry: box.entry, dx: horizontal ? position - box[axis] : 0, dy: horizontal ? 0 : position - box[axis] };
      });
    }
    return moves.filter(function (move) { return Math.abs(move.dx) + Math.abs(move.dy) > .001; });
  }
  function mountSelection(stage, options) {
    var panel = document.createElement('details'); panel.className = 'an-preview-selection';
    if (options.directProperties) panel.dataset.directProperties = 'true';
    var actions = [['left', 'Links'], ['center', 'Horizontal mittig'], ['right', 'Rechts'],
      ['top', 'Oben'], ['middle', 'Vertikal mittig'], ['bottom', 'Unten'],
      ['distribute-x', 'Horizontal verteilen'], ['distribute-y', 'Vertikal verteilen']];
    var alignButtons = actions.map(function (action) {
      return '<button type="button" data-preview-align="' + action[0] + '" aria-label="' + action[1] + '" title="' + action[1] + '">'
        + '<span class="an-align-label-full">' + action[1] + '</span><span class="an-align-label-short">'
        + ({ left: 'Links', center: 'Mitte', right: 'Rechts', top: 'Oben', middle: 'V-Mitte', bottom: 'Unten',
          'distribute-x': 'X verteilen', 'distribute-y': 'Y verteilen' }[action[0]]) + '</span></button>';
    }).join('');
    panel.innerHTML = '<summary>' + (options.directProperties ? 'Elemente auswählen' : 'Auswahl') + '</summary>'
      + '<div class="an-selection-toolbar"><strong data-preview-selection-count>0 ausgewählt</strong>'
      + (options.toggleMulti && options.showMultiToggle !== false ? '<button type="button" data-preview-multi aria-label="Mehrfachauswahl umschalten" aria-pressed="false">Mehrfach</button>' : '')
      + (options.properties && !options.directProperties ? '<button type="button" data-preview-properties-for="" disabled>'
        + '<span class="an-properties-label-full">Eigenschaften</span><span class="an-properties-label-short">Details</span></button>' : '') + '</div>'
      + (options.alignmentAccordion
        ? '<details data-preview-alignment hidden><summary>Gemeinsam ausrichten</summary><div class="an-element-actions">' + alignButtons + '</div></details>'
        : '<div class="an-element-actions">' + alignButtons + '</div>')
      + '<p class="an-selection-hint">Shift + Klick: mehrere Elemente wählen · markierte Elemente gemeinsam ziehen</p>'
      + '<div data-preview-selection-list></div>';
    var list = panel.querySelector('[data-preview-selection-list]');
    panel.onchange = function (event) {
      if (event.target.hasAttribute('data-preview-check')) options.choose(event.target.dataset.previewCheck, event.target.checked);
    };
    panel.onclick = function (event) {
      var button = event.target.closest('[data-preview-align]'); if (button) options.align(button.dataset.previewAlign);
      var toggle = event.target.closest('[data-preview-multi]');
      if (toggle) {
        var enabled = toggle.getAttribute('aria-pressed') !== 'true';
        toggle.setAttribute('aria-pressed', String(enabled)); options.toggleMulti(enabled);
      }
      var properties = event.target.closest('[data-preview-properties-for]');
      if (properties && options.properties) options.properties(properties.dataset.previewPropertiesFor);
    };
    (options.mountTo || stage).appendChild(panel);
    return { element: panel, update: function (entries, selectedIds, multiMode) {
      var existing = new Map(Array.from(list.querySelectorAll('input')).map(function (input) { return [input.dataset.previewCheck, input.closest('.an-selection-row')]; }));
      entries.forEach(function (entry, index) {
        var row = existing.get(entry.id);
        if (!row) {
          row = document.createElement('div'); row.className = 'an-selection-row';
          var label = document.createElement('label');
          var input = document.createElement('input'); input.type = 'checkbox'; input.dataset.previewCheck = entry.id;
          label.appendChild(input); label.appendChild(document.createTextNode(entry.label));
          row.appendChild(label);
        }
        row.querySelector('input').checked = selectedIds.has(entry.id);
        row.querySelector('input').disabled = !!entry.hidden;
        if (list.children[index] !== row) list.insertBefore(row, list.children[index] || null);
        existing.delete(entry.id);
      });
      existing.forEach(function (label) { label.remove(); });
      if (options.directProperties) panel.querySelector(':scope>summary').textContent = selectedIds.size ? 'Auswahl ändern' : 'Elemente auswählen';
      panel.querySelector('[data-preview-selection-count]').textContent = selectedIds.size
        + (selectedIds.size === 1 ? ' Element ausgewählt' : ' Elemente ausgewählt');
      var multi = panel.querySelector('[data-preview-multi]');
      if (multi) multi.setAttribute('aria-pressed', String(!!multiMode));
      var properties = panel.querySelector('[data-preview-properties-for]');
      if (properties) {
        var selected = entries.find(function (entry) { return selectedIds.has(entry.id); });
        properties.disabled = selectedIds.size !== 1;
        properties.dataset.previewPropertiesFor = selectedIds.size === 1 && selected ? selected.id : '';
        properties.setAttribute('aria-label', selectedIds.size === 1 && selected ? selected.label + ' einstellen' : 'Eigenschaften');
      }
      panel.querySelectorAll('[data-preview-align]').forEach(function (button) {
        button.disabled = selectedIds.size < (button.dataset.previewAlign.indexOf('distribute-') === 0 ? 3 : 2);
      });
      var alignment = panel.querySelector('[data-preview-alignment]');
      if (alignment) {
        var multiple = selectedIds.size > 1;
        if (multiple && alignment.hidden) alignment.open = true;
        if (!multiple) alignment.open = false;
        alignment.hidden = !multiple;
      }
      if (options.directProperties && (selectedIds.size > 1 || multiMode)) panel.open = true;
    }, destroy: function () { panel.remove(); } };
  }
  function mountVisibility(host, options) {
    var panel = document.createElement('section'); panel.className = 'an-preview-visibility';
    panel.setAttribute('aria-label', 'Sichtbare Motivelemente');
    panel.innerHTML = '<p>Was soll auf dem Flyer erscheinen?</p>'
      + '<div data-visibility-group="page"><h3>Seite</h3><div></div></div>'
      + '<div data-visibility-group="item"><h3>Artikel</h3><div></div></div>';
    panel.onclick = function (event) {
      var button = event.target.closest('[data-preview-visibility]');
      if (button) { options.toggle(button.dataset.previewVisibility); return; }
      var row = event.target.closest('[data-visibility-id]');
      if (row && options.focus) options.focus(row.dataset.visibilityId);
    };
    panel.onkeydown = function (event) {
      var row = event.target.matches && event.target.matches('[data-visibility-id]') ? event.target : null;
      if (row && options.focus && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); options.focus(row.dataset.visibilityId); }
    };
    host.appendChild(panel);
    return { update: function (entries, focusId) {
      ['page', 'item'].forEach(function (group) {
        var section = panel.querySelector('[data-visibility-group="' + group + '"]'), list = section.lastElementChild;
        var existing = new Map(Array.from(list.children).map(function (row) { return [row.dataset.visibilityId, row]; }));
        entries.filter(function (entry) { return !!entry.itemId === (group === 'item'); }).forEach(function (entry, index) {
          var row = existing.get(entry.id);
          if (row && row.dataset.visibilityLocked !== String(!!entry.visibilityLocked)) { row.remove(); row = null; }
          if (!row) {
            row = document.createElement('div'); row.className = 'an-visibility-row'; row.dataset.visibilityId = entry.id;
            row.dataset.visibilityLocked = String(!!entry.visibilityLocked);
            if (options.focus) { row.tabIndex = 0; row.setAttribute('aria-label', 'In der Vorschau zeigen: ' + entry.label); }
            var name = document.createElement('span'); name.className = 'an-visibility-name';
            var label = document.createElement('span'), status = document.createElement('small'); name.append(label, status);
            row.appendChild(name);
            if (entry.type === 'footer' || entry.visibilityLocked) {
              var note = document.createElement('small'); note.textContent = entry.visibilityLocked ? entry.visibilityNote : 'Verbindlicher Hinweis'; row.appendChild(note);
            } else {
              var button = document.createElement('button'); button.type = 'button'; button.dataset.previewVisibility = entry.id; row.appendChild(button);
            }
          }
          row.dataset.previewHidden = String(!!entry.hidden);
          row.classList.toggle('an-visibility-focused', entry.id === focusId);
          if (options.focus) row.setAttribute('aria-current', String(entry.id === focusId));
          row.querySelector('.an-visibility-name>span').textContent = entry.type === 'footer' ? 'Vorratshinweis' : entry.label;
          row.querySelector('.an-visibility-name>small').textContent = entry.type === 'footer' ? 'Immer sichtbar' : entry.visibilityLocked ? 'Preisvorlage' : entry.hidden ? 'Ausgeblendet' : 'Sichtbar';
          var button = row.querySelector('button');
          if (button) {
            var verb = entry.hidden ? 'Einblenden' : 'Ausblenden';
            var svg = '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';
            button.innerHTML = entry.hidden
              ? svg + '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>'
              : svg + '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>';
            button.title = verb;
            button.setAttribute('aria-label', verb + ': ' + entry.label);
          }
          if (list.children[index] !== row) list.insertBefore(row, list.children[index] || null);
          existing.delete(entry.id);
        });
        existing.forEach(function (row) { row.remove(); });
        section.hidden = !list.childElementCount;
      });
    }, destroy: function () { panel.remove(); } };
  }
  /* Kontextmenü am Element: Rechtsklick (Maus) bzw. Langdruck (Touch) öffnet Ausrichten und
     Eigenschaften, ohne dass etwas über der Vorschau liegt. „⋯" in der Zoomleiste nutzt
     denselben Weg. */
  function mountContextMenu(stage, options) {
    var menu = document.createElement('div'); menu.className = 'an-context-menu'; menu.hidden = true;
    menu.setAttribute('role', 'menu');
    var actions = [['left', 'Links'], ['center', 'Horizontal mittig'], ['right', 'Rechts'],
      ['top', 'Oben'], ['middle', 'Vertikal mittig'], ['bottom', 'Unten'],
      ['distribute-x', 'Horizontal verteilen'], ['distribute-y', 'Vertikal verteilen']];
    menu.innerHTML = '<h3 data-cm-title>Element</h3>'
      + '<div class="an-context-fields" data-cm-fields></div><div class="an-context-actions" data-cm-actions></div>'
      + '<details class="an-context-more" data-cm-more><summary>Gemeinsam ausrichten</summary><div role="group" aria-label="Ausrichten">' + actions.map(function (action) {
        return '<button type="button" role="menuitem" data-cm-align="' + action[0] + '">' + action[1] + '</button>';
      }).join('') + '</div></details>'
      + (options.toggleMulti && options.showMultiToggle !== false ? '<button type="button" role="menuitem" data-cm-multi></button>' : '')
      + '<button type="button" role="menuitem" data-cm-props>Eigenschaften öffnen</button>';
    menu.popover = 'manual';
    menu.style.position = 'fixed'; menu.style.inset = 'auto'; menu.style.margin = '0';
    menu.style.maxWidth = 'calc(100vw - 16px)'; menu.style.overflow = 'auto';
    stage.appendChild(menu);
    var directActions = [];
    function fieldKey(control) {
      return control.id || Array.from(control.attributes).filter(function (attribute) { return attribute.name.indexOf('data-') === 0; })
        .map(function (attribute) { return attribute.name + '=' + attribute.value; }).join('|');
    }
    function refreshDirect() {
      var fields = menu.querySelector('[data-cm-fields]'), buttons = menu.querySelector('[data-cm-actions]');
      fields.replaceChildren(); buttons.replaceChildren();
      var multiple = options.count() > 1;
      menu.querySelector('[data-cm-more]').hidden = !multiple;
      menu.querySelector('[data-cm-more]').open = multiple;
      var sources = !multiple && options.quickFields ? options.quickFields() : [];
      sources.forEach(function (source) {
        if (!source || source.disabled || !source.matches('input:not([type=file]),select')) return;
        var key = fieldKey(source), field = document.createElement('label'), caption = document.createElement('span');
        var originalLabel = source.closest('label'), clone = source.cloneNode(true);
        caption.textContent = (originalLabel && originalLabel.querySelector('span')?.childNodes[0]?.textContent || source.getAttribute('aria-label') || originalLabel && originalLabel.textContent.trim() || 'Einstellung').replace(/^.* · /, '').replace(/[↻↺]/g, '').trim();
        Array.from(clone.attributes).forEach(function (attribute) {
          if (attribute.name.indexOf('data-') === 0 || attribute.name === 'name' || attribute.name.indexOf('on') === 0) clone.removeAttribute(attribute.name);
        });
        clone.id = 'an-context-field-' + (++menuFieldId);
        field.htmlFor = clone.id; clone.value = source.value;
        if (source.type === 'checkbox') clone.checked = source.checked;
        var output = source.type === 'range' ? document.createElement('output') : null;
        if (output) { output.htmlFor = clone.id; output.value = clone.value; output.className = 'an-context-value'; caption.appendChild(output); }
        ['input', 'change'].forEach(function (type) {
          clone.addEventListener(type, function (event) {
            event.stopPropagation();
            if (output) output.value = clone.value;
            var target = source.isConnected ? source : options.quickFields().find(function (control) { return fieldKey(control) === key; });
            if (!target) return;
            target.value = clone.value;
            if (target.type === 'checkbox') target.checked = clone.checked;
            target.dispatchEvent(new Event(type, { bubbles: true }));
          });
        });
        field.append(caption, clone); fields.appendChild(field);
      });
      directActions = !multiple && options.actions ? options.actions() : [];
      directActions.forEach(function (action, index) {
        var button = document.createElement('button'); button.type = 'button'; button.setAttribute('role', 'menuitem');
        button.dataset.cmAction = String(index); button.textContent = action.label; buttons.appendChild(button);
      });
      fields.hidden = !fields.childElementCount; buttons.hidden = !buttons.childElementCount;
    }
    var zustand = 0, expectedPops = 0, afterPop = null;   // 1 = über Verlauf offen, 2 = offen ohne Verlaufseintrag
    function pushMenuHistory() {
      try { history.pushState(Object.assign({}, history.state, { anMenu: Date.now() }), ''); zustand = 1; }
      catch (e) { console.warn('Kontextmenue ohne Zurueck-Verlauf:', e); zustand = 2; }
    }
    function close(viaBack, afterClose) {
      if (!openIst()) return false;
      var ownedHistory = zustand === 1;
      menu.hidePopover(); menu.hidden = true; zustand = 0;
      if (!viaBack && ownedHistory && history.state && history.state.anMenu) { expectedPops++; history.back(); }
      if (afterClose) { if (expectedPops) afterPop = afterClose; else afterClose(); }
      return true;
    }
    function openIst() { return !menu.hidden; }
    function openAt(x, y) {
      var alreadyOpen = openIst();
      refreshDirect();
      menu.style.maxHeight = Math.max(44, innerHeight - 16) + 'px';
      menu.hidden = false;
      if (!alreadyOpen) menu.showPopover();
      menu.style.left = Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8)) + 'px';
      var top = Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8));
      menu.style.top = top + 'px'; menu.style.maxHeight = Math.max(44, innerHeight - top - 8) + 'px';
      if (!alreadyOpen) {
        if (expectedPops) zustand = 2; else pushMenuHistory();
      }
      menu.querySelector('[data-cm-props]').disabled = !options.hasSelection();
      var multiItem = menu.querySelector('[data-cm-multi]');
      if (multiItem) { multiItem.disabled = !options.hasSelection(); multiItem.textContent = options.isMulti() ? 'Markierung beenden' : 'Weitere Objekte markieren'; }
      menu.querySelectorAll('[data-cm-align]').forEach(function (button) {
        var braucht = button.dataset.cmAlign.indexOf('distribute-') === 0 ? 3 : 2;
        button.disabled = options.count() < braucht;
      });
      var titel = menu.querySelector('[data-cm-title]');
      if (titel) titel.textContent = options.label();
      var erstes = menu.querySelector('button:not([disabled])');
      if (erstes) erstes.focus({ preventScroll: true });
    }
    menuPopHandlers.push(function () {
      if (expectedPops) {
        expectedPops--;
        if (!expectedPops) {
          if (openIst() && zustand === 2) pushMenuHistory();
          var action = afterPop; afterPop = null;
          if (action) action();
        }
        return true;
      }
      if (zustand === 1) { close(true); return true; }
      return false;
    });
    menu.addEventListener('click', function (event) {
      var button = event.target.closest('button'); if (!button || button.disabled) return;
      if (button.dataset.cmAlign) { options.align(button.dataset.cmAlign); close(false); }
      else if (button.hasAttribute('data-cm-action')) { var action = directActions[Number(button.dataset.cmAction)]; if (action) close(false, action.run); }
      else if (button.hasAttribute('data-cm-multi')) { close(false, function () { options.toggleMulti(!options.isMulti()); }); }
      else if (button.hasAttribute('data-cm-props')) {
        close(false, options.properties);
      }
    });
    document.addEventListener('keydown', function (event) {
      if (!openIst() || event.key !== 'Escape') return;
      event.preventDefault(); event.stopImmediatePropagation(); close(false);
    }, true);
    document.addEventListener('pointerdown', function (event) {
      if (!openIst() || event.target.closest('.an-context-menu')) return;
      close(false);
    });
    stage.addEventListener('scroll', function () { close(false); }, { passive: true });
    return { open: openAt, close: close, element: menu };
  }
  function edgePoints(entry, width, height, layer) {
    entry = handleBox(entry, width, layer);
    var angle = (entry.rotation || 0) * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    var cx = entry.x + entry.w / 2, cy = entry.y + entry.h / 2;
    return {
      left: { x: (cx - cos * entry.w / 2) / width * 100, y: (cy - sin * entry.w / 2) / height * 100 },
      right: { x: (cx + cos * entry.w / 2) / width * 100, y: (cy + sin * entry.w / 2) / height * 100 }
    };
  }
  function sizeHandles(layer, entry, entries, width) {
    var tile = entry.item_id ? entries.filter(function (candidate) { return candidate.item_id === entry.item_id && !candidate.hidden; }) : [entry];
    var left = Math.min.apply(null, tile.map(function (candidate) { return candidate.x; }));
    var right = Math.max.apply(null, tile.map(function (candidate) { return candidate.x + candidate.w; }));
    layer.style.setProperty('--an-tile-size', (right - left) / width * layer.clientWidth + 'px');
  }
  function mount(host, options) {
    host.innerHTML = '<div class="an-direct-tools"><label class="an-field"><span>Element in der Vorschau</span><select data-preview-element></select></label>'
      + '<div class="an-element-actions"><button type="button" data-preview-transform="left" aria-label="Vorschauelement nach links drehen">↶ 15°</button>'
      + '<button type="button" data-preview-transform="right" aria-label="Vorschauelement nach rechts drehen">↷ 15°</button>'
      + '<button type="button" data-preview-transform="smaller" aria-label="Vorschauelement verkleinern">−</button>'
      + '<button type="button" data-preview-transform="larger" aria-label="Vorschauelement vergrößern">+</button>'
      + '<span class="an-nudge" role="group" aria-label="Fein verschieben">'
      + '<button type="button" data-preview-nudge="-2,0" aria-label="Vorschauelement nach links">←</button>'
      + '<button type="button" data-preview-nudge="0,-2" aria-label="Vorschauelement nach oben">↑</button>'
      + '<button type="button" data-preview-nudge="0,2" aria-label="Vorschauelement nach unten">↓</button>'
      + '<button type="button" data-preview-nudge="2,0" aria-label="Vorschauelement nach rechts">→</button></span></div>'
      + '<label class="an-field" data-preview-text-width hidden><span>Textfeldbreite (%)</span>'
      + '<input type="range" data-preview-width min="20" max="200" step="1" value="100" required aria-label="Textfeldbreite (%)"></label>'
      + '<label class="an-field" data-preview-element-height hidden><span>Elementhöhe (%)</span>'
      + '<input type="range" data-preview-height min="20" max="200" step="1" value="100" required aria-label="Elementhöhe (%)"></label>'
      + '<div class="an-aspect-row"><button type="button" data-preview-lock aria-pressed="false" aria-label="Proportionen beim Ziehen sperren"><i data-lucide="link" aria-hidden="true"></i><span>Proportionen frei</span></button>'
      + '<small data-preview-lock-hint>Aus: Ecke ändert Breite und Höhe getrennt · seitliche Griffe ändern nur die Breite</small></div></div>'
      + '<div class="an-stage" tabindex="0" aria-label="Direkt bearbeitbare Vorschau"><div class="an-hit-layer"></div></div>'
      + '<p class="an-muted">Element antippen · ziehen = verschieben · ↘ = Größe (Text: Breite) · Pfeiltasten = verschieben</p>';
    var extrasHost = null;
    if (options.override) {
      extrasHost = document.createElement('div'); extrasHost.className = 'an-extras';
      extrasHost.innerHTML = '<label class="an-quick an-rot"><span>↻ Drehung</span><input type="range" min="-180" max="180" step="1" data-x-rot aria-label="Drehung in Grad"><output data-x-rot-out>0°</output><button type="button" data-x-rot-reset aria-label="Drehung zurücksetzen">⭯ 0°</button></label>'
        + '<label class="an-quick" data-x-selected-alpha hidden><span>Deckkraft</span><input type="range" min="0" max="100" step="1" data-x-alpha aria-label="Deckkraft in Prozent"></label>'
        + '<div class="an-element-actions an-copy-tools" role="group" aria-label="Ghost, Duplikat und Bild">'
        + '<button type="button" data-x-toggle="ghost" aria-pressed="false">Ghost</button>'
        + '<button type="button" data-x-toggle="dup" aria-pressed="false">Duplikat</button>'
        + '<button type="button" data-x-add="ghost" title="Weitere Ghost-Kopie hinzufügen">+ Ghost</button>'
        + '<button type="button" data-x-add="dup" title="Weitere Duplikat-Kopie hinzufügen">+ Duplikat</button>'
        + '<label class="an-file-btn" title="Eigenes Bild hinzufügen">+ Bild<input type="file" accept="image/*" data-x-image></label>'
        + '<button type="button" data-x-image-remove hidden>Bild entfernen</button></div>'
        + '<div class="an-chips" data-x-copies></div>'
        + '<div class="an-quickbar an-sliders">'
        + '<label class="an-quick" data-x-row="ghost"><span>Ghost Deckkraft</span><input type="range" min="10" max="90" data-x-prop="ghostAlpha" aria-label="Ghost Deckkraft"></label>'
        + '<label class="an-quick" data-x-row="ghost"><span>Ghost Größe</span><input type="range" min="10" max="300" data-x-prop="ghostScale" aria-label="Ghost Größe"></label>'
        + '<label class="an-quick" data-x-row="dup"><span>Duplikat Größe</span><input type="range" min="10" max="300" data-x-prop="dupScale" aria-label="Duplikat Größe"></label>'
        + '<label class="an-quick" data-x-row="image"><span>Bild Deckkraft</span><input type="range" min="10" max="100" data-x-prop="customImgAlpha" aria-label="Eigenes Bild Deckkraft"></label></div>'
        + '<div class="an-element-actions"><button type="button" data-x-reset="element">Element zurücksetzen</button><button type="button" data-x-reset="all">Alles zurücksetzen</button></div>';
      host.querySelector('.an-direct-tools').appendChild(extrasHost);
    }
    var tools = host.querySelector('.an-direct-tools');
    var objectNavigation = !!options.toolsHost && !!options.toolsHost.closest('[data-designer-navigation=objects],[data-action-navigation=objects]');
    if (objectNavigation) {
      tools.classList.add('an-direct-compact');
      tools.querySelector('[data-preview-element]').closest('label').hidden = true;
      var dimensions = document.createElement('div'); dimensions.className = 'an-element-dimensions';
      var widthField = tools.querySelector('[data-preview-text-width]'), heightField = tools.querySelector('[data-preview-element-height]');
      widthField.before(dimensions); dimensions.append(widthField, heightField, tools.querySelector('.an-aspect-row'));
    }
    if (options.toolsHost) {
      options.toolsHost.replaceChildren(tools, host.querySelector(':scope>p'));
    }
    var controlEvents = new AbortController();
    var controlsHost = options.toolsHost ? options.toolsHost.closest('#an-root,[data-designer]') : tools;
    var toolNodes = Array.from(tools.querySelectorAll('*'));
    var extraNodes = extrasHost ? Array.from(extrasHost.querySelectorAll('*')) : [];
    function extra(selector) { return extraNodes.find(function (node) { return node.matches(selector); }); }
    function extraAll(selector) { return extraNodes.filter(function (node) { return node.matches(selector); }); }
    var stage = host.querySelector('.an-stage'), layer = host.querySelector('.an-hit-layer');
    var select = tools.querySelector('select'), entries = [], chosen = '', width = 1, height = 1, endDrag = null;
    var propertyRoot = tools.closest('[data-designer],#an-root'), properties = null;
    var directProperties = !!propertyRoot && (propertyRoot.dataset.designerNavigation === 'objects'
      || propertyRoot.dataset.actionNavigation === 'objects');
    if (propertyRoot) {
      properties = propertyFields(propertyRoot, {
        begin: options.begin, end: options.end,
        textSizeTypes: options.textSizeTypes, shapeOptions: options.shapeOptions,
        tools: tools, bounds: function () { return { w: width, h: height }; },
        objectChange: function (entry, delta) { options.change(entry, delta); },
        change: function (key, previous, value, entry) {
          var delta = {}, box = entry.adjustmentBox || entry;
          if (key === 'x' || key === 'y') delta[key === 'x' ? 'dx' : 'dy'] = value - box[key];
          else if (key === 'rotation') delta.rotation = value - previous;
          else if (key === 'scale') delta.scale = value / previous;
          else delta[entry.resizeWidth || entry.ovKey === 'name' && key === 'w' ? key === 'w' ? 'width' : 'height' : 'scale'] = value / box[key];
          options.change(entry, delta);
        }
      });
      tools.appendChild(properties.element);
    }
    var textWidth = tools.querySelector('[data-preview-width]'), elementHeight = tools.querySelector('[data-preview-height]');
    var lockButton = tools.querySelector('[data-preview-lock]'), lockHint = tools.querySelector('[data-preview-lock-hint]');
    var verhaeltnisFest = false;
    function aspectLocked() { return options.aspectLocked ? options.aspectLocked() : verhaeltnisFest; }
    if (lockButton && options.aspectLocked) lockButton.closest('.an-aspect-row').hidden = true;
    if (lockButton) {
      lockButton.onchange = function () { };
      lockButton.onclick = function () {
        verhaeltnisFest = !verhaeltnisFest;
        lockButton.setAttribute('aria-pressed', String(verhaeltnisFest));
        lockButton.querySelector('span').textContent = verhaeltnisFest ? 'Proportionen gesperrt' : 'Proportionen frei';
        if (lockHint) lockHint.textContent = verhaeltnisFest
          ? 'Fest: der Eckgriff skaliert proportional · seitliche Griffe ändern nur die Breite'
          : 'Aus: Ecke ändert Breite und Höhe getrennt · seitliche Griffe ändern nur die Breite';
      };
      if (window.dlRefreshIcons) window.dlRefreshIcons();
    }
    var selectedIds = new Set(), selectionPanel = null, visibilityPanel = null, multiMode = false, focusedId = '';
    var selectionScope = options.selectionScope ? options.selectionScope() : null;
    function setMultiMode(enabled) {
      if (!options.multiSelect) return;
      multiMode = !!enabled;
      if (options.selectionMode) options.selectionMode(multiMode);
      overlay();
    }
    /* Overlay-Aufbau im Pointer-Klick-Pfad aufs nächste Bild verschieben: synchron würde
       layer.replaceChildren() den Button unterm Zeiger zwischen pointerdown und mousedown
       entfernen, der Browser retargetet dann mousedown auf die Ebene und der click-Event
       erreicht stage.onclick nicht mehr (Eigenschaften öffnen bei Klick bricht). */
    var overlayQueued = false;
    function overlaySoon() {
      if (overlayQueued) return;
      overlayQueued = true;
      requestAnimationFrame(function () { overlayQueued = false; overlay(); });
    }
    if (options.multiSelect || objectNavigation) {
      var selectionMountTo = options.selectionMountTo || directProperties && propertyRoot.querySelector('[data-preview-selection-host]');
      selectionPanel = mountSelection(stage, {
        mountTo: selectionMountTo || tools,
        choose: function (id, checked) {
          if (checked) { if (!options.multiSelect) selectedIds.clear(); selectedIds.add(id); chosen = id; }
          else { selectedIds.delete(id); if (chosen === id) chosen = Array.from(selectedIds)[0] || ''; }
          overlay();
          if (directProperties && selectedIds.size === 1) {
            var entry = current();
            if (entry && options.select) options.select(entry);
            if (entry && options.properties) options.properties(entry);
          }
        }, align: align,
        toggleMulti: options.multiSelect ? setMultiMode : null,
        showMultiToggle: options.showMultiToggle,
        alignmentAccordion: options.alignmentAccordion,
        directProperties: directProperties,
        properties: objectNavigation && options.properties ? function (id) {
          choose(id, false); overlay();
          var entry = current();
          if (entry && options.select) options.select(entry);
          if (entry) options.properties(entry);
        } : null
      });
      if (objectNavigation) {
        selectionPanel.element.open = !directProperties;
        if (!selectionMountTo) tools.prepend(selectionPanel.element);
      }
      if (options.visibility) {
        var visibilityHost = propertyRoot && propertyRoot.querySelector('[data-preview-visibility-host]');
        if (!visibilityHost) throw new Error('Der Sichtbarkeitsbereich für die Vorschau fehlt.');
        visibilityPanel = mountVisibility(visibilityHost, { toggle: function (id) {
          var entry = entries.find(function (entry) { return entry.id === id; });
          if (entry) options.change(entry, { hidden: !entry.hidden });
        }, focus: function (id) { focusedId = focusedId === id ? '' : id; overlay(); } });
      }
    }
    function removal() {
      var entry = current();
      if (!entry || selectedIds.size > 1 || multiMode || !extrasHost) return null;
      var selector = { ghost: '[data-x-toggle=ghost]', dup: '[data-x-toggle=dup]', customImg: '[data-x-image-remove]',
        copy: '[data-x-del-copy="' + entry.copyIdx + '"]' }[entry.ovKey];
      var button = selector && (entry.ovKey === 'copy' ? extra('[data-x-copies]').querySelector(selector) : extra(selector));
      var label = { ghost: 'Ghost entfernen', dup: 'Duplikat entfernen', customImg: 'Eigenes Bild entfernen', copy: 'Kopie entfernen' }[entry.ovKey];
      return button && !button.disabled ? { label: label, run: function () { button.click(); } } : null;
    }
    if (propertyRoot) propertyRoot._previewRemoval = removal;
    var menue = options.properties || options.multiSelect ? mountContextMenu(stage, {
      label: function () { var entry = current(); return entry ? entry.label : 'Kein Element gewählt'; },
      count: function () { return selectedIds.size; },
      hasSelection: function () { return !!current(); },
      toggleMulti: options.multiSelect ? setMultiMode : null,
      showMultiToggle: options.showMultiToggle,
      isMulti: function () { return multiMode; },
      align: align,
      quickFields: function () {
        var entry = current(); if (!entry) return [];
        var fields = extraAll('[data-x-rot]');
        var alpha = entry.ovKey === 'ghost' ? '[data-x-prop=ghostAlpha]' : entry.ovKey === 'customImg' ? '[data-x-prop=customImgAlpha]'
          : entry.ovKey === 'copy' ? '[data-x-alpha]' : '';
        if (alpha) fields.push(extra(alpha));
        var root = options.toolsHost && options.toolsHost.closest('[data-action-navigation],[data-designer]');
        if (root) {
          var pattern = entry.ovKey === 'name' ? /name(?:Font|Size|Color|Weight)|(?:^|[-_])font$|name_size|text_color/i
            : /details|gebinde|pack/i.test(entry.ovKey) ? /details(?:Size|Color|Weight)|details_size|details_color/i
            : entry.ovKey === 'old_price' ? /old_price|priceOld|priceStrike|statt/i
            : entry.ovKey === 'discount' ? /marker|savings/i
            : entry.type === 'price' || entry.ovKey === 'price' ? /tag(?:Preset|Shape|Color|Bg|Text)|^color$|price(?:_shape|_background|_outline_color|_preset|Color|Font)/i
            : /image_background|image_scale|imgScale/i;
          Array.from(root.querySelectorAll('[data-style],[data-cms-config]')).filter(function (control) {
            var label = control.closest('label'), key = control.dataset.style || control.dataset.cmsConfig;
            return control.matches('input,select') && !control.disabled && label && label.dataset.objectUnavailable !== 'true'
              && !control.closest('.an-context-menu') && pattern.test(key)
              && !(entry.ovKey === 'price' && /old_price|marker|savings|statt/i.test(key));
          }).slice(0, 3).forEach(function (control) { fields.push(control); });
        }
        return fields.filter(Boolean);
      },
      actions: function () {
        var entry = current(); if (!entry || !extrasHost) return [];
        var actions = [];
        function use(selector, label) {
          var button = extra(selector);
          if (button && !button.disabled) actions.push({ label: label, run: function () { button.click(); } });
        }
        if (/^(img|ghost|dup|customImg|copy)$/.test(entry.ovKey)) {
          use('[data-x-add=dup]', 'Duplizieren'); use('[data-x-add=ghost]', 'Ghost hinzufügen');
          var image = extra('[data-x-image]');
          if (image && !image.disabled) actions.push({ label: 'Eigenes Bild hinzufügen', run: function () { image.click(); } });
          var remove = removal(); if (remove) actions.push(remove);
        }
        use('[data-x-reset=element]', 'Element zurücksetzen');
        return actions;
      },
      properties: function () { var entry = current(); if (entry && options.properties) options.properties(entry); }
    }) : null;
    stage._previewMenu = menue;
    function choose(id, additive) {
      if (additive && options.multiSelect) {
        if (selectedIds.has(id)) selectedIds.delete(id); else selectedIds.add(id);
        chosen = selectedIds.has(id) ? id : Array.from(selectedIds)[0] || '';
      } else { chosen = id; selectedIds.clear(); if (id) selectedIds.add(id); }
    }
    function align(action) {
      var moves = alignmentMoves(entries.filter(function (entry) { return selectedIds.has(entry.id); }), action);
      if (!moves.length) return;
      if (options.begin) options.begin();
      moves.forEach(function (move) {
        options.change(move.entry, { dx: move.dx, dy: move.dy });
      });
      if (options.end) options.end();
    }
    /* Eigenschaften öffnen per Klick aufs Element, Kontextmenü (Rechtsklick/Langdruck)
       oder „⋯" in der Zoomleiste. */
    function current() { return entries.find(function (entry) { return entry.id === chosen; }); }
    function overlay() {
      layer.classList.toggle('an-multi-select', multiMode);
      layer.replaceChildren();
      entries.forEach(function (entry) {
        if (entry.hidden) return;
        var button = document.createElement('button'); button.type = 'button'; button.dataset.previewSelect = entry.id;
        button.dataset.previewItem = entry.itemId || '';
        button.setAttribute('aria-label', 'Vorschauelement auswählen: ' + entry.label);
        button.className = entry.id === chosen || options.multiSelect && selectedIds.has(entry.id) ? 'an-selected' : '';
        button.style.cssText = 'left:' + entry.x / width * 100 + '%;top:' + entry.y / height * 100
          + '%;width:' + entry.w / width * 100 + '%;height:' + entry.h / height * 100 + '%;transform:rotate(' + (entry.rotation || 0) + 'deg)';
        layer.appendChild(button);
      });
      var selected = current();
      if (selectionPanel) selectionPanel.update(entries.filter(function (entry) { return !entry.hidden; }), selectedIds, multiMode);
      if (visibilityPanel) {
        if (focusedId && !entries.some(function (entry) { return entry.id === focusedId; })) focusedId = '';
        visibilityPanel.update(entries, focusedId);
        var focused = entries.find(function (entry) { return entry.id === focusedId; });
        if (focused) {
          var mark = document.createElement('div'); mark.className = 'an-visibility-focus'; mark.dataset.visibilityFocus = focused.id;
          mark.setAttribute('aria-hidden', 'true');
          mark.style.cssText = 'left:' + focused.x / width * 100 + '%;top:' + focused.y / height * 100
            + '%;width:' + focused.w / width * 100 + '%;height:' + focused.h / height * 100 + '%;transform:rotate(' + (focused.rotation || 0) + 'deg)';
          layer.appendChild(mark);
        }
      }
      if (properties && selectedIds.size !== 1 && propertyRoot._objectProperties) propertyRoot._objectProperties.close(false);
      if (options.selectionChanged) options.selectionChanged(selectedIds.size, multiMode);
      if (selected) {
        sizeHandles(layer, selected, entries, width);
        var points = handlePoints(selected, width, height, layer);
        var handle = document.createElement('button'); handle.type = 'button'; handle.className = 'an-resize-handle';
        handle.dataset.previewResize = chosen; handle.innerHTML = handleIcon('resize'); handle.setAttribute('aria-label', 'Vorschauelementgröße ziehen');
        if (selected.ovKey === 'name' || selected.resizeWidth) {
          handle.setAttribute('aria-label', selected.resizeWidth ? 'Elementgröße ziehen' : 'Textfeldbreite ziehen');
          handle.title = aspectLocked() ? 'Ziehen zum proportionalen Skalieren'
            : selected.resizeWidth ? 'Ziehen zum Ändern von Breite und Höhe' : 'Ziehen zum Ändern der Textfeldbreite';
        }
        handle.style.left = 'clamp(var(--an-handle-edge,22px),' + points.resize.x + '%,calc(100% - var(--an-handle-edge,22px)))';
        handle.style.top = 'clamp(var(--an-handle-edge,22px),' + points.resize.y + '%,calc(100% - var(--an-handle-edge,22px)))'; layer.appendChild(handle);
        /* Seitliche Griffe: Breite allein (nur Elemente, die Breite und Höhe getrennt führen). */
        if (selected.resizeWidth) {
          var edges = edgePoints(selected, width, height, layer);
          [['left', edges.left, 'linke'], ['right', edges.right, 'rechte']].forEach(function (side) {
            var grip = document.createElement('button'); grip.type = 'button'; grip.className = 'an-side-handle an-side-' + side[0];
            grip.dataset.previewWidth = side[0]; grip.innerHTML = handleIcon('side');
            grip.setAttribute('aria-label', 'Breite über den ' + side[2] + ' Rand ziehen');
            grip.title = 'Ziehen: nur die Breite ändern';
            grip.style.left = 'clamp(var(--an-handle-edge,22px),' + side[1].x + '%,calc(100% - var(--an-handle-edge,22px)))';
            grip.style.top = 'clamp(var(--an-handle-edge,22px),' + side[1].y + '%,calc(100% - var(--an-handle-edge,22px)))';
            layer.appendChild(grip);
          });
        }
        var turn = document.createElement('button'); turn.type = 'button'; turn.className = 'an-rotate-handle';
        turn.dataset.previewRotate = chosen; turn.innerHTML = handleIcon('rotate'); turn.setAttribute('aria-label', 'Vorschauelement frei drehen');
        turn.title = 'Ziehen zum Drehen';
        turn.style.left = 'clamp(var(--an-handle-edge,22px),' + points.rotate.x + '%,calc(100% - var(--an-handle-edge,22px)))';
        turn.style.top = 'clamp(var(--an-handle-edge,22px),' + points.rotate.y + '%,calc(100% - var(--an-handle-edge,22px)))'; layer.appendChild(turn);
        var grab = document.createElement('button'); grab.type = 'button'; grab.className = 'an-move-handle';
        grab.dataset.previewMove = chosen; grab.innerHTML = handleIcon('move'); grab.setAttribute('aria-label', 'Vorschauelement verschieben');
        grab.title = 'Ziehen zum Verschieben';
        grab.style.left = 'clamp(var(--an-handle-edge,22px),' + points.move.x + '%,calc(100% - var(--an-handle-edge,22px)))';
        grab.style.top = 'clamp(var(--an-handle-edge,22px),' + points.move.y + '%,calc(100% - var(--an-handle-edge,22px)))'; layer.appendChild(grab);
      }
      select.value = chosen;
      var isText = !!selected && (selected.ovKey === 'name' || selected.resizeWidth);
      var widthLabel = selected && selected.resizeWidth ? 'Elementbreite (%)' : 'Textfeldbreite (%)';
      textWidth.closest('label').querySelector('span').textContent = widthLabel;
      textWidth.setAttribute('aria-label', widthLabel);
      textWidth.closest('label').hidden = !isText; textWidth.disabled = !isText;
      if (isText) textWidth.value = Math.round(selected.widthPercent || 100);
      var hasHeight = !!selected && !!selected.resizeWidth;
      elementHeight.closest('label').hidden = !hasHeight; elementHeight.disabled = !hasHeight;
      if (hasHeight) elementHeight.value = Math.round(selected.heightPercent || 100);
      if (properties) properties.update(directProperties && selectedIds.size !== 1 ? null : selected);
      toolNodes.filter(function (node) { return node.matches('[data-preview-transform],[data-preview-nudge]'); }).forEach(function (button) { button.disabled = !selected; });
      if (typeof refreshExtras === 'function') refreshExtras();
    }
    function change(delta) {
      var entry = current(); if (!entry) return;
      options.change(entry, delta);
    }
    textWidth.onchange = function () {
      var entry = current();
      if (!entry || !(entry.ovKey === 'name' || entry.resizeWidth) || !textWidth.reportValidity()) return;
      if (options.begin) options.begin();
      change({ width: Number(textWidth.value) / (entry.widthPercent || 100) });
      if (options.end) options.end();
    };
    elementHeight.onchange = function () {
      var entry = current();
      if (!entry || !entry.resizeWidth || !elementHeight.reportValidity()) return;
      if (options.begin) options.begin();
      change({ height: Number(elementHeight.value) / (entry.heightPercent || 100) });
      if (options.end) options.end();
    };
    function ghostOff(entry) { return entry.group === 'plakat_article_overrides' ? 'off' : 'auto'; }
    function refreshExtras() {
      if (!extrasHost) return;
      var entry = current(), disabled = !entry;
      var imageEntry = !!entry && /^(img|ghost|dup|copy|customImg)$/.test(entry.ovKey);
      extraAll('.an-copy-tools,[data-x-copies]').forEach(function (row) {
        row.hidden = !!entry && !imageEntry;
      });
      extraAll('button,input').forEach(function (control) { control.disabled = disabled; });
      if (disabled) return;
      var ov = options.override(entry), fields = options.fields(ov, entry);
      var rot = fields ? Math.round(fields.obj[fields.rot] || 0) : 0;
      extra('[data-x-rot]').value = rot;
      extra('[data-x-rot-out]').textContent = rot + '°';
      var selectedAlpha = extra('[data-x-selected-alpha]');
      selectedAlpha.hidden = entry.ovKey !== 'copy' || !fields;
      if (!selectedAlpha.hidden) selectedAlpha.querySelector('input').value = Math.round((fields.obj.alpha == null ? 1 : fields.obj.alpha) * 100);
      var ghostOn = ov.ghostMode === 'on';
      var ghostButton = extra('[data-x-toggle=ghost]'), dupButton = extra('[data-x-toggle=dup]');
      ghostButton.setAttribute('aria-pressed', String(ghostOn)); dupButton.setAttribute('aria-pressed', String(!!ov.dupOn));
      ghostButton.classList.toggle('an-on', ghostOn); dupButton.classList.toggle('an-on', !!ov.dupOn);
      var hasImage = !!ov.customImg;
      extra('[data-x-image-remove]').hidden = !hasImage;
      extraAll('[data-x-row]').forEach(function (row) {
        row.hidden = row.dataset.xRow === 'ghost' ? !ghostOn : row.dataset.xRow === 'dup' ? !ov.dupOn : !hasImage;
      });
      extra('.an-sliders').hidden = !imageEntry || (!ghostOn && !ov.dupOn && !hasImage);
      var values = { ghostAlpha: Math.round((ov.ghostAlpha || .45) * 100), ghostScale: ov.ghostScale || 100, dupScale: ov.dupScale || 100,
        customImgAlpha: ov.customImgAlpha != null ? ov.customImgAlpha : 100 };
      extraAll('[data-x-prop]').forEach(function (input) { input.value = values[input.dataset.xProp]; });
      var chips = extra('[data-x-copies]');
      chips.replaceChildren();
      (ov.copies || []).forEach(function (copy, index) {
        var chip = document.createElement('span'); chip.className = 'an-chip';
        var label = document.createElement('button'); label.type = 'button'; label.dataset.xCopy = String(index);
        label.textContent = (copy.type === 'ghost' ? 'Ghost ' : 'Duplikat ') + (index + 1);
        label.setAttribute('aria-label', 'Kopie ' + (index + 1) + ' auswählen');
        var remove = document.createElement('button'); remove.type = 'button'; remove.dataset.xDelCopy = String(index);
        remove.textContent = '×'; remove.setAttribute('aria-label', 'Kopie ' + (index + 1) + ' löschen');
        chip.append(label, remove); chips.appendChild(chip);
      });
    }
    var sliding = false, pending = '';
    function mutate(entry, fn, quiet) {
      var id = options.mutate(entry, fn, quiet);
      if (id) pending = entry.id.split(':')[0] + ':' + id;
    }
    if (extrasHost) {
      controlsHost.addEventListener('click', function (event) {
        if (!extraNodes.includes(event.target) && !event.target.closest('[data-x-copies]')) return;
        var entry = current(), target = event.target.closest('button'); if (!entry || !target) return;
        if (target.dataset.xToggle) {
          var kind = target.dataset.xToggle;
          mutate(entry, function (ov) {
            if (kind === 'ghost') {
              if (ov.ghostMode === 'on') ov.ghostMode = ghostOff(entry);
              else { ov.ghostMode = 'on'; if (!ov.ghostDx && !ov.ghostDy) { ov.ghostDx = 80; ov.ghostDy = -60; } return 'ghost'; }
            } else {
              ov.dupOn = !ov.dupOn;
              if (ov.dupOn) { if (!ov.dupDx && !ov.dupDy) { ov.dupDx = -70; ov.dupDy = 50; } return 'dup'; }
            }
          });
        } else if (target.dataset.xAdd) {
          mutate(entry, function (ov) {
            var copy = options.newCopy(target.dataset.xAdd, ov.copies.length);
            if (entry.sourceCanvas) {
              var original = entry.ovKey === 'copy' ? ov.copies[entry.copyIdx].source : null;
              copy.source = { image: original ? original.image : entry.sourceCanvas.toDataURL('image/png'),
                x: entry.x, y: entry.y, w: entry.w, h: entry.h, rotation: entry.rotation };
            }
            ov.copies.push(copy);
            return 'copy-' + (ov.copies.length - 1);
          });
        } else if (target.dataset.xDelCopy != null) {
          mutate(entry, function (ov) { ov.copies.splice(Number(target.dataset.xDelCopy), 1); return 'img'; });
        } else if (target.dataset.xCopy != null) {
          chosen = entry.id.split(':')[0] + ':copy-' + target.dataset.xCopy; overlay();
        } else if (target.hasAttribute('data-x-image-remove')) {
          mutate(entry, function (ov) {
            ov.customImg = null; ov.customImgDx = 0; ov.customImgDy = 0; ov.customImgScale = 100; ov.customImgAlpha = 100; ov.customImgRot = 0; return 'img';
          });
        } else if (target.hasAttribute('data-x-rot-reset')) {
          mutate(entry, function (ov) { var f = options.fields(ov, entry); if (f) f.obj[f.rot] = 0; });
        } else if (target.dataset.xReset) {
          options.reset(entry, target.dataset.xReset);
        }
      }, { signal: controlEvents.signal });
      controlsHost.addEventListener('input', function (event) {
        if (!extraNodes.includes(event.target)) return;
        var entry = current(), input = event.target; if (!entry) return;
        var quiet = sliding; sliding = true;
        if (input.hasAttribute('data-x-rot')) {
          mutate(entry, function (ov) { var f = options.fields(ov, entry); if (f) f.obj[f.rot] = Number(input.value); }, quiet);
          extra('[data-x-rot-out]').textContent = input.value + '°';
        } else if (input.hasAttribute('data-x-alpha') && entry.ovKey === 'copy') {
          mutate(entry, function (ov) { var f = options.fields(ov, entry); if (f) f.obj.alpha = Number(input.value) / 100; }, quiet);
        } else if (input.dataset.xProp) {
          var key = input.dataset.xProp;
          mutate(entry, function (ov) { ov[key] = key === 'ghostAlpha' ? Number(input.value) / 100 : Number(input.value); }, quiet);
        }
      }, { signal: controlEvents.signal });
      controlsHost.addEventListener('change', function (event) {
        if (!extraNodes.includes(event.target)) return;
        var input = event.target; sliding = false;
        if (!input.hasAttribute('data-x-image') || !input.files || !input.files[0]) return;
        var entry = current(), file = input.files[0]; input.value = '';
        if (entry) { pending = entry.id.split(':')[0] + ':customImg'; options.addImage(entry, file); }
      }, { signal: controlEvents.signal });
    }
    select.onchange = function () {
      choose(select.value, false); overlay();
      var entry = current(); if (entry && options.select) options.select(entry);
    };
    controlsHost.addEventListener('click', function (event) {
      if (!toolNodes.includes(event.target)) return;
      var nudge = event.target.closest('[data-preview-nudge]');
      if (nudge && current()) {
        var step = nudge.dataset.previewNudge.split(',').map(Number);
        if (options.begin) options.begin();
        change({ dx: step[0], dy: step[1] }); if (options.end) options.end(); return;
      }
      var button = event.target.closest('[data-preview-transform]'); if (!button || !current()) return;
      if (options.begin) options.begin();
      var action = button.dataset.previewTransform;
      change(action === 'left' || action === 'right' ? { rotation: action === 'right' ? 15 : -15 }
        : { scale: action === 'larger' ? 1.1 : 1 / 1.1 });
      if (options.end) options.end();
    }, { signal: controlEvents.signal });
    stage.onkeydown = function (event) {
      if (layer.inert) return;
      var delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!delta || !current()) return;
      event.preventDefault(); if (options.begin) options.begin();
      change({ dx: delta[0] * (event.shiftKey ? 10 : 1), dy: delta[1] * (event.shiftKey ? 10 : 1) });
      if (options.end) options.end();
    };
    /* Ohne Mehrfachauswahlmodus scrollt Touch am Element; Bearbeitung startet nur an Griffen. */
    stage.onclick = function (event) {
      if (stage._langdruckMenu) { stage._langdruckMenu = false; return; }
      if (stage._pointerDone) {
        stage._pointerDone = false;
        if (event.detail !== 0) return;
      }
      var hit = event.target.closest('[data-preview-select]');
      if (hit) activate(hit.dataset.previewSelect, event);
    };
    function activate(id, event) {
      var zusammengesetzt = multiMode || event.ctrlKey || event.metaKey || event.shiftKey;
      var bewegt = stage._dragMoved;
      var neu = id !== chosen || options.multiSelect && !selectedIds.has(id);
      /* Touch wählt erst hier (pointerdown überspringt Touch); die Maus hat bereits über pointerdown gewählt. */
      if (neu || zusammengesetzt && !bewegt) {
        choose(id, zusammengesetzt && (multiMode || selectedIds.size !== 1 || !selectedIds.has(id)));
        overlaySoon();
      }
      else if (!bewegt && selectedIds.size > 1) { choose(id, false); overlaySoon(); }
      stage._dragMoved = false;
      var entry = current();
      if (entry && properties) properties.update(entry);
      if (entry && options.select) options.select(entry);
      /* Klick/Antippen aufs Element öffnet dessen Eigenschaften direkt (Mockup „Objekt-Zuordnung“);
         nach einem Ziehen und bei Mehrfachauswahl bleibt nur die Auswahl. */
      if ((directProperties || !zusammengesetzt && !bewegt) && selectedIds.size === 1 && entry && options.properties) {
        if (directProperties && selectionPanel) selectionPanel.element.open = false;
        options.properties(entry);
      }
    }
    stage.addEventListener('pointerup', function (event) {
      var id = stage._downSelect; stage._downSelect = null;
      if (!id || event.button !== 0) return;
      stage._pointerDone = true;
      activate(id, event);
    });
    /* Rechtsklick / Langdruck auf ein Element: Auswahl übernehmen und Werkzeugmenü öffnen. */
    stage.addEventListener('contextmenu', function (event) {
      var hit = event.target.closest('[data-preview-select]'); if (!hit || !menue) return;
      event.preventDefault();
      if (!selectedIds.has(hit.dataset.previewSelect)) { choose(hit.dataset.previewSelect, false); overlay(); }
      menue.open(event.clientX, event.clientY);
    });
    var langdruck = null, langdruckStart = null;
    stage.addEventListener('pointerdown', function (event) {
      if (event.button !== 0 || !menue || event.pointerType === 'mouse' || multiMode) return;
      var hit = event.target.closest('[data-preview-select]'); if (!hit) return;
      langdruckStart = { x: event.clientX, y: event.clientY, id: hit.dataset.previewSelect };
      clearTimeout(langdruck);
      langdruck = setTimeout(function () {
        if (!selectedIds.has(langdruckStart.id)) { choose(langdruckStart.id, false); overlay(); }
        menue.open(langdruckStart.x, langdruckStart.y);
        stage._langdruckMenu = true;
        if (navigator.vibrate) navigator.vibrate(15);
      }, 500);
    });
    ['pointerup', 'pointercancel', 'pointermove'].forEach(function (type) {
      stage.addEventListener(type, function (event) {
        if (!langdruck) return;
        if (type === 'pointermove' && Math.hypot(event.clientX - langdruckStart.x, event.clientY - langdruckStart.y) < 12) return;
        clearTimeout(langdruck); langdruck = null;
      }, { passive: true });
    });
    stage.onpointerdown = function (event) {
      stage._dragMoved = false;
      stage._downSelect = null; stage._pointerDone = false;
      var hit = event.target.closest('[data-preview-select],[data-preview-resize],[data-preview-rotate],[data-preview-move],[data-preview-width]');
      if (!hit || event.button !== 0) return;
      var hitId = hit.dataset.previewSelect || hit.dataset.previewResize || hit.dataset.previewRotate || hit.dataset.previewMove
        || (hit.dataset.previewWidth ? chosen : '');
      if (multiMode && event.pointerType === 'touch') event.preventDefault();
      if (options.multiSelect && (event.ctrlKey || event.metaKey || event.shiftKey || multiMode && !selectedIds.has(hitId))) {
        stage._downSelect = hitId;
        return;
      }
      if (event.pointerType === 'touch' && hit.hasAttribute('data-preview-select') && !multiMode
        && !(selectedIds.size > 1 && selectedIds.has(hitId))) return;
      if (event.pointerType === 'touch' && selectedIds.size > 1 && selectedIds.has(hitId)) event.preventDefault();
      /* Ziehen eines markierten Elements (oder seines Verschiebegriffs) bewegt die ganze Mehrfachauswahl. */
      var groupId = hit.dataset.previewSelect || hit.dataset.previewMove;
      var groupDrag = !!options.multiSelect && selectedIds.size > 1 && !!groupId && selectedIds.has(groupId);
      /* Maus: Das Loslassen (pointerup) löst die Aktion aus, denn der Overlay-Aufbau ersetzt den
         Button unterm Zeiger – ein click-Event käme dann bei normaler Klickdauer nicht mehr an. */
      if (hit.hasAttribute('data-preview-select')) stage._downSelect = hit.dataset.previewSelect;
      /* Auswahl und Zieh-Start laufen hier; der Overlay-Aufbau wird auf den nächsten Frame
         verschoben (overlaySoon), damit der Button unterm Zeiger mousedown/mouseup/click
         übersteht — sonst öffnet der Klick keine Eigenschaften. */
      if (groupDrag) chosen = groupId;
      else choose(hit.dataset.previewSelect || hit.dataset.previewResize || hit.dataset.previewRotate || hit.dataset.previewMove
        || (hit.dataset.previewWidth ? chosen : ''), false);
      overlaySoon();
      var entry = current(); if (!entry) return;
      if (options.select) options.select(entry);
      stage.focus({ preventScroll: true });
      var lastX = event.clientX, lastY = event.clientY, resizing = !!hit.dataset.previewResize, turning = !!hit.dataset.previewRotate;
      var sideWidth = hit.dataset.previewWidth === 'left' ? -1 : hit.dataset.previewWidth === 'right' ? 1 : 0;
      var startRect = stage.getBoundingClientRect();
      var centerX = startRect.left + (entry.x + entry.w / 2) / width * startRect.width, centerY = startRect.top + (entry.y + entry.h / 2) / height * startRect.height;
      var lastAngle = pointerAngle(centerX, centerY, event), began = false;
      function move(ev) {
        if (ev.pointerId !== event.pointerId) return;
        var rect = stage.getBoundingClientRect(), dx = (ev.clientX - lastX) / rect.width * width, dy = (ev.clientY - lastY) / rect.height * height;
        if (groupDrag) {
          var delta = constrainedMove(entries.filter(function (item) { return selectedIds.has(item.id); }), dx, dy, width, height);
          dx = delta.dx; dy = delta.dy;
        }
        if (!dx && !dy) return;
        if (!began) { began = true; stage._dragMoved = true; if (options.begin) options.begin(); }
        lastX = ev.clientX; lastY = ev.clientY;
        if (turning) {
          var angle = pointerAngle(centerX, centerY, ev), turn = normalizeTurn(angle - lastAngle);
          lastAngle = angle; if (!turn) return;
          change({ rotation: turn }); entry.rotation = normalizeTurn((entry.rotation || 0) + turn);
        } else if (sideWidth) {
          /* Breite allein: die gegenüberliegende Kante bleibt stehen. */
          var winkel = (entry.rotation || 0) * Math.PI / 180;
          var lokal = dx * Math.cos(winkel) + dy * Math.sin(winkel);
          var vorher = entry.widthPercent || 100;
          var nachher = Math.max(20, Math.min(200, vorher * (1 + sideWidth * lokal / entry.w)));
          var faktor = nachher / vorher;
          var halbeAenderung = entry.w * (faktor - 1) / 2;
          var shiftX = halbeAenderung * (sideWidth * Math.cos(winkel) - 1), shiftY = halbeAenderung * sideWidth * Math.sin(winkel);
          change({ width: faktor, dx: shiftX, dy: shiftY });
          entry.x += shiftX; entry.y += shiftY; entry.w *= faktor; entry.widthPercent = nachher;
        } else if (resizing) {
          if (entry.ovKey === 'name' || entry.resizeWidth) {
            var angleRad = (entry.rotation || 0) * Math.PI / 180;
            var localDx = dx * Math.cos(angleRad) + dy * Math.sin(angleRad);
            var localDy = dy * Math.cos(angleRad) - dx * Math.sin(angleRad);
            var previousWidth = entry.widthPercent || 100;
            var nextWidth = Math.max(20, Math.min(200, previousWidth * (1 + localDx / entry.w)));
            var widthFactor = nextWidth / previousWidth, delta = { width: widthFactor };
            if (entry.resizeWidth && !aspectLocked()) {
              var previousHeight = entry.heightPercent || 100;
              var nextHeight = Math.max(20, Math.min(200, previousHeight * (1 + localDy / entry.h)));
              delta.height = nextHeight / previousHeight;
              entry.h *= delta.height; entry.heightPercent = nextHeight;
            } else if (entry.resizeWidth && aspectLocked()) {
              var lockedHeight = entry.heightPercent || 100;
              var relativeX = localDx / entry.w, relativeY = localDy / entry.h;
              widthFactor = 1 + (Math.abs(relativeX) > Math.abs(relativeY) ? relativeX : relativeY);
              widthFactor = Math.max(20 / previousWidth, 20 / lockedHeight, Math.min(200 / previousWidth, 200 / lockedHeight, widthFactor));
              nextWidth = previousWidth * widthFactor; delta.width = widthFactor;
              delta.height = widthFactor;
              entry.h *= widthFactor; entry.heightPercent = (entry.heightPercent || 100) * widthFactor;
            }
            change(delta); entry.w *= widthFactor; entry.widthPercent = nextWidth;
          } else {
            var factor = Math.max(.5, Math.min(2, 1 + (dx / entry.w + dy / entry.h) / 2));
            change({ scale: factor }); entry.w *= factor; entry.h *= factor;
          }
        } else {
          var moved = groupDrag ? entries.filter(function (item) { return selectedIds.has(item.id); }) : [entry];
          moved.forEach(function (item) { options.change(item, { dx: dx, dy: dy }); item.x += dx; item.y += dy; });
        }
        overlay();
      }
      endDrag = function (ev) {
        if (ev && ev.pointerId !== event.pointerId) return;
        document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', endDrag); document.removeEventListener('pointercancel', endDrag); endDrag = null;
        if (options.end) options.end();
      };
      document.addEventListener('pointermove', move); document.addEventListener('pointerup', endDrag); document.addEventListener('pointercancel', endDrag);
    };
    return {
      update: function (canvas, elements, logicalWidth, logicalHeight) {
        var nextScope = options.selectionScope ? options.selectionScope() : selectionScope;
        if (nextScope !== selectionScope) {
          selectionScope = nextScope;
          selectedIds.clear(); chosen = ''; multiMode = false;
          if (options.selectionMode) options.selectionMode(false);
        }
        width = logicalWidth; height = logicalHeight; entries = elements;
        selectedIds.forEach(function (id) { if (!entries.some(function (entry) { return entry.id === id && !entry.hidden; })) selectedIds.delete(id); });
        if (pending && elements.some(function (entry) { return entry.id === pending; })) {
          chosen = pending; selectedIds.clear(); selectedIds.add(chosen); pending = '';
        }
        if (options.selectedId && elements.some(function (entry) { return entry.id === options.selectedId; })) {
          chosen = options.selectedId; selectedIds.clear(); selectedIds.add(chosen); options.selectedId = '';
        }
        if (!entries.some(function (entry) { return entry.id === chosen && !entry.hidden; })) {
          var wantedItem = typeof options.itemId === 'function' ? options.itemId() : options.itemId;
          var candidates = entries.filter(function (entry) { return !entry.hidden && (!wantedItem || entry.itemId === wantedItem); });
          var first = candidates.find(function (entry) { return entry.type === 'image' || entry.ovKey === 'img'; }) || candidates[0];
          chosen = first && (!options.toolsHost || options.selectFirst) ? first.id : '';
        }
        var selectedEntry = entries.find(function (entry) { return entry.id === chosen; });
        var elementPanel = directProperties && propertyRoot.querySelector('[data-workspace-panel=elements]');
        if (selectedEntry && options.select && (!elementPanel || !elementPanel.hidden)) options.select(selectedEntry);
        if (canvas.isConnected) {
          var displayed = document.createElement('canvas'); displayed.width = canvas.width; displayed.height = canvas.height;
          displayed.getContext('2d').drawImage(canvas, 0, 0); canvas = displayed;
        }
        canvas._offerElements = elements; canvas._offerWidth = logicalWidth;
        var previous = stage.querySelector('canvas'); if (previous) previous.remove();
        stage.prepend(canvas); stage.style.aspectRatio = width + ' / ' + height; stage.style.setProperty('--an-ratio', width / height);
        select.replaceChildren();
        if (options.toolsHost) {
          var placeholder = document.createElement('option'); placeholder.value = ''; placeholder.textContent = 'Element auswählen …';
          select.appendChild(placeholder);
        }
        entries.forEach(function (entry) { var option = document.createElement('option'); option.value = entry.id; option.textContent = entry.label; select.appendChild(option); });
        overlay();
      },
      setMultiMode: setMultiMode,
      clearSelection: function () { chosen = ''; selectedIds.clear(); overlay(); },
      isMultiMode: function () { return multiMode; },
      removal: removal,
      destroy: function () { controlEvents.abort(); if (propertyRoot && propertyRoot._previewRemoval === removal) delete propertyRoot._previewRemoval; if (endDrag) endDrag(); if (selectionPanel) selectionPanel.destroy(); if (visibilityPanel) visibilityPanel.destroy(); if (properties) properties.destroy(); }
    };
  }
  return { mount: mount, propertyFields: propertyFields, mountSelection: mountSelection, mountVisibility: mountVisibility, mountContextMenu: mountContextMenu, alignmentMoves: alignmentMoves, constrainedMove: constrainedMove,
    handleIcon: handleIcon, handlePoints: handlePoints, edgePoints: edgePoints, sizeHandles: sizeHandles, pointerAngle: pointerAngle, normalizeTurn: normalizeTurn };
})();
