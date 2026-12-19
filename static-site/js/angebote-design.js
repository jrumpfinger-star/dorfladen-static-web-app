window.AngeboteDesign = (function () {
  'use strict';
  var M = window.AngeboteModel;
  var controlId = 0;
  var choicePaint = new WeakMap();
  var choiceState = new WeakMap(), previewDialog = null;
  var sourceFields = new WeakMap();
  // Eigenschaftsgruppen eines Objekts verhalten sich als Akkordeon: nur die gewählte Gruppe bleibt offen.
  if (!window.__anGroupAccordion) {
    window.__anGroupAccordion = true;
    var topLevel = function (host, node) { var outer = node.parentElement && node.parentElement.closest('details'); return !outer || !host.contains(outer); };
    document.addEventListener('toggle', function (event) {
      var opened = event.target;
      if (!opened || opened.tagName !== 'DETAILS' || !opened.open) return;
      var host = opened.closest('.an-object-inline');
      if (!host || !topLevel(host, opened)) return;
      host.querySelectorAll('details[open]').forEach(function (other) {
        if (other !== opened && topLevel(host, other)) other.open = false;
      });
    }, true);
  }
  function inventoryFields(root, kind) {
    return Array.from(root.querySelectorAll('input,select,textarea')).flatMap(function (control) {
      var style = control.dataset.style, config = control.dataset.cmsConfig, id = control.id;
      var gradient = control.classList.contains('cfg-tpl-grad-toggle') ? control.dataset.kind + '.' + control.dataset.key : '';
      var key = id || (style ? 'style.' + style + (control.type === 'radio' ? '=' + control.value : '') : config ? 'cms.' + config
        : gradient ? 'gradient.' + gradient : control.hasAttribute('data-preset-name') ? 'ui.preset.name'
          : control.hasAttribute('data-preset-select') ? 'ui.preset.selected' : '');
      if (!key) return [];
      var panel = control.closest('[data-workspace-panel],[data-designer-panel]'), dataKey = '';
      var templateColor = /^cfg-tpl-(plakat|flyer)-(.+)$/.exec(id), weekColor = /^hcfg-wpTpl-(home|flyer)-(.+)$/.exec(id);
      if (gradient) dataKey = 'design_config.tplColors[' + control.dataset.kind + ':template].' + control.dataset.key + '_grad';
      else if (templateColor) dataKey = 'design_config.tplColors[' + templateColor[1] + ':template].' + templateColor[2];
      else if (weekColor) dataKey = 'hp_design_config.wpTplColors[' + weekColor[1] + ':template].' + weekColor[2];
      else if (id.startsWith('hpang-')) dataKey = 'design.homepage.' + id.slice(6);
      else if (id.startsWith('hcfg-')) dataKey = 'hp_design_config.' + id.slice(5);
      else if (/^cfg-(plakat|flyer)-/.test(id)) dataKey = 'design_config.' + id.slice(4).replace('-', '_');
      else if (id.startsWith('cfg-')) dataKey = 'design_config.' + id.slice(4);
      else if (style) dataKey = 'design.' + kind + '.' + (/^(family|variant)$/.test(style) ? 'template' : style);
      if (/^cfg-lp-/.test(id)) dataKey = 'UI only · preview';
      var label = control.closest('label')?.textContent.trim().replace(/\s+/g,' ') || control.getAttribute('aria-label') || '';
      return [{ key:key, dataKey:dataKey, source:id ? 'DOM#' + id : gradient ? '[data-kind=' + control.dataset.kind + '][data-key=' + control.dataset.key + ']'
        : style ? '[data-style=' + style + ']' : key,
        label:label, type:control.type || 'select', tab:panel ? root.querySelector('[aria-controls="' + (panel.closest('[data-workspace-panel]') || panel).id + '"]')?.textContent : '',
        objectDialog:M.propertyGroup(style || config || id || '') || '', hidden:!!control.closest('[hidden]') }];
    });
  }
  function captureFields(root, kind) {
    if (!sourceFields.has(root)) sourceFields.set(root, { kind:kind, count:root.querySelectorAll('input,select,textarea').length, fields:inventoryFields(root, kind) });
  }
  function fieldInventory(root) {
    var source = sourceFields.get(root) || { kind:root.dataset.designer, fields:[] }, after = inventoryFields(root, source.kind);
    var present = new Set(after.map(function (field) { return field.key; }));
    return { kind:source.kind, controlCountBefore:source.count, controlCountAfter:root.querySelectorAll('input,select,textarea').length, before:source.fields, after:after,
      missing:source.fields.filter(function (field) { return !present.has(field.key); }).map(function (field) { return field.key; }) };
  }
  var elementLabels = { image: 'Produktbild', logo: 'Dorfladen-Logo', shape: 'Grafikfläche', text: 'Eigener Text',
    brand: 'Marke', title: 'Überschrift', period: 'Zeitraum', footer: 'Fußzeile', name: 'Artikelname',
    description: 'Beschreibung', pack: 'Gebinde', price: 'Preis', old_price: 'Stattpreis',
    discount: 'Ersparnismarker', deposit: 'Pfand', base: 'Literpreis' };
  var modes = [['paper', 'A4 / PDF'], ['cards', 'Handy / Kiosk'], ['scale-large', 'Waage · 800 × 462']];
  var markerTypes = [['starburst', 'Stern (Zacken)'], ['badge', 'Kreis'], ['pill', 'Kapsel'], ['flag', 'Fahne'],
    ['hexburst', 'Sechszack'], ['diamond', 'Raute'], ['shield', 'Schild'], ['ribbon', 'Band'], ['explosion', 'Explosion'], ['heart', 'Herz']];
  var markerPalettes = [['harmonie', 'Harmonie Grün'], ['classic-red', 'Klassisch Rot'], ['warm-copper', 'Warmes Kupfer'],
    ['berry-purple', 'Beere Violett'], ['ocean-blue', 'Ozean Blau'], ['sunset-orange', 'Sonnenuntergang Orange'],
    ['fresh-lime', 'Frische Limette'], ['deep-rose', 'Dunkle Rose'], ['midnight-gold', 'Mitternacht Gold'], ['arctic-teal', 'Arktis Türkis']];
  var definitions = [
    ['template', 'Vorlage als Startpunkt', M.templateOptions],
    ['density', 'Artikel je Vorlagenseite', [['4', '4 · großzügig'], ['6', '6 · kompakt']]],
    ['font', 'Schrift', M.fonts],
    ['price_shape', 'Preis-Hintergrundform', [['rect', 'Rechteck'], ['round', 'Abgerundet'], ['ellipse', 'Oval'],
      ['pill', 'Kapsel'], ['circle', 'Kreis'], ['banner', 'Fahne'], ['star', 'Stern'], ['hexagon', 'Sechseck'],
      ['diamond', 'Raute'], ['ticket', 'Ticket'], ['explosion', 'Zacken'], ['trapez', 'Trapez']]],
    ['color', 'Angebots-/Preisfarbe', 'color'], ['background', 'Flyer-Hintergrund', 'color'],
    ['title_color', 'Markenfarbe', 'color'], ['text_color', 'Textfarbe', 'color'],
    ['card_background', 'Karten-Hintergrund', 'color'], ['price_background', 'Preis-Hintergrund', 'color'],
    ['price_outline_color', 'Preisschild · Konturfarbe', 'color'],
    ['old_price_color', 'Preisschild · Stattpreisfarbe', 'color'],
    ['price_strike_color', 'Preisschild · Durchstreichungsfarbe', 'color'],
    ['name_size', 'Artikelname · Schriftgröße', 'number', 14, 100],
    ['price_size', 'Preis · Schriftgröße', 'number', 14, 100],
    ['details_size', 'Gebinde / Pfand / Literpreis · Schriftgröße', 'number', 14, 100],
    ['image_rotation', 'Produktbild · Drehung in Grad', 'number', -180, 180],
    ['image_scale', 'Produktbild · Größe in Prozent', 'number', 20, 200],
    ['marker_type', 'Ersparnis-Marker Typ', markerTypes],
    ['marker_palette', 'Ersparnis-Farbwelt', markerPalettes],
    ['marker_scale', 'Ersparnis-Marker Größe %', 'number', 80, 180],
    ['old_price_size', 'Stattpreis · Größe %', 'number', 60, 160],
    ['old_price_font', 'Stattpreis · Schrift', M.fonts],
    ['old_price_strike', 'Stattpreis · Durchstreich-Stil', [['single', 'Einfach durchgestrichen'], ['double', 'Doppelt durchgestrichen'], ['none', 'Ohne Durchstreichung']]]
  ].concat([
    ['price_preset', 'Preisschild-Farbvorlage', [['', 'Manuell'], ['classic-red-rect', 'Classic Rot'],
      ['green-rounded', 'Naturgrün'], ['dark-pill', 'Dark Elegance'], ['gold-banner', 'Gold Banner'],
      ['blue-circle', 'Ocean Badge'], ['orange-star', 'Sunrise Stern'], ['purple-hexagon', 'Berry Hexagon'],
      ['teal-ticket', 'Teal Coupon'], ['rose-diamond', 'Rosé Diamant'], ['copper-explosion', 'Copper Burst'],
      ['price-image', 'Rot/Gelb']]],
    ['decoration.price_radius', 'Preisschild · Eckenradius', 'number', 0, 40],
    ['decoration.price_skew', 'Preisschild · Neigung %', 'number', 0, 30],
    ['decoration.price_scale', 'Preisschild · Größe %', 'number', 50, 150],
    ['decoration.show_leaf', 'Blatt-Deko anzeigen', 'checkbox'],
    ['decoration.leaf_size', 'Blatt-Größe', 'number', 16, 50],
    ['decoration.leaf_color', 'Blatt-/Taschenfarbe', 'color'],
    ['decoration.show_bag', 'Einkaufstasche anzeigen', 'checkbox'],
    ['decoration.show_texture', 'Papiertextur anzeigen', 'checkbox'],
    ['decoration.border_width', 'Rahmen · Breite', 'number', 0, 20],
    ['decoration.border_color', 'Rahmen · Farbe', 'color'],
    ['decoration.card_border_width', 'Kartenrahmen · Breite', 'number', 0, 20],
    ['decoration.card_border_color', 'Kartenrahmen · Farbe', 'color'],
    ['decoration.details_color', 'Details · Farbe', 'color'],
    ['decoration.footer_color', 'Fußzeile / Zeitraum · Farbe', 'color'],
    ['decoration.vorrat_color', 'Vorratshinweis · Farbe', 'color'],
    ['decoration.background_gradient', 'Flyer-Hintergrund · Verlauf', 'checkbox'],
    ['decoration.background_color2', 'Flyer-Hintergrund · zweite Farbe', 'color'],
    ['decoration.background_direction', 'Flyer-Hintergrund · Richtung', [['to bottom', 'Nach unten'], ['to right', 'Nach rechts'], ['to bottom right', 'Diagonal'], ['135deg', '135°']]],
    ['decoration.background_pct', 'Flyer-Hintergrund · Farbstopp %', 'number', 10, 90],
    ['decoration.image_background', 'Bildhintergrund · Farbe', 'color'],
    ['decoration.image_gradient', 'Bildhintergrund · Verlauf', 'checkbox'],
    ['decoration.image_color2', 'Bildhintergrund · zweite Farbe', 'color'],
    ['decoration.image_direction', 'Bildhintergrund · Richtung', [['to bottom', 'Nach unten'], ['to right', 'Nach rechts'], ['to bottom right', 'Diagonal'], ['135deg', '135°']]],
    ['decoration.image_pct', 'Bildhintergrund · Farbstopp %', 'number', 10, 90],
    ['decoration.image_width_pct', 'Bildbreite %', 'number', 20, 80],
    ['decoration.image_dx', 'Bildposition · rechts/links', 'number', -1000, 1000],
    ['decoration.image_dy', 'Bildposition · unten/oben', 'number', -1500, 1500],
    ['decoration.price_dx', 'Preisposition · rechts/links', 'number', -1000, 1000],
    ['decoration.price_dy', 'Preisposition · unten/oben', 'number', -1500, 1500]
  ]);
  [
    ['header_background', 'Kopffläche'], ['header_accent', 'Kopf-Akzent'],
    ['date_color', 'Datum'], ['divider_color', 'Trennlinie'],
    ['price_bar_background', 'Preisleiste'], ['price_bar_border', 'Preisleistenkontur'], ['tag_background', 'Preisschild-Bildfläche']
  ].forEach(function (entry) { definitions.push(['decoration.' + entry[0], entry[1], 'color']); });
  function styleGlyph(id) {
    var icons = {
      minimal: '<path d="M4 5h36M4 13h36M4 21h36" fill="none" stroke="currentColor"/>',
      modern: '<rect x="3" y="2" width="38" height="7" rx="2"/><path d="M6 14h32M6 22h32" fill="none" stroke="currentColor" stroke-width="2"/>',
      organic: '<rect x="3" y="2" width="38" height="7" rx="4"/><rect x="3" y="12" width="17" height="15" rx="7"/><rect x="24" y="12" width="17" height="15" rx="7"/>',
      poster: '<rect x="3" y="2" width="38" height="10"/><rect x="3" y="16" width="17" height="11"/><rect x="24" y="16" width="17" height="11"/>',
      magazine: '<rect x="2" y="1" width="40" height="6"/><path d="M3 11h17v9H3zm21 0h17v9H24zM3 24h17v3H3zm21 0h17v3H24z"/>',
      half: '<rect x="3" y="3" width="17" height="20" rx="2"/><path d="M25 5h15m-15 6h15m-15 6h12M3 27h37" fill="none" stroke="currentColor" stroke-width="2"/>',
      tag: '<rect x="8" y="2" width="15" height="23" rx="4"/><path d="m19 11 22-3 2 13-22 3z"/>'
    };
    return icons[id] || '<rect x="3" y="2" width="38" height="5"/><rect x="3" y="10" width="17" height="17" rx="'
      + (id === 'square' ? 0 : 3) + '"/><rect x="24" y="10" width="17" height="17" rx="' + (id === 'square' ? 0 : 3) + '"/>';
  }
  function familyControls(layout, global, cmsKind) {
    var families = global ? M.styleFamilies.slice(2, 8) : M.styleFamilies;
    var group = ++controlId;
    return '<fieldset class="an-choice-group an-style-families"><legend>Aufbau / Stil <small>'
      + families.length + ' Familien</small></legend><div class="an-family-grid">'
      + families.map(function (entry) {
        return '<div class="an-family-option"><label class="an-family"><input type="radio" name="an-family-' + group
          + '" ' + (cmsKind ? 'data-cms-kind="' + cmsKind + '" data-cms-family="' + entry[0] + '"' : 'data-style="family"')
          + ' value="' + entry[0] + '"' + (M.familyOf(layout.template) === entry[0] ? ' checked' : '')
          + '><span><svg viewBox="0 0 44 30" aria-hidden="true" fill="currentColor">'
          + styleGlyph(entry[0])
          + '</svg><strong>' + entry[1] + '</strong></span></label><button type="button" class="an-family-zoom" data-template-enlarge="'
          + (M.familyOf(layout.template) === entry[0] && layout.template ? layout.template : entry[2]) + '"' + (cmsKind ? ' data-cms-kind="' + cmsKind + '"' : '')
          + ' aria-label="' + entry[1] + ' vergrößern" title="' + entry[1] + ' vergrößern">'
          + '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="6"/>'
          + '<path d="m15 15 6 6M7 10h6m-3-3v6"/></svg><span>Vergrößern</span></button></div>';
      }).join('') + '</div><label class="an-field an-style-variant"' + (M.familyOf(layout.template) !== 'magazine' ? ' hidden' : '')
      + '><span>Magazin-Bildfläche</span><select ' + (cmsKind ? 'data-cms-kind="' + cmsKind + '" data-cms-variant="' + cmsKind + '"' : 'data-style="variant"')
      + ' aria-label="Magazin-Bildfläche"><option value="standard">Standard</option>'
      + '<option value="xl"' + (layout.template === 'modern-mag-xl' ? ' selected' : '') + '>Großbild</option></select></label>'
      + '</fieldset>';
  }
  function familyZooms(host, template) {
    host.querySelectorAll('.an-family-option').forEach(function (option) {
      var input = option.querySelector('input'), button = option.querySelector('.an-family-zoom');
      var family = M.styleFamilies.find(function (entry) { return entry[0] === input.value; });
      if (family && button) button.dataset.templateEnlarge = M.familyOf(template) === family[0] && template ? template : family[2];
    });
  }
  function paletteButtons(state, cmsKind) {
    return '<div class="an-palette-grid">' + M.palettes.map(function (palette) {
      return '<button type="button" class="an-palette" ' + (cmsKind ? 'data-cms-kind="' + cmsKind + '" data-cms-palette="' : 'data-offer-palette="')
        + palette.id + '" aria-pressed="' + (state.id === palette.id)
        + '"><span class="an-palette-swatches" aria-hidden="true">'
        + ['header','accent','card'].map(function (key) { return '<i style="background:' + palette.colors[key] + '"></i>'; }).join('')
        + '</span><span>' + palette.label + '</span></button>';
    }).join('') + '</div><p class="an-palette-state" role="status" data-palette-state>' + M.esc(state.label)
      + '</p><p class="an-palette-hint">Stilwechsel behält die Farben. Palettenwechsel behält den Aufbau.</p>';
  }
  function paletteControls(layout) {
    return '<fieldset class="an-choice-group an-palette-group"><legend>Farbpalette</legend>'
      + paletteButtons(M.paletteState(layout)) + '</fieldset>';
  }
  async function applyPalette(layout, id) {
    var palette = M.palettes.find(function (entry) { return entry.id === id; });
    if (!palette) return false;
    if (M.paletteState(layout).custom && !(await M.dialog('Eigene Farben ersetzen?',
      'Die eigenen Farben dieses Ausgabeziels durch „' + palette.label + '“ ersetzen? Aufbau, Größen und andere Ausgabeziele bleiben unverändert.',
      'Palette anwenden'))) return false;
    var values = M.paletteColors(palette);
    if (M.priceImage(layout)) ['color','price_background','price_outline_color','old_price_color','price_strike_color',
      'decoration.price_bar_background','decoration.price_bar_border'].forEach(function (key) { delete values[key]; });
    M.assignColors(layout, values);
    return true;
  }
  var cmsPaletteRenderer;
  var cmsPaletteRoles = { bgColor: 'bg', titleColor: 'title', tagColor: 'accent', cardBg: 'card',
    cardBorder: 'border', textColor: 'text', detailsColor: 'muted', imgBg: 'image',
    headerBg: 'header', headerAccent: 'accent', dateColor: 'muted', dividerColor: 'border',
    priceBarBg: 'price', priceBarBorder: 'border', stattColor: 'muted', footerColor: 'footer',
    vorratColor: 'card', priceTextColor: 'priceText', bgColor_c2: 'header', imgBg_c2: 'card', detailsTextColor: 'muted' };
  function cmsPaletteValues(colors, config, kind) {
    var values = {};
    Object.keys(cmsPaletteRoles).forEach(function (key) { values[key] = colors[cmsPaletteRoles[key]]; });
    if (config && config[kind + '_tagShape'] === 'price-image')
      ['priceBarBg', 'priceBarBorder', 'priceTextColor', 'stattColor'].forEach(function (key) { delete values[key]; });
    return values;
  }
  function applyCmsPaletteValues(config, kind, values) {
    if (kind !== 'plakat' && kind !== 'flyer') throw M.problem('Unbekannter CMS-Designbereich.');
    var aliases = { bgColor: 'decoBgColor', titleColor: 'decoTitleColor', footerColor: 'decoFooterColor',
      textColor: 'nameColor', vorratColor: 'vorratColor', priceBarBg: 'priceStripColor',
      priceBarBorder: 'priceOutlineColor', priceTextColor: 'priceImageColor', stattColor: 'priceOldColor' };
    var priceImage = (config[kind + '_tagShape'] || config.tagShape) === 'price-image';
    var key = kind + ':' + (config[kind + 'Template'] || 'classic-red');
    var previous = config.tplColors || {}, entry = Object.assign({}, previous[key] || previous[config[kind + 'Template']] || {});
    Object.keys(cmsPaletteRoles).forEach(function (role) {
      if (values[role] == null || priceImage && /^(priceBarBg|priceBarBorder|priceTextColor|stattColor)$/.test(role)) return;
      entry[role] = values[role];
      if (aliases[role]) config[kind + '_' + aliases[role]] = values[role];
    });
    config.tplColors = Object.assign({}, previous, { [key]: entry });
    return config;
  }
  function cmsEffectiveColors(config, kind) {
    var R = window.WochenangeboteRenderer;
    if (!cmsPaletteRenderer) cmsPaletteRenderer = R.create({ cfgGet: function () { return R.CFG_DEFAULTS; } });
    var section = cmsPaletteRenderer.cfgForKind(config, kind), theme = cmsPaletteRenderer.getOfferTheme(kind, section);
    return Object.assign({}, cmsPaletteRenderer.getTplColors(config[kind + 'Template'] || 'classic-red', config, kind), {
      bgColor: theme.bgColor, titleColor: theme.titleColor, headerBg: theme.headerBg || theme.bgColor,
      headerAccent: theme.headerAccent || theme.tagColor, dateColor: theme.dateColor,
      dividerColor: theme.dividerColor || theme.cardBorder, footerColor: theme.footerColor,
      priceBarBg: section.priceStripColor, priceBarBorder: section.priceOutlineColor,
      priceTextColor: section.priceImageColor, stattColor: section.priceOldColor, vorratColor: theme.vorratColor,
      textColor: section.nameColor, detailsTextColor: section.detailsColor || section.nameColor
    });
  }
  function paletteMatch(value, map, defaults) {
    var keys = Object.keys(map(M.palettes[0].colors));
    function equal(candidate) { return keys.every(function (key) { return value[key] === candidate[key]; }); }
    var match = M.palettes.find(function (entry) { return equal(map(entry.colors)); });
    if (match) return { id: match.id, label: match.label, custom: false };
    var legacy = (defaults || []).some(equal);
    return { id: '', label: legacy ? 'Bestandspalette · exakte Werte' : 'Eigene Farben / Verläufe', custom: !legacy };
  }
  function cmsPaletteState(config, kind) {
    var defaults = M.cmsTemplateOptions.map(function (entry) {
      var cfg = M.clone(window.WochenangeboteRenderer.CFG_DEFAULTS); cfg[kind + 'Template'] = entry[0];
      return cmsEffectiveColors(cfg, kind);
    });
    return paletteMatch(cmsEffectiveColors(config, kind), function (colors) { return cmsPaletteValues(colors, config, kind); }, defaults);
  }
  function palettePicker(host, options) {
    if (host._palettePicker) { host._palettePicker.refresh(); return host._palettePicker; }
    host.classList.add('an-palette-group');
    function state() {
      return paletteMatch(options.read(), options.map, options.defaults);
    }
    function refresh() {
      var current = state();
      if (!host.querySelector('[data-offer-palette]')) host.innerHTML = paletteButtons(current);
      host.querySelectorAll('[data-offer-palette]').forEach(function (button) { button.setAttribute('aria-pressed', String(current.id === button.dataset.offerPalette)); });
      host.querySelector('[data-palette-state]').textContent = current.label;
    }
    host.addEventListener('click', async function (event) {
      var button = event.target.closest('[data-offer-palette]');
      if (!button) return;
      event.stopPropagation();
      var palette = M.palettes.find(function (entry) { return entry.id === button.dataset.offerPalette; });
      if (state().custom && !(await M.dialog('Eigene Farben ersetzen?', 'Die eigenen Farben dieses Bereichs durch „'
        + palette.label + '“ ersetzen? Andere Bereiche und der Aufbau bleiben unverändert.', 'Palette anwenden'))) return;
      options.write(options.map(palette.colors)); refresh();
      if (options.changed) options.changed();
    });
    host._palettePicker = { refresh: refresh }; refresh(); return host._palettePicker;
  }
  function controls(layout) {
    if (layout.cms) {
      var cfg = layout.cms.config;
      var shapeLabels = [['rect', 'Rechteck'], ['rounded', 'Abgerundet'], ['circle', 'Kreis'], ['pill', 'Kapsel'], ['banner', 'Banner'], ['star', 'Stern'],
        ['hexagon', 'Sechseck'], ['diamond', 'Raute'], ['ticket', 'Ticket'], ['explosion', 'Zacken'], ['trapez', 'Trapez'],
        ['price-image', 'Preisbild · Rot/Gelb']];
      function select(key, title, text, options) {
        return '<label class="an-field"><span>' + text + '</span><select aria-label="' + title + ' · ' + text + '" data-cms-config="' + key + '">'
          + options.map(function (option) { return '<option value="' + option[0] + '"' + (cfg[key] === option[0] ? ' selected' : '') + '>' + option[1] + '</option>'; }).join('')
          + '</select></label>';
      }
      function weightSelect(key, title, text, fallback) {
        var current = String(cfg[key] != null ? cfg[key] : fallback);
        return '<label class="an-field"><span>' + text + '</span><select aria-label="' + title + ' · ' + text + '" data-cms-config="' + key + '">'
          + [['400', 'Normal'], ['600', 'Halbfett'], ['700', 'Fett'], ['900', 'Extrafett']].map(function (option) {
            return '<option value="' + option[0] + '"' + (current === option[0] ? ' selected' : '') + '>' + option[1] + '</option>'; }).join('')
          + '</select></label>';
      }
      function number(key, text, min, max) {
        return '<label class="an-field"><span>' + text + '</span><input type="number" data-cms-config="' + key + '" min="' + min + '" max="' + max + '" value="' + cfg[key] + '"></label>';
      }
      return '<div data-side-panel="design">'
        + ['plakat', 'flyer'].map(function (kind) {
          var label = kind === 'plakat' ? 'Sammelflyer / Kachel' : 'Einzelflyer / Waage';
          return '<fieldset class="an-compact-group" data-cms-section="' + kind + '"><legend>' + label + '</legend>'
            + '<div class="an-legacy-template" hidden>' + select(kind + 'Template', label, 'Originalvorlage', M.cmsTemplateOptions) + '</div>'
            + familyControls({ template: cfg[kind + 'Template'] }, true, kind)
            + '<fieldset class="an-choice-group an-palette-group"><legend>Farbpalette</legend>'
            + paletteButtons(cmsPaletteState(cfg, kind), kind) + '</fieldset><div class="an-fields">'
            + select(kind + '_tagPreset', label + ' · Preisschild', 'Vorlage', definitions.find(function (def) { return def[0] === 'price_preset'; })[2])
            + select(kind + '_tagShape', label + ' · Preisschild', 'Form', shapeLabels)
            + select(kind + '_nameFont', label, 'Bezeichnung · Schrift', M.fonts.map(function (font) { return [font, font]; }))
            + number(kind + '_nameSize', 'Bezeichnung · Größe (0 = Vorlage)', 0, 100)
            + weightSelect(kind + '_nameWeight', label, 'Bezeichnung · Schriftstärke', '900')
            + weightSelect(kind + '_detailsWeight', label, 'Zusatztext · Schriftstärke', '600')
            + [['decoBgColor', 'Hintergrund'], ['decoTitleColor', 'Überschrift'], ['nameColor', 'Bezeichnung · Farbe'],
              ['priceImageColor', 'Preisfarbe'], ['priceOutlineColor', 'Konturfarbe'],
              ['priceStripColor', 'Hintergrund / Stattpreis-Streifen'], ['priceOldColor', 'Stattpreisfarbe'],
              ['priceStrikeColor', 'Durchstreichungsfarbe']].map(function (field) {
              return '<label class="an-field"><span>' + field[1] + '</span><input type="color" aria-label="' + label + ' · ' + field[1] + '" data-cms-config="' + kind + '_' + field[0] + '" value="' + M.esc(cfg[kind + '_' + field[0]]) + '"></label>';
            }).join('') + '</div></fieldset>';
        }).join('')
        + '<fieldset class="an-compact-group"><legend>Größen</legend><div class="an-fields an-fields-3">'
        + number('priceFontPlakat', 'Preisgröße Sammelflyer', 14, 100) + number('priceFontFlyer', 'Preisgröße Einzelflyer', 14, 160)
        + number('imgRotation', 'Bilddrehung', -180, 180) + number('plakat_imgScale', 'Bildgröße Sammelflyer %', 20, 200)
        + number('flyer_imgScale', 'Bildgröße Einzelflyer %', 20, 200) + '</div></fieldset></div>'
        + '<fieldset class="an-compact-group" data-side-panel="marker"><legend>Ersparnis-Marker</legend><div class="an-fields">'
        + select('savingsMarkerType', 'Ersparnis-Marker', 'Typ', markerTypes) + select('savingsPalette', 'Ersparnis-Marker', 'Farbwelt', markerPalettes)
        + number('savingsScalePlakat', 'Markergröße Plakat %', 80, 180) + number('savingsScaleFlyer', 'Markergröße Einzelflyer %', 80, 180)
        + '</div></fieldset>';
    }
    var id = ++controlId;
    function choices(key, title, options) {
      var isTemplate = key === 'template';
      return '<fieldset class="an-choice-group' + (key === 'density' ? ' an-density-choice' : '') + '"><legend>' + title + '</legend>'
        + (isTemplate ? '<details class="an-template-picker"><summary><span class="an-template-current" data-current-template="' + M.esc(layout.template) + '"></span><span><strong data-template-label>'
          + M.esc(M.templateStyle(layout.template).label) + '</strong><small>' + options.length + ' Vorlagen</small></span></summary>' : '')
        + '<div class="an-choices' + (isTemplate ? ' an-template-gallery' : '') + '">'
        + options.map(function (option) {
          return (isTemplate ? '<div class="an-choice-option">' : '') + '<label class="an-choice"><input type="radio" name="an-' + key + '-' + id + '" data-style="' + key
            + '" value="' + option[0] + '"' + (String(layout[key]) === option[0] ? ' checked' : '') + '>'
            + '<span class="an-choice-body">' + (key === 'template' ? '<span class="an-choice-picture" data-template-preview="' + option[0] + '"></span>' : '')
            + '<strong>' + option[1] + '</strong><span class="an-choice-active">✓ Aktiv</span></span></label>'
            + (isTemplate ? '<button type="button" class="an-template-enlarge" data-template-enlarge="' + option[0]
              + '" aria-label="' + M.esc(option[1]) + ' vergrößern">Vergrößern</button></div>' : '');
        }).join('') + '</div>' + (isTemplate ? '</details>' : '') + '</fieldset>';
    }
    function fields(advanced) {
      var defs = definitions.filter(function (def) {
        var extra = def[0].indexOf('decoration.') === 0 || def[0] === 'price_preset' || def[0].indexOf('old_price_') === 0;
        var marker = def[0].indexOf('marker_') === 0;
        return def[0] !== 'template' && def[0] !== 'density'
          && (advanced === 'extra' ? extra : !extra && (advanced === true ? def[2] === 'number' || marker : def[2] === 'number' === advanced && !marker));
      });
      var order = ['marker_type', 'marker_palette', 'marker_scale', 'name_size', 'price_size', 'details_size', 'image_rotation', 'image_scale'];
      if (advanced === true) defs.sort(function (a, b) {
        var i = order.indexOf(a[0]), j = order.indexOf(b[0]);
        return (i < 0 ? 99 : i) - (j < 0 ? 99 : j);
      });
      var out = [], lastSection = '';
      var extraSections = { price_preset: 'Preisschild', 'decoration.price_radius': 'Preisschild', 'decoration.price_skew': 'Preisschild', 'decoration.price_scale': 'Preisschild', 'decoration.price_dx': 'Preisschild', 'decoration.price_dy': 'Preisschild', old_price_size: 'Preisschild', old_price_font: 'Preisschild', old_price_strike: 'Preisschild', 'decoration.show_leaf': 'Deko', 'decoration.leaf_size': 'Deko', 'decoration.show_bag': 'Deko', 'decoration.show_texture': 'Deko', 'decoration.border_width': 'Deko', 'decoration.card_border_width': 'Deko', 'decoration.leaf_color': 'Deko-Farben', 'decoration.border_color': 'Deko-Farben', 'decoration.card_border_color': 'Deko-Farben', 'decoration.details_color': 'Deko-Farben', 'decoration.footer_color': 'Deko-Farben', 'decoration.vorrat_color': 'Deko-Farben', 'decoration.background_gradient': 'Hintergründe', 'decoration.background_color2': 'Hintergründe', 'decoration.background_direction': 'Hintergründe', 'decoration.background_pct': 'Hintergründe', 'decoration.image_background': 'Hintergründe', 'decoration.image_gradient': 'Hintergründe', 'decoration.image_color2': 'Hintergründe', 'decoration.image_direction': 'Hintergründe', 'decoration.image_pct': 'Hintergründe', 'decoration.image_width_pct': 'Hintergründe', 'decoration.image_dx': 'Hintergründe', 'decoration.image_dy': 'Hintergründe' };
      function sectionIndex(def0) { var s = extraSections[def0]; return s === 'Preisschild' ? 0 : s === 'Deko' ? 1 : s === 'Deko-Farben' ? 2 : 3; }
      if (advanced === 'extra') defs.sort(function (a, b) { return sectionIndex(a[0]) - sectionIndex(b[0]); });
      defs.forEach(function (def) {
        var section = advanced === true ? (def[0].indexOf('marker_') === 0 ? 'Ersparnis-Marker' : 'Größen')
          : advanced === 'extra' ? (extraSections[def[0]] || '') : '';
        if (section && section !== lastSection) { out.push({ heading: section }); lastSection = section; }
        out.push({ html: row(def) });
      });
      for (var i = 0; i < out.length; i++) {
        if (out[i].heading && (!out[i + 1] || out[i + 1].heading)) { out.splice(i, 1); i--; }
      }
      return '<div class="an-fields">' + out.map(function (part) {
        return part.heading ? '<h3 class="an-settings-heading">' + part.heading + '</h3>' : part.html;
      }).join('') + '</div>';
    }
    function row(def) {
        var decorationKey = def[0].split('.')[1];
        var value = def[0] === 'price_preset' ? (M.priceImage(layout) ? 'price-image' : layout.price_preset === 'manual' ? '' : layout.price_preset || '')
          : decorationKey ? Object.assign({}, M.decorationDefaults, layout.decoration)[decorationKey]
          : layout[def[0]] == null ? M.theme[def[0]] : layout[def[0]];
        if (value == null && def[0] === 'old_price_size') value = 100;
        if (value == null && def[0] === 'old_price_font') value = layout.font || 'Arial';
        if (value == null && def[0] === 'old_price_strike') value = 'single';
        var imageColor = ['price_outline_color', 'old_price_color', 'price_strike_color'].indexOf(def[0]) >= 0;
        var html = '<label class="an-field"' + (imageColor ? ' data-price-image-color' : '')
          + '><span' + (def[0] === 'price_background' ? ' data-price-background-label' : '') + '>'
          + (def[0] === 'price_background' && M.priceImage(layout) ? 'Stattpreis-Streifen' : def[1]) + '</span>';
        if (Array.isArray(def[2])) {
          html += '<select aria-label="' + M.esc(def[1]) + '" data-style="' + def[0] + '">' + def[2].map(function (option) {
            var key = Array.isArray(option) ? option[0] : option, label = Array.isArray(option) ? option[1] : option;
            return '<option value="' + M.esc(key) + '"' + (String(value) === key ? ' selected' : '') + '>' + M.esc(label) + '</option>';
          }).join('') + '</select>';
        } else if (def[2] === 'number') {
          var unit = /%|Prozent/i.test(def[1]) ? ' %' : /Grad/.test(def[1]) ? '\u00b0' : /px|Breite|Radius|Größe/i.test(def[1]) ? ' px' : '';
          html += '<input data-style="' + def[0] + '" type="range" min="' + def[3] + '" max="' + def[4] + '" value="' + M.esc(value) + '" aria-label="' + M.esc(def[1]) + '">'
            + '<output data-style-value="' + def[0] + '" data-unit="' + unit + '">' + M.esc(value) + unit + '</output>';
        } else {
          html += '<input data-style="' + def[0] + '" type="' + def[2] + '" value="' + M.esc(value) + '"'
            + (def[2] === 'checkbox' && value ? ' checked' : '') + '>';
        }
        return html + '</label>';
    }
    return '<div data-side-panel="design">' + familyControls(layout)
      + '<div class="an-legacy-template" hidden>' + choices('template', 'Originalvorlagen', M.templateOptions) + '</div>'
      + choices('density', '2 · Artikel pro Seite', [['4', '4 · großzügig'], ['6', '6 · kompakt']])
      + paletteControls(layout) + '<h3 class="an-settings-heading">Eigene Farben und Schrift</h3>' + fields(false)
      + '<details class="an-fine"><summary>Feinabstimmung · Größen und Drehung</summary>' + fields(true) + '</details>'
      + '<details class="an-fine an-more-design"><summary>Weitere Gestaltung · Dekoration, Farben und Preisschild</summary>' + fields('extra') + '</details></div>';
  }
  async function previewChoices(host, layout, kind) {
    if (!choiceState.has(host)) {
      function open(event) {
        var button = event.target.closest('[data-template-enlarge]');
        if (event.type === 'dblclick' && !button) {
          var choice = event.target.closest('.an-choice-option');
          button = choice && choice.querySelector('[data-template-enlarge]');
        }
        if (!button) return;
        event.preventDefault(); event.stopPropagation();
        var state = choiceState.get(host);
        enlarge(state.layout, state.kind, button.dataset.templateEnlarge, button).catch(M.error);
      }
      host.addEventListener('click', open); host.addEventListener('dblclick', open);
    }
    choiceState.set(host, { layout: M.clone(layout), kind: kind });
    if (layout.cms) {
      var cfg = layout.cms.config;
      host.querySelectorAll('[data-cms-family]').forEach(function (input) {
        input.checked = input.value === M.familyOf(cfg[input.dataset.cmsKind + 'Template']);
      });
      host.querySelectorAll('.an-style-families').forEach(function (group) {
        var input = group.querySelector('[data-cms-family]');
        if (input) familyZooms(group, cfg[input.dataset.cmsKind + 'Template']);
      });
      host.querySelectorAll('[data-cms-variant]').forEach(function (select) {
        var template = cfg[select.dataset.cmsKind + 'Template'];
        select.closest('.an-style-variant').hidden = M.familyOf(template) !== 'magazine';
        select.value = template === 'modern-mag-xl' ? 'xl' : 'standard';
      });
      host.querySelectorAll('[data-cms-palette]').forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.dataset.cmsPalette === cmsPaletteState(cfg, button.dataset.cmsKind).id));
      });
      return;
    }
    host.querySelectorAll('[data-style=family]').forEach(function (input) { input.checked = input.value === M.familyOf(layout.template); });
    familyZooms(host, layout.template);
    host.querySelectorAll('.an-style-variant').forEach(function (field) { field.hidden = M.familyOf(layout.template) !== 'magazine'; });
    host.querySelectorAll('[data-style=variant]').forEach(function (select) { select.value = layout.template === 'modern-mag-xl' ? 'xl' : 'standard'; });
    host.querySelectorAll('.an-family-enlarge').forEach(function (button) { button.dataset.templateEnlarge = layout.template; });
    var palette = M.paletteState(layout);
    host.querySelectorAll('[data-offer-palette]').forEach(function (button) { button.setAttribute('aria-pressed', String(button.dataset.offerPalette === palette.id)); });
    host.querySelectorAll('[data-palette-state]').forEach(function (node) { node.textContent = palette.label; });
    var ticket = (choicePaint.get(host) || 0) + 1; choicePaint.set(host, ticket);
    host.querySelectorAll('[data-price-image-color]').forEach(function (field) { field.hidden = false; });
    host.querySelectorAll('[data-price-background-label]').forEach(function (label) {
      label.textContent = M.priceImage(layout) ? 'Stattpreis-Streifen' : host.closest('[data-designer]') ? 'Schildfläche' : 'Preis-Hintergrund';
    });
    host.querySelectorAll('[data-style]').forEach(function (control) {
      var key = control.dataset.style, decorationKey = key.split('.')[1];
      var value = decorationKey ? Object.assign({}, M.decorationDefaults, layout.decoration)[decorationKey] : layout[key];
      if (key === 'price_preset' && value === 'manual') value = '';
      if (value == null) return;
      if (control.type === 'radio') control.checked = control.value === String(value);
      else if (control.type === 'checkbox') control.checked = value;
      else control.value = value;
    });
    refreshPricePanel(host);
    var current = host.querySelector('[data-current-template]'), label = host.querySelector('[data-template-label]');
    if (current) current.dataset.currentTemplate = layout.template;
    if (label) label.textContent = M.templateStyle(layout.template).label;
    var targets = Array.from(host.querySelectorAll('[data-template-preview], [data-current-template]'));
    await Promise.all(targets.map(async function (target) {
      var style = M.clone(layout), id = target.dataset.templatePreview || target.dataset.currentTemplate;
      if (id !== layout.template) M.useTemplate(style, id);
      var result = await M.render(sample(style, kind), 0, .25);
      result.canvas.setAttribute('aria-label', 'Stilvorschau ' + M.templateStyle(style.template).label);
      if (target.isConnected && choicePaint.get(host) === ticket) target.replaceChildren(result.canvas);
    }));
  }
  async function enlarge(layout, kind, id, opener) {
    if (previewDialog) previewDialog();
    var style = M.clone(layout);
    if (style.cms) style.cms.config[(opener.dataset.cmsKind || 'plakat') + 'Template'] = id;
    else if (id !== style.template) M.useTemplate(style, id);
    var dlg = document.createElement('dialog'); dlg.className = 'an-viewer';
    dlg.setAttribute('aria-label', 'Vorlagenvorschau · ' + M.templateStyle(id).label);
    dlg.innerHTML = '<div class="an-viewer-shell"><div class="an-viewer-tools"><strong></strong><button type="button" data-template-close>Schließen</button></div>'
      + '<div class="an-viewer-tools"><button type="button" data-template-minus aria-label="Vorschau verkleinern">−</button><button type="button" data-template-fit>Einpassen</button>'
      + '<button type="button" data-template-actual>100 %</button><button type="button" data-template-plus aria-label="Vorschau vergrößern">+</button><output aria-live="polite"></output></div>'
      + '<div class="an-viewer-scroll" tabindex="0" aria-label="Vergrößerte Vorlage, verschiebbar"><p role="status">Vorschau wird geladen …</p><div class="an-viewer-page"></div></div></div>';
    dlg.querySelector('strong').textContent = M.templateStyle(id).label + ' · Beispielvorschau';
    var scroller = dlg.querySelector('.an-viewer-scroll'), page = dlg.querySelector('.an-viewer-page');
    var canvas = null, zoom = null, closed = false, previousOverflow = document.documentElement.style.overflow;
    function fit() {
      if (!canvas) return;
      var factor = zoom == null ? Math.min(1, Math.max(100, scroller.clientWidth - 4) / M.W) : zoom;
      page.style.width = M.W * factor + 'px'; page.style.height = M.H * factor + 'px';
      canvas.style.width = M.W + 'px'; canvas.style.height = M.H + 'px'; canvas.style.transform = 'scale(' + factor + ')';
      dlg.querySelector('output').textContent = Math.round(factor * 100) + ' %';
    }
    var observer = new ResizeObserver(fit);
    function close() {
      if (closed) return; closed = true; observer.disconnect();
      dlg.close(); dlg.remove(); document.documentElement.style.overflow = previousOverflow;
      previewDialog = null; if (opener.isConnected) opener.focus();
    }
    dlg.addEventListener('close', close);
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    dlg.addEventListener('click', function (e) {
      if (e.target.closest('[data-template-close]')) { close(); return; }
      if (e.target.closest('[data-template-fit]')) { zoom = null; scroller.scrollLeft = 0; scroller.scrollTop = 0; }
      if (e.target.closest('[data-template-actual]')) zoom = 1;
      if (e.target.closest('[data-template-plus],[data-template-minus]')) {
        var current = zoom == null ? Math.min(1, Math.max(100, scroller.clientWidth - 4) / M.W) : zoom;
        zoom = Math.max(.25, Math.min(3, current + (e.target.closest('[data-template-plus]') ? .25 : -.25)));
      }
      fit();
    });
    document.body.appendChild(dlg); document.documentElement.style.overflow = 'hidden';
    dlg.showModal(); observer.observe(scroller); previewDialog = close;
    try {
      var data = sample(style, kind);
      var rendered = style.cms && opener.dataset.cmsKind === 'flyer'
        ? await M.renderTarget(data, 'single', data.items[0].id, 2) : await M.render(data, 0, 2);
      if (closed) return;
      if (rendered.errors.length) throw M.problem(rendered.errors[0]);
      canvas = rendered.canvas; canvas.setAttribute('aria-label', 'Große Stilvorschau ' + M.templateStyle(id).label);
      scroller.querySelector('[role=status]').remove(); page.replaceChildren(canvas); fit();
    } catch (error) { close(); throw error; }
  }
  function previewTabs(mode, attribute) {
    return '<nav class="an-tabs an-preview-tabs" aria-label="Ausgabevorschau">' + modes.map(function (option) {
      return '<button type="button" ' + attribute + '="' + option[0] + '" aria-pressed="' + (mode === option[0]) + '">' + option[1] + '</button>';
    }).join('') + '</nav>';
  }
  function selectPreview(host, mode, attribute) {
    host.querySelectorAll('[' + attribute + ']').forEach(function (button) { button.setAttribute('aria-pressed', String(button.getAttribute(attribute) === mode)); });
  }
  async function outputPreview(data, mode, page) {
    if (mode === 'cards') return null;
    if (mode === 'paper') return (await M.render(data, page || 0, 1)).canvas;
    return (await M.scaleImages(data, 'single', { w: 1600, h: mode === 'scale-large' ? 924 : 560 }))[0];
  }
  function cards(data) {
    return '<div class="an-customer an-card-preview"><div class="an-customer-grid" style="grid-template-columns:1fr!important">'
      + data.items.map(function (item) { return M.cardHTML(data, item); }).join('') + '</div></div>';
  }
  function change(layout, target) {
    var key = target.dataset.style;
    if (!key || !definitions.some(function (d) { return d[0] === key; }) && !['family', 'variant'].includes(key)) return false;
    if (key === 'family' || key === 'variant' || key === 'template') {
      var id = key === 'family' ? M.styleFamilies.find(function (family) { return family[0] === target.value; })[2]
        : key === 'variant' ? (target.value === 'xl' ? 'modern-mag-xl' : 'modern-magazine') : target.value;
      M.useStyle(layout, id);
    } else if (key === 'price_preset') {
      if (!target.value) { layout.price_preset = 'manual'; return true; }
      var preset = window.WochenangeboteRenderer.TAG_PRESETS[target.value];
      if (!preset) return false;
      layout.price_preset = target.value;
      layout.price_shape = preset.tagShape === 'price-image' ? 'rect' : preset.tagShape === 'rounded' ? 'round' : preset.tagShape;
      layout.price_background = target.value === 'price-image' ? '#fff000' : preset.tagColor;
      layout.color = target.value === 'price-image' ? preset.tagColor : '#ffffff';
      layout.decoration = Object.assign({}, layout.decoration, { price_radius: preset.tagRadius,
        price_bar_background: layout.price_background, price_bar_border: layout.price_outline_color });
    } else if (key.indexOf('decoration.') === 0) {
      layout.decoration = Object.assign({}, layout.decoration);
      layout.decoration[key.split('.')[1]] = target.type === 'checkbox' ? target.checked : target.type === 'number' || target.type === 'range' ? Number(target.value) : target.value;
    } else {
      layout[key] = target.type === 'number' || target.type === 'range' || key === 'density' ? Number(target.value) : target.value;
      if (key === 'price_shape') layout.price_preset = 'manual';
      if (key === 'color' && !layout.price_preset) layout.price_preset = 'manual';
    }
    var aliases = { price_background: 'price_bar_background', price_outline_color: 'price_bar_border' };
    if (aliases[key]) {
      layout.decoration = Object.assign({}, layout.decoration);
      layout.decoration[aliases[key]] = layout[key];
    }
    var out = target.closest('label') && target.closest('label').querySelector('output[data-style-value="' + key + '"]');
    if (out) out.textContent = target.value + (out.dataset.unit || '');
    return true;
  }
  function sample(layout, kind, products, count, includeDescription) {
    var d = M.blank(kind, layout); d.title = kind === 'drinks' ? 'Getränkeangebote · Designvorschau' : 'Wochenangebote · Designvorschau';
    for (var n = 0; n < (count || layout.density); n++) {
      var it = M.item(); Object.assign(it, { name: (kind === 'drinks' ? 'Getränk' : 'Artikel') + ' – Beispiel ' + (n + 1),
        price_cents: 1249, old_price_cents: 1499, units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310,
        description: includeDescription ? 'Beispiel-Zusatztext' : '' });
      if (products && products.length) {
        var id = it.id; Object.assign(it, M.clone(products[n % products.length])); it.id = id; it.layout_key = '';
        if (includeDescription && !it.description) it.description = 'Beispiel-Zusatztext';
      }
      d.items.push(it);
    }
    M.applyTemplate(d);
    return d;
  }
  function synchronizeTiles(layout) {
    if (!layout.adjustments) return;
    var shared = {}, localProperties = {};
    Object.keys(layout.adjustments).forEach(function (key) {
      var slot = /^(sheet|card|single|scale):([0-5]):(.+)$/.exec(key);
      if (!slot) shared[key] = M.clone(layout.adjustments[key]);
      else if (slot[2] !== '0' && Number(slot[2]) < layout.density) {
        var local = {};
        ['font_size', 'fill', 'shape'].forEach(function (property) {
          if (layout.adjustments[key][property] != null) local[property] = layout.adjustments[key][property];
        });
        if (Object.keys(local).length) localProperties[key] = local;
      }
    });
    Object.keys(layout.adjustments).forEach(function (key) {
      var slot = /^(sheet|card|single|scale):0:(.+)$/.exec(key);
      if (!slot) return;
      for (var n = 0; n < layout.density; n++) {
        var target = slot[1] + ':' + n + ':' + slot[2];
        var value = M.clone(layout.adjustments[key]);
        if (n !== 0) ['font_size', 'fill', 'shape'].forEach(function (property) { delete value[property]; });
        Object.assign(value, localProperties[target] || {});
        shared[target] = value;
      }
    });
    Object.keys(localProperties).forEach(function (key) {
      if (!shared[key]) shared[key] = { dx: 0, dy: 0, scale: 1, rotation: 0 };
      Object.assign(shared[key], localProperties[key]);
    });
    layout.adjustments = shared;
  }
  function historyShortcut(event, undo, redo) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented
      || event.target.closest('input,textarea,select') || event.target.isContentEditable) return;
    var key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    if (key === 'y' || event.shiftKey) redo(); else undo();
  }
  function history(read, restore) {
    var current = M.clone(read()), past = [], future = [], grouped = false, recorded = false, toolbar = null, transaction = null;
    function update() {
      if (!toolbar) return;
      toolbar.querySelector('[data-design-history=undo]').disabled = !past.length;
      toolbar.querySelector('[data-design-history=redo]').disabled = !future.length;
      refreshColorValues(toolbar.closest('[data-designer]'));
    }
    function record() {
      if (transaction) return;
      var value = M.clone(read());
      if (JSON.stringify(value) === JSON.stringify(current)) return;
      if (!grouped || !recorded) { past.push(current); if (past.length > 30) past.shift(); }
      current = value; future = []; recorded = true; update();
    }
    function travel(source, destination) {
      if (transaction) return;
      if (!source.length) return;
      grouped = false; recorded = false;
      destination.push(M.clone(read()));
      current = source.pop(); restore(M.clone(current)); current = M.clone(read()); update();
    }
    var api = {
      record: record,
      transaction: function (commit) {
        if (typeof commit !== 'boolean') {
          record();
          transaction = M.clone(read());
          return;
        }
        var before = transaction;
        if (!before) return;
        if (!commit) restore(M.clone(before));
        transaction = null;
        if (commit) record();
        update();
      },
      begin: function () { grouped = true; recorded = false; },
      end: function () { grouped = false; recorded = false; },
      reset: function () { current = M.clone(read()); past = []; future = []; grouped = false; update(); },
      undo: function () { travel(past, future); },
      redo: function () { travel(future, past); },
      bind: function (host, root) {
        toolbar = document.createElement('div'); toolbar.className = 'an-actions an-design-history';
        toolbar.setAttribute('role', 'group'); toolbar.setAttribute('aria-label', 'Gestaltungsschritte');
        toolbar.innerHTML = '<button type="button" data-design-history="undo">Rückgängig</button><button type="button" data-design-history="redo">Wiederholen</button>';
        host.querySelectorAll('.an-design-history').forEach(function (node) { node.remove(); });
        host.prepend(toolbar);
        toolbar.querySelector('[data-design-history=undo]').onclick = api.undo;
        toolbar.querySelector('[data-design-history=redo]').onclick = api.redo;
        root.onkeydown = function (event) { historyShortcut(event, api.undo, api.redo); };
        update();
        compactActions(host);
        if (root.dataset.designer && !/^(week-|homepage-global$)/.test(root.dataset.designer)) objectProperties(root, { history: api, style: function () { if (root._designerSheetRest) root._designerSheetRest('expanded'); if (root._designerUi) root._designerUi.select(root.dataset.designerNavigation === 'objects' ? 'look' : 0); } });
      }
    };
    return api;
  }
  function syncRemoveButton(host, action) {
    if (!host) return;
    var button = host.querySelector(':scope>[data-object-remove]');
    if (!button && action) {
      button = document.createElement('button'); button.type = 'button'; button.className = 'an-object-remove';
      button.dataset.objectRemove = '';
      button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M19 6v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M10 10v7M14 10v7"/></svg>';
      host.appendChild(button);
    }
    if (!button) return;
    button.hidden = !action; button.onclick = action ? action.run : null;
    if (action) { button.title = action.label; button.setAttribute('aria-label', action.label); }
  }
      function objectProperties(root, options) {
        if (root._objectProperties) { root._objectProperties.refresh(); return root._objectProperties; }
        var groups = { text: [], price: [], image: [], shape: [] }, labels = { text: 'Schrift', price: 'Preisschild', image: 'Bild', shape: 'Grafikfläche', old: 'Stattpreis', marker: 'Ersparnismarker' };
        function baseGroup(group) { return group === 'old' || group === 'marker' ? 'price' : group; }
        var active = null, panel = null, positions = [], openerNode = null;
        var mobilePositions = [], panelHome = null, mobileTool = 'size', mobileRanges = new WeakMap(),
          mobileInlineStyles = new WeakMap(), scaleTransaction = false;
        var currentLabel = '', desktopOpen = 'object', suspended = null;
        var directInspector = root.dataset.designerNavigation === 'objects' || !!options.contextual;
        var phoneMedia = window.matchMedia('(max-width:639px)');
        function desktopProperties() {
          return root.classList.contains('an-desktop-design')
            || directInspector;
        }
        /* Kompakte Eigenschaften (Werkzeugleiste unten, ein Bereich zur Zeit) gelten auf dem Telefon und in Angebotseditor/Designer auch auf dem Desktop. */
        function compact() {
          return phoneMedia.matches || root.dataset.actionNavigation === 'objects' || root.dataset.designerNavigation === 'objects' || root.dataset.designerSheet === 'true';
        }
        var propertyTools = [
          ['position', 'Position', 'M4 12h16M12 4v16M7 7l10 10M17 7 7 17'],
          ['size', 'Größe', 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 4l5 5M20 20l-5-5'],
          ['font', 'Schrift', 'M4 5h16M12 5v15M8 20h8'],
          ['color', 'Farbe', 'M12 3C10 6 5 11 5 15a7 7 0 0 0 14 0c0-4-5-9-7-12Z'],
          ['style', 'Stil', 'M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v6H4zM13 14h7v6h-7z'],
          ['more', 'Mehr', 'M5 12h.01M12 12h.01M19 12h.01']
        ];
        function restoreMobileFields() {
          if (panel) panel.querySelectorAll('.an-object-color-swatches').forEach(function (palette) { palette.remove(); });
          mobilePositions.forEach(function (entry) { entry[0].replaceWith(entry[1]); });
          mobilePositions = [];
          if (panel) panel.querySelectorAll('[data-desktop-property]').forEach(function (section) { section.remove(); });
        }
        function toolFor(control) {
          var key = [control.dataset.style, control.dataset.cmsConfig, control.dataset.cmsOverride, control.id]
            .filter(Boolean).join(' ').replace(/[_\-.]/g, ' ');
          var label = control.closest('label');
          var description = (label && label.textContent || '') + ' ' + key;
          if (control.dataset.previewObjectProperty === 'font_size') return 'font';
          if (/position|drehung|rotation|breite|höhe|hoehe/i.test(description)
            || /(?:^|\s)(?:x|y|left|top|width|height)(?:\s|$)/i.test(key)) return 'position';
          if (control.type === 'color') return 'color';
          if (/font|weight/i.test(key) && control.tagName === 'SELECT') return 'font';
          if (/(?:font|weight|name[_-]?size|price[_-]?size|details[_-]?size|old[_-]?price[_-]?size)/i.test(key)
            && /^(number|range)$/.test(control.type)) return 'font';
          if (/size|scale|priceFont/i.test(key) && /^(number|range)$/.test(control.type)) return 'more';
          return 'more';
        }
        function geometryControl(control) {
          var key = control.dataset.style || control.dataset.cmsConfig || control.dataset.cmsOverride || control.id || '';
          return /scale|(?:Dx|Dy|Rot)$/i.test(key)
            || /(?:^|[-_])(?:x|y|left|top|rotation)$|(?:img|name|price)(?:Width|Height)(?:Pct)?$/i.test(key);
        }
        function geometryTools() {
          var properties = root._previewProperties;
          var host = properties && properties.tools;
          var target = panel.querySelector('.an-preview-geometry-actions');
          if (!host || !target) return;
          host.querySelectorAll(':scope>.an-element-actions,.an-quick-nudge,:scope>.an-aspect-row,:scope>.an-element-dimensions').forEach(function (actions) {
            if (actions.classList.contains('an-element-actions')
              && !actions.querySelector('[data-transform],[data-preview-transform],[data-preview-nudge]')) return;
            var marker = document.createComment('object-geometry-actions');
            actions.replaceWith(marker); mobilePositions.push([marker, actions]); target.appendChild(actions);
          });
          var lock = root.querySelector('#an-aspect-lock');
          if (lock && !target.contains(lock)) {
            var lockMarker = document.createComment('object-aspect-lock');
            lock.replaceWith(lockMarker); mobilePositions.push([lockMarker, lock]); target.appendChild(lock);
          }
        }
        function finishScale(commit) {
          if (!scaleTransaction) return;
          scaleTransaction = false;
          if (options.end) options.end(commit);
        }
        function objectScaleField() {
          var properties = root._previewProperties, selected = properties && properties.selected();
          var actualScale = selected && Number.isFinite(selected.scalePercent) && panel.contains(properties.element);
          var info = !actualScale && options.objectScale && options.objectScale();
          var field = panel.querySelector('[data-object-scale-field]');
          if (!info) { if (field) field.remove(); return null; }
          if (!field) {
            field = document.createElement('label');
            field.className = 'an-object-scale-field';
            field.dataset.objectScaleField = '';
            field.innerHTML = '<span>Objektgröße <output>100 %</output></span><input type="range" min="40" max="180" step="1" data-object-scale aria-label="Objektgröße in Prozent">';
            var range = field.querySelector('[data-object-scale]');
            function beginScale() {
              if (!scaleTransaction) {
                scaleTransaction = true;
                if (options.begin) options.begin();
              }
            }
            range.addEventListener('pointerdown', beginScale);
            range.addEventListener('keydown', beginScale);
            range.addEventListener('input', function () {
              beginScale();
              field.querySelector('output').value = range.value + ' %';
              field.querySelector('output').textContent = range.value + ' %';
              if (options.setObjectScale) options.setObjectScale(Number(range.value));
            });
            range.addEventListener('change', function () { finishScale(true); });
            range.addEventListener('pointerup', function () { finishScale(true); });
            range.addEventListener('pointercancel', function () { finishScale(false); });
            panel.querySelector('.an-object-quick-fields').prepend(field);
          }
          var range = field.querySelector('[data-object-scale]');
          if (document.activeElement !== range) range.value = String(info.value);
          field.querySelector('output').value = range.value + ' %';
          field.querySelector('output').textContent = range.value + ' %';
          return field;
        }
        function syncMobileRanges() {
          if (!active) return;
          active.querySelectorAll('input[type=number]').forEach(function (control) {
            var range = mobileRanges.get(control);
            if (range) range.value = control.value;
          });
          active.querySelectorAll('.an-object-color-swatches').forEach(function (palette) {
            var control = palette.previousElementSibling.querySelector('input[type=color]');
            palette.querySelectorAll('button').forEach(function (button) {
              button.setAttribute('aria-pressed', String(control.value.toLowerCase() === button.dataset.objectColor));
            });
          });
        }
        function addMobileRange(field, control) {
          if (control.type !== 'number' || mobileRanges.has(control)) return;
          var slider = document.createElement('span'); slider.className = 'an-object-mobile-range';
          var range = document.createElement('input'); range.type = 'range'; range.dataset.objectRange = '';
          range.min = control.min; range.max = control.max; range.step = control.step || '1'; range.value = control.value;
          range.setAttribute('aria-label', (control.getAttribute('aria-label') || field.textContent.trim()) + ' · Regler');
          ['input', 'change'].forEach(function (type) {
            range.addEventListener(type, function (event) {
              event.stopPropagation();
              control.value = range.value;
              control.dispatchEvent(new Event(type, { bubbles: true }));
            });
          });
          slider.appendChild(range); field.appendChild(slider); field.classList.add('an-object-range-field');
          mobileRanges.set(control, range);
        }
        function addMobileColors(field, control) {
          var palette = document.createElement('div'); palette.className = 'an-object-color-swatches';
          palette.setAttribute('role', 'group'); palette.setAttribute('aria-label', 'Schnellfarben');
          [['#195b43', 'Grün'], ['#a51d2d', 'Rot'], ['#1e3a8a', 'Blau'], ['#ea580c', 'Orange'],
            ['#111827', 'Schwarz'], ['#ffffff', 'Weiß'], ['#fff000', 'Gelb'], ['#f4f1ea', 'Creme']].forEach(function (color) {
            var button = document.createElement('button'); button.type = 'button'; button.dataset.objectColor = color[0];
            button.setAttribute('aria-label', color[1]); button.style.setProperty('--object-color', color[0]);
            button.onclick = function () {
              control.value = color[0];
              control.dispatchEvent(new Event('input', { bubbles: true }));
              control.dispatchEvent(new Event('change', { bubbles: true }));
            };
            palette.appendChild(button);
          });
          field.after(palette);
        }
        function syncObjectOverflow() {
          if (!panel) return;
          var content = panel.querySelector(mobileTool === 'more' ? '.an-object-all-fields' : '.an-object-quick-fields');
          var hint = panel.querySelector('.an-object-scroll-hint');
          var overflow = panel.classList.contains('an-object-mobile') && content && !content.hidden
            && content.scrollHeight > content.clientHeight + 1
            && content.scrollTop + content.clientHeight < content.scrollHeight - 2;
          if (hint) hint.hidden = !overflow;
        }
        function syncMobilePropertySizes(enabled) {
          if (!panel) return;
          function setInlineStyle(element, property, value) {
            var original = mobileInlineStyles.get(element);
            if (enabled) {
              if (!original) { original = {}; mobileInlineStyles.set(element, original); }
              if (!Object.prototype.hasOwnProperty.call(original, property))
                original[property] = [element.style.getPropertyValue(property), element.style.getPropertyPriority(property)];
              element.style.setProperty(property, value, 'important');
            } else if (original && Object.prototype.hasOwnProperty.call(original, property)) {
              var previous = original[property];
              if (previous[0]) element.style.setProperty(property, previous[0], previous[1]);
              else element.style.removeProperty(property);
              delete original[property];
              if (!Object.keys(original).length) mobileInlineStyles.delete(element);
            }
          }
          panel.querySelectorAll('.an-object-quick-fields input:not([type=checkbox]):not([type=range]):not([type=color]),'
            + '.an-object-quick-fields select,.an-object-quick-fields textarea,'
            + '.an-object-all-fields input:not([type=checkbox]):not([type=range]):not([type=color]),'
            + '.an-object-all-fields select,.an-object-all-fields textarea,'
            + '.an-desktop-property-fields input:not([type=checkbox]):not([type=range]):not([type=color]),'
            + '.an-desktop-property-fields select,.an-desktop-property-fields textarea,'
            + '.an-preview-properties-grid input:not([type=range]),.an-preview-geometry-actions input:not([type=range])').forEach(function (control) {
            setInlineStyle(control, 'height', '22px');
            setInlineStyle(control, 'min-height', '22px');
            setInlineStyle(control, 'font-size', '12px');
          });
          panel.querySelectorAll('.an-object-quick-fields>label>span,.an-object-all-fields>label>span,.an-desktop-property-fields>label>span,'
            + '.an-preview-properties-grid>label>span:first-child,.an-preview-geometry-actions label>span:first-child')
            .forEach(function (label) {
              setInlineStyle(label, 'font-size', '12px');
            });
        }
        function desktopTools() {
          var side = root.querySelector('[data-action-tool-panel=elements]') || root.querySelector('.an-cms-side .an-task-fields');
          if (side && panel.parentElement !== side) {
            if (!panelHome) { panelHome = document.createComment('object-panel'); panel.replaceWith(panelHome); }
            side.prepend(panel);
          }
          panel.classList.add('an-object-desktop');
          panel.querySelector('[data-object-title]').textContent = (currentLabel || labels[active.dataset.objectGroup]) + (directInspector ? '' : ' gestalten');
          var raster = panel.querySelector('.an-object-all-fields');
          var sections = {};
          var group = active.dataset.objectGroup;
          var sectionNames = { text: options.contextual ? 'Textgestaltung' : 'Schriftart und Textfarbe', image: 'Bildgestaltung', price: options.contextual ? 'Text und Darstellung' : 'Vorlage und Form',
            old: 'Stattpreisgestaltung', marker: 'Form und Farbwelt', shape: 'Flächengestaltung' };
          if (group === 'price' && options.sharedProperties && options.sharedProperties(group)) sectionNames.price = 'Gemeinsame Preisschildgestaltung';
          var sectionList = [['object', directInspector ? sectionNames[group] : currentLabel || labels[group]]];
          if (directInspector && group === 'price') sectionList.push(['appearance', 'Farben und Schriftgröße']);
          sectionList.push(['actions', 'Objektaktionen']);
          sectionList.forEach(function (entry) {
            var section = document.createElement('details'); section.dataset.desktopProperty = entry[0]; section.dataset.groupReady = 'true';
            if (directInspector) section.name = 'an-object-fields-' + root.id;
            var summary = document.createElement('summary'); summary.textContent = entry[1];
            var content = document.createElement('div'); content.className = 'an-desktop-property-fields';
            section.append(summary, content); raster.appendChild(section); sections[entry[0]] = section;
            section.addEventListener('toggle', function () { if (section.isConnected && section.open) desktopOpen = entry[0]; });
          });
          function moveField(field, target) {
            var marker = document.createComment('desktop-object-field'); field.replaceWith(marker); mobilePositions.push([marker, field]);
            sections[target].lastElementChild.appendChild(field);
          }
          var markerGroup = raster.querySelector('[data-price-group=marker]');
          if (panel.dataset.objectGroup === 'marker' && markerGroup) moveField(markerGroup, 'object');
          Array.from(raster.querySelectorAll('label')).filter(function (field) {
            return !field.closest('[data-desktop-property]') && !field.hidden && field.dataset.objectUnavailable !== 'true'
              && (!panel.dataset.priced || priceSubgroup(field.querySelector('input,select,textarea')) === panel.dataset.objectGroup);
          }).forEach(function (field) {
            var control = field.querySelector('input,select,textarea');
            if (control && !geometryControl(control) && field.querySelectorAll('input:not([data-object-range]),select,textarea').length === 1) {
              var key = control.dataset.style || control.dataset.cmsConfig || control.id || '';
              moveField(field, sections.appearance && (control.type === 'color' || /price(?:[_-]?size|Font)/i.test(key)) ? 'appearance' : 'object');
            }
          });
          var native = root.querySelector('#an-inspector .an-direct-tools');
          var notice = options.objectNotice && options.objectNotice(group);
          if (notice) {
            var scope = document.createElement('p'); scope.className = 'an-object-group-scope'; scope.textContent = notice;
            sections.object.lastElementChild.appendChild(scope);
          }
          if (native && !native.closest('.an-weekly-tools')) {
            Array.from(native.querySelectorAll('label')).filter(function (field) { return !field.hidden && !field.closest('.an-preview-properties') && !field.querySelector('#an-select-element'); }).forEach(function (field) {
              var control = field.querySelector('input,select,textarea'); if (!control) return;
              var key = control.dataset.elementProp || '';
              if (/^(x|y|w|h|rotation|hidden)$/.test(key)) return;
              if (options.objectFieldVisible && !options.objectFieldVisible(control)) return;
              moveField(field, sections.appearance && /^(fill|font|font_size|bold)$/.test(key) ? 'appearance' : 'object');
            });
            Array.from(native.querySelectorAll('.an-element-actions,.an-quick-nudge')).forEach(function (actions) { moveField(actions, 'actions'); });
          }
          var weekly = root.querySelector('.an-weekly-tools .an-direct-tools');
          if (weekly) {
            Array.from(weekly.querySelectorAll('label')).filter(function (field) { return !field.hidden && !field.closest('.an-preview-properties,.an-element-actions,[hidden]') && !field.querySelector('[data-preview-element]'); }).forEach(function (field) {
              var control = field.querySelector('input,select'); if (!control) return;
              if (!control.hasAttribute('data-x-rot')) moveField(field, 'object');
            });
            Array.from(weekly.querySelectorAll('.an-element-actions,[data-x-copies]')).forEach(function (actions) { moveField(actions, 'actions'); });
          }
          var reset = panel.querySelector('[data-object-inline-reset]');
          if (reset && !reset.hidden) {
            if (options.contextual) {
              reset.textContent = 'Gemeinsame ' + labels[group] + '-Vorgaben zurücksetzen';
              reset.setAttribute('aria-label', reset.textContent + ' · gesamtes Ausgabeziel');
            }
            moveField(reset, 'actions');
          }
          var scale = directInspector ? null : objectScaleField();
          if (scale) { scale.hidden = false; sections.object.lastElementChild.appendChild(scale); }
          Object.keys(sections).forEach(function (key) {
            var section = sections[key]; section.hidden = !section.lastElementChild.children.length;
            if (directInspector && !section.hidden && key !== 'actions' && root.dataset.designer) {
              var scope = document.createElement('p'); scope.className = 'an-object-group-scope';
              scope.textContent = group === 'text' ? 'Schriftart und Textfarbe gelten für alle Texte dieser Vorgabe.'
                : group === 'shape' ? 'Gestaltung nur für diese Fläche.' : 'Gestaltung für diese Vorgabe.';
              section.lastElementChild.prepend(scope);
            }
          });
          if (desktopOpen && (!sections[desktopOpen] || sections[desktopOpen].hidden)) desktopOpen = 'object';
          if (desktopOpen && !sections[desktopOpen].hidden) sections[desktopOpen].open = true;
          panel.querySelectorAll('.an-price-panel').forEach(function (price) { price.hidden = true; });
          syncSelectionModeControl();
        }
        function syncMobileTools() {
          if (!panel) return;
          var opened = panel.querySelector('[data-desktop-property][open]');
          if (opened) desktopOpen = opened.dataset.desktopProperty;
          else if (active && panel.classList.contains('an-object-desktop') && panel.querySelector('[data-desktop-property]')) desktopOpen = null;
          restoreMobileFields();
          panel.classList.remove('an-object-desktop');
          panel.querySelectorAll('.an-price-panel').forEach(function (price) { price.hidden = false; });
          var desktop = desktopProperties();
          var phone = !!active && compact() && !desktop;
          panel.classList.toggle('an-object-mobile', phone);
          root.classList.toggle('an-mobile-properties', phone);
          syncMobilePropertySizes(!!active && (phoneMedia.matches || window.matchMedia('(pointer:coarse)').matches));
          if (!active) {
            var hint = panel.querySelector('.an-object-scroll-hint');
            if (hint) hint.hidden = true;
            var oldScaleField = panel.querySelector('[data-object-scale-field]');
            if (oldScaleField) oldScaleField.remove();
            if (panelHome && panelHome.isConnected) { panelHome.replaceWith(panel); panelHome = null; }
            syncSelectionModeControl();
            return;
          }
          geometryTools();
          if (desktop) {
            desktopTools();
            syncMobilePropertySizes(!!active && (phoneMedia.matches || window.matchMedia('(pointer:coarse)').matches));
            return;
          }
          var side = root.dataset.designer ? null : root.querySelector('.an-cms-side');
          if (side && panel.parentElement !== side) {
            panelHome = document.createComment('object-panel');
            panel.replaceWith(panelHome); side.prepend(panel);
          }
          if (!phone) {
            var hint = panel.querySelector('.an-object-scroll-hint');
            if (hint) hint.hidden = true;
            var oldScaleField = panel.querySelector('[data-object-scale-field]');
            if (oldScaleField) oldScaleField.remove();
            panel.querySelector('[data-object-title]').textContent = labels[active.dataset.objectGroup] + ' einstellen';
            syncSelectionModeControl();
            return;
          }
          var grid = panel.querySelector('.an-object-all-fields');
          var element = currentLabel ? null : root.querySelector('.an-weekly-tools [data-preview-element],#an-select-element,.an-designer-direct [data-preview-element]');
          var selectedLabel = element && element.value && element.selectedOptions[0] && element.selectedOptions[0].textContent;
          var titleParts = currentLabel ? [currentLabel.split(' · ')[0]] : selectedLabel ? selectedLabel.split(' · ') : [];
          var objectTitle = element && element.id === 'an-select-element' ? titleParts.slice(1).join(' · ') : titleParts[0];
          if (!objectTitle && titleParts.length) objectTitle = titleParts[0];
          if (panel.dataset.objectGroup === 'marker' || panel.dataset.objectGroup === 'old') objectTitle = labels[panel.dataset.objectGroup];
          panel.querySelector('[data-object-title]').textContent = (objectTitle || labels[panel.dataset.objectGroup]) + ' gestalten';
          var fields = Array.from(grid.querySelectorAll('label')).filter(function (field) {
            var controls = field.querySelectorAll('input:not([data-object-range]),select,textarea');
            return controls.length === 1 && !field.hidden && field.dataset.priceAlias == null
              && !field.closest('.an-preview-properties')
              && !geometryControl(controls[0])
              && field.dataset.objectUnavailable !== 'true'
              && (!panel.dataset.priced || priceSubgroup(controls[0]) === panel.dataset.objectGroup);
          });
          var scaleField = objectScaleField();
          panel.querySelectorAll('[data-object-tool]').forEach(function (button) {
            var tool = button.dataset.objectTool;
            button.disabled = tool !== 'more' && tool !== 'style' && !fields.some(function (field) { return toolFor(field.querySelector('input,select,textarea')) === tool; })
              && !(tool === 'size' && scaleField);
            button.hidden = button.disabled || tool === 'style' && !options.style || tool === 'more' && !fields.length;
          });
          panel.querySelector('.an-object-tools').hidden = !panel.querySelector('[data-object-tool]:not([hidden])');
          var chosen = panel.querySelector('[data-object-tool="' + mobileTool + '"]');
          if (!chosen || chosen.disabled) mobileTool = 'more';
          panel.dataset.objectTool = mobileTool;
          panel.querySelectorAll('[data-object-tool]').forEach(function (button) {
            button.setAttribute('aria-pressed', String(button.dataset.objectTool === mobileTool));
          });
          if (mobileTool !== 'more') fields.forEach(function (field) {
            var control = field.querySelector('input,select,textarea');
            if (toolFor(control) !== mobileTool) return;
            var marker = document.createComment('mobile-object-field');
            field.replaceWith(marker); mobilePositions.push([marker, field]);
            panel.querySelector('.an-object-quick-fields').appendChild(field);
            if (mobileTool === 'size') addMobileRange(field, control);
            if (mobileTool === 'color') addMobileColors(field, control);
          });
          if (scaleField) {
            scaleField.hidden = mobileTool !== 'size';
            if (mobileTool === 'size') panel.querySelector('.an-object-quick-fields').prepend(scaleField);
          }
          syncMobileRanges();
          requestAnimationFrame(syncObjectOverflow);
          syncSelectionModeControl();
        }
        function syncSelectionModeControl() {
          if (!panel) return;
          panel.querySelectorAll('[data-object-multi]').forEach(function (button) { button.remove(); });
        }
        phoneMedia.addEventListener('change', syncMobileTools);
        root.addEventListener('click', function (event) {
          if (!active || panel && panel.contains(event.target)) return;
          if (root.dataset.designerNavigation === 'objects' && event.target.closest('.an-designer-tabs button')
            || options.contextual && event.target.closest('button[data-action-tool]')) return;
          if (event.target.closest('[data-action-area],[data-cms-tab],[data-editor-panel-tab],[data-designer-key],.an-designer-tabs button')) close(false);
        }, true);
        root.addEventListener('change', function (event) {
          if (!active || panel && panel.contains(event.target)) return;
          if (directInspector && event.target.matches('.an-designer-tool-select')) return;
          if (event.target.matches('.an-designer-tool-select,.an-workspace-view select,.an-workspace-choices select,[data-action-target]')) close(false);
        }, true);
        function classify(control) {
          var key = control.dataset.style || control.dataset.cmsConfig || control.dataset.cmsOverride || control.id || '';
          return M.propertyGroup(key);
        }
        function describe(group) {
          var controls = groups[baseGroup(group)].map(function (field) { return field.querySelector('input,select,textarea'); });
          if (group === 'old' || group === 'marker') {
            controls = Array.from(active ? active.querySelectorAll('input,select') : []);
            if (group === 'marker') { var type = controls.find(function (control) { return /(?:marker_type|savingsMarkerType)$/i.test(control.dataset.style || control.dataset.cmsConfig || control.id || ''); });
              return type && type.selectedOptions[0] ? type.selectedOptions[0].textContent : ''; }
            return '';
          }
          function find(pattern) { return controls.find(function (control) { return pattern.test(control.dataset.style || control.dataset.cmsConfig || control.dataset.cmsOverride || control.id || ''); }); }
          function label(control) { return !control ? '' : control.tagName === 'SELECT' ? control.selectedOptions[0]?.textContent : control.value; }
          if (group === 'text') {
            var font = find(/(?:nameFont|(?:^|[-_])font)$/i), size = find(/(?:nameSize|name_size)$/i);
            return [label(font), size ? Number(size.value) ? size.value + ' px' : 'Automatische Größe' : ''].filter(Boolean).join(' · ');
          }
          if (group === 'price') return label(find(/(?:tagPreset|price_preset)$/i)) || label(find(/(?:tagShape|price_shape)$/i));
          var scale = find(/(?:imgScale|image_scale)$/i), rotation = find(/(?:imgRot|image_rotation)$/i);
          return [scale ? scale.value + ' %' : '', rotation ? rotation.value + '°' : ''].filter(Boolean).join(' · ');
        }
        function ensurePanel() {
          if (panel && panel.isConnected) return panel;
          panel = document.createElement('section');
          panel.className = 'an-object-inline';
          if (directInspector) panel.dataset.directInspector = 'true';
          panel.hidden = true;
          panel.innerHTML = '<header class="an-object-inline-head"><strong data-object-title></strong>'
            + '<small data-object-origin></small>'
            + '<button type="button" data-object-inline-reset aria-label="Auf Vorlagenwert zurücksetzen">↺</button>'
            + (directInspector ? '' : '<button type="button" data-object-inline-close aria-label="Objekt-Eigenschaften schließen">✕</button>') + '</header>'
            + '<div class="an-object-tools" role="group" aria-label="Eigenschaftsbereiche"></div>'
            + '<div class="an-object-grid an-object-quick-fields"></div>'
            + '<div class="an-object-grid an-object-all-fields"></div>'
            + '<div class="an-object-scroll-hint" hidden aria-hidden="true">↓ Weitere Eigenschaften</div>';
          var toolHost = panel.querySelector('.an-object-tools');
          toolHost.innerHTML = propertyTools.map(function (tool) {
            return '<button type="button" data-object-tool="' + tool[0] + '" aria-pressed="false">'
              + '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + tool[2] + '"/></svg><span>' + tool[1] + '</span></button>';
          }).join('');
          var styleTool = toolHost.querySelector('[data-object-tool=style]');
          if (styleTool && !options.style) styleTool.hidden = true;
          toolHost.onclick = function (event) {
            var button = event.target.closest('[data-object-tool]');
            if (!button || button.disabled) return;
            if (button.dataset.objectTool === 'style') { close(false); if (options.style) options.style(); return; }
            mobileTool = button.dataset.objectTool; syncMobileTools();
          };
          panel.querySelectorAll('.an-object-grid').forEach(function (grid) {
            grid.addEventListener('scroll', syncObjectOverflow, { passive: true });
          });
          var closeButton = panel.querySelector('[data-object-inline-close]');
          if (closeButton) closeButton.onclick = function () { close(false); };
          panel.querySelector('[data-object-inline-reset]').onclick = function () {
            if (!options.reset || !active) return;
            if (options.begin) options.begin();
            options.reset(active.dataset.objectGroup);
            if (options.end) options.end(true);
            syncValues();
            refreshColors();
          };
          panel.addEventListener('keydown', function (event) {
            if (event.key !== 'Escape' || directInspector) return;
            event.preventDefault(); event.stopPropagation(); close(false);
          });
          ['input', 'change'].forEach(function (type) {
            panel.addEventListener(type, function () {
              queueMicrotask(function () {
                refreshColors(); refreshColorValues(root); syncMobileRanges();
                if (active && active.dataset.priced) refreshPricePanel(root);
              });
            });
          });
          var host = root.querySelector('[data-workspace-panel=elements]') || (root.dataset.designer
            ? root.querySelector('.an-designer-body') : root.querySelector('.an-designer-body,[data-editor-panel=element],#an-style-controls'));
          if (host) {
            var selectionHost = directInspector && host.querySelector(':scope>.an-selection-host');
            if (selectionHost) selectionHost.after(panel); else host.prepend(panel);
          }
          else root.prepend(panel);
          return panel;
        }
        function refreshColors() {
          if (!active) return;
          active.querySelectorAll('.an-object-color-value').forEach(function (output) {
            output.value = output.closest('label').querySelector('input').value.toUpperCase();
          });
        }
        function refresh() {
          Object.keys(groups).forEach(function (group) { groups[group] = []; });
          organizeDesignerFields(root);
          organizeActionFields(root);
          root.querySelectorAll('input,select,textarea').forEach(function (control) {
            if (control.closest('.an-object-dialog,.an-object-inline')) return;
            var group = classify(control), field = control.closest('label');
            if (!group || !field || field.dataset.objectUnavailable === 'true' || field.querySelectorAll('input,select,textarea').length !== 1) return;
            if (field.hidden && !field.dataset.objectField) return;
            field.dataset.objectField = group;
            if (geometryControl(control)) field.dataset.objectGeometryBase = 'true';
            groups[group].push(field);
          });
          Object.keys(groups).forEach(function (group) {
            groups[group].forEach(function (field) {
              if (!field.dataset.priceAlias) field.hidden = false;
            });
          });
          pricePanel(root, groups.price, options);
          root.querySelectorAll('fieldset:empty').forEach(function (section) { section.hidden = true; });
          function visibleWithin(node, boundary) {
            while (node && node !== boundary) {
              if (node.hidden) return false;
              node = node.parentElement;
            }
            return true;
          }
          root.querySelectorAll('fieldset').forEach(function (section) {
            if (!section.querySelector('[data-object-field]') || section.hidden && !section.dataset.objectEmpty) return;
            var visible = Array.from(section.querySelectorAll('input,select,textarea,button,summary,a[href]'))
              .some(function (control) { return visibleWithin(control, section); });
            if (visible && section.dataset.objectEmpty) { section.hidden = false; delete section.dataset.objectEmpty; }
            else if (!visible) { section.hidden = true; section.dataset.objectEmpty = 'true'; }
          });
          root.querySelectorAll('.an-settings-heading').forEach(function (heading) {
            var next = heading.nextElementSibling, visible = false;
            while (next && !next.classList.contains('an-settings-heading')) {
              if (visibleWithin(next, next.parentElement)) visible = true;
              next = next.nextElementSibling;
            }
            heading.hidden = !visible;
          });
          stackSliderValues(root); unstackSliderValues(root);
          if (active) {
            var origin = options.origin ? options.origin(active.dataset.objectGroup) : '';
            var small = active.querySelector('[data-object-origin]');
            if (small) small.textContent = [origin, describe(active.dataset.objectGroup)].filter(Boolean).join(' · ');
            var reset = active.querySelector('[data-object-inline-reset]');
            if (reset) { reset.disabled = !options.canReset || !options.canReset(); reset.hidden = !options.reset; }
            var removal = options.removal || root._previewRemoval;
            syncRemoveButton(active.querySelector('.an-object-inline-head'), removal ? removal() : null);
          }
          syncMobileTools();
          if (options.refreshed) options.refreshed();
        }
        function syncValues() {
          if (!options.values) return;
          var values = options.values();
          (active || root.querySelector('.an-price-panel') || root).querySelectorAll('input,select').forEach(function (control) {
            if (!control.dataset.cmsConfig && !control.dataset.style) return;
            if (control.hasAttribute('data-object-range')) return;
            var key = control.dataset.cmsConfig ? 'cms.' + control.dataset.cmsConfig : control.dataset.style;
            if (!key) return;
            if (!Object.prototype.hasOwnProperty.call(values, key)) {
              if (control.type === 'checkbox') control.checked = false;
              else if (control.type !== 'radio' && !control.dataset.cmsConfig) {
                control.value = key === 'old_price_font' ? values.font || 'Arial' : key === 'old_price_size' ? 100 : key === 'old_price_strike' ? 'single' : '';
              }
              return;
            }
            if (control.type === 'checkbox') control.checked = values[key]; else control.value = values[key];
          });
          refreshPricePanel(root);
          syncMobileRanges();
        }
        function openPriceTab(focusHint) {
          close(false);
          refresh();
          var panelPreis = root.querySelector('.an-price-panel');
          if (!panelPreis) return;
          if (root._designerUi) root._designerUi.select(3);
          if (options.priceReveal) options.priceReveal();
          var view = root.querySelector('.an-workspace-view select,.an-workspace-choices select');
          if (view) { view.value = 'split'; view.dispatchEvent(new Event('change')); }
          requestAnimationFrame(function () {
            panelPreis.scrollIntoView({ block: 'start' });
            var first = Array.from(panelPreis.querySelectorAll('input:not([disabled]),select:not([disabled])')).find(function (control) { return control.getClientRects().length; });
            if (first) { first.scrollIntoView({ block: 'nearest' }); first.focus({ preventScroll: true }); }
          });
        }
        /* Preisschild, Stattpreis und Ersparnismarker sind eigene Objekte mit je eigenem Rahmen. */
        function priceSubgroup(control) {
          var key = control.dataset.style || control.dataset.cmsConfig || control.id || '';
          return M.propertyGroup(key, true);
        }
        function priceNodes(sub) {
          var nodes = [];
          groups.price.forEach(function (field) {
            var control = field.querySelector('input,select,textarea');
            if (!field.isConnected || field.dataset.objectUnavailable === 'true' || field.dataset.priceAlias || field.classList.contains('an-marker-legacy')) return;
            if (priceSubgroup(control) !== sub) return;
            nodes.push(field);
          });
          if (sub === 'marker') {
            Array.from(root.querySelectorAll('.an-marker-picker')).forEach(function (picker) {
              if (!picker.closest('.an-object-inline')) nodes.push(picker);
            });
          }
          return nodes;
        }
        function open(group, opener, focusHint, label) {
          var previewSelection = root._previewProperties && root._previewProperties.selected();
          if (root._previewProperties) root._previewProperties.element.open = false;
          root.querySelectorAll('.an-selection-host .an-preview-selection').forEach(function (selection) { selection.open = false; });
          currentLabel = label || previewSelection && previewSelection.label || '';
          var sheetTitle = root.querySelector('.an-designer-sheet-head .an-ui-sheet-title');
          if (sheetTitle) sheetTitle.dataset.objectTitle = currentLabel || labels[group] || '';
          var priced = group === 'price' || group === 'old' || group === 'marker';
          if (group === 'price') group = focusHint === 'marker' ? 'marker' : focusHint === 'old_price' ? 'old' : 'price';
          if (options.open) options.open();
          var sheet = root._designerSheet || root.querySelector('.an-cms-side');
          if (sheet) delete sheet.dataset.sheetMode;
          if (root.dataset.designerNavigation === 'objects') root._designerUi.select('elements');
          if (active && active.dataset.objectGroup === group && active.dataset.objectId === (previewSelection && previewSelection.id || '')
            && (group !== 'shape' || (active.dataset.shapeRole || '') === (focusHint || ''))) {
            syncValues(); refresh(); active.scrollIntoView({ block: 'start', inline: 'nearest' });
            if (root._designerSheetRest) root._designerSheetRest('expanded');
            return;
          }
          if (active) close(false);
          refresh();
          var sharedProperties = options.contextual && options.sharedProperties && options.sharedProperties(group);
          var nodes = options.contextual && !sharedProperties ? [] : priced ? priceNodes(group) : group === 'shape' ? [] : groups[group].filter(function (field) {
            var control = field.querySelector('input,select,textarea');
            var key = control && (control.dataset.style || control.dataset.cmsConfig || control.id || '');
            return field.isConnected && field.dataset.objectUnavailable !== 'true' && control && !geometryControl(control)
              && !(group === 'text' && /^(?:name(?:Size|_size)|details(?:Size|_size))$/i.test(key));
          });
          var desktop = desktopProperties();
          if (priced && !nodes.length && !desktop && !previewSelection) { openPriceTab(focusHint); return; }
          if (!nodes.length && !desktop && !previewSelection) return;
          /* In der reinen Vorschau-Ansicht ist das Einstellungsblatt ausgeblendet:
             Eigenschaften öffnen schaltet auf „Geteilt" um, damit das Panel sichtbar wird. */
          if (root.dataset.designer) {
            var ansicht = root.querySelector('.an-workspace-view select,.an-workspace-choices select');
            if (ansicht && ansicht.value === 'picture') { ansicht.value = 'split'; ansicht.dispatchEvent(new Event('change')); }
          }
          openerNode = opener && opener.isConnected ? opener : null;
          var ziel = ensurePanel();
          ziel.dataset.objectGroup = group;
          ziel.dataset.objectId = previewSelection && previewSelection.id || '';
          if (group === 'shape') ziel.dataset.shapeRole = focusHint || ''; else delete ziel.dataset.shapeRole;
          if (priced) ziel.dataset.priced = 'true'; else delete ziel.dataset.priced;
          ziel.setAttribute('aria-label', labels[group] + ' einstellen');
          ziel.querySelector('[data-object-title]').textContent = labels[group] + ' einstellen';
          var raster = ziel.querySelector('.an-object-all-fields');
          /* Originalfelder und Gruppen bleiben zusammen; der Rahmen begrenzt
             die sichtbaren Eigenschaften auf das ausgewählte Preisobjekt. */
          var panelSection = priced && !options.contextual ? root.querySelector('.an-price-panel') : null;
          if (panelSection && panelSection.parentElement) {
            var panelMarker = document.createComment('object-field');
            panelSection.replaceWith(panelMarker);
            positions.push([panelMarker, panelSection, false]);
            raster.appendChild(panelSection);
            if (group === 'old') {
              var alt = panelSection.querySelector('[data-price-settings=old]');
              if (alt) alt.open = true;
            }
            nodes = [];
          }
          nodes.forEach(function (field) {
            var marker = document.createComment('object-field'); field.replaceWith(marker);
            positions.push([marker, field, field.hidden]); if (!priced) field.hidden = false;
            raster.appendChild(field);
          });
          var properties = root._previewProperties, selected = properties && properties.selected();
          var selectedType = selected && (selected.ovKey || selected.type);
          var selectedGroup = selectedType === 'shape' ? 'shape' : ['img', 'image', 'logo', 'customImg', 'ghost', 'dup', 'copy'].includes(selectedType) ? 'image'
            : selectedType === 'old_price' ? 'old' : selectedType === 'discount' ? 'marker'
              : selectedType === 'price' ? 'price' : 'text';
          if (selected && selectedGroup === group) {
            properties.objectFields.forEach(function (field) {
              if (!field.isConnected || field.hidden) return;
              var objectFieldMarker = document.createComment('object-field');
              field.replaceWith(objectFieldMarker); positions.push([objectFieldMarker, field, field.hidden]);
              field.hidden = false; raster.appendChild(field);
            });
            var propertyMarker = document.createComment('object-properties');
            properties.element.replaceWith(propertyMarker);
            positions.push([propertyMarker, properties.element, true]);
            if (directInspector) raster.after(properties.element);
            else {
              var baseHeading = document.createElement('h4');
              baseHeading.className = 'an-object-base-heading';
              baseHeading.textContent = 'Grundgestaltung · gesamtes Ausgabeziel';
              ziel.querySelector('.an-object-inline-head').after(properties.element);
              if (raster.querySelector('input,select,textarea')) raster.prepend(baseHeading);
            }
            properties.element.hidden = false;
          }
          ziel.querySelectorAll('.an-price-section,[data-price-colors]').forEach(function (section) {
            section.hidden = !section.querySelector('input,select,textarea');
          });
          active = ziel;
          if (root._designerSheetRest) root._designerSheetRest('expanded');
          mobileTool = 'size';
          desktopOpen = 'object';
          ziel.hidden = false;
          refreshColors();
          refresh();
          if (priced) refreshPricePanel(root);
          var erster = group === 'marker' && raster.querySelector('.an-marker-picker [aria-pressed=true]')
            || Array.from(ziel.querySelectorAll('input:not([disabled]),select:not([disabled])')).find(function (control) { return control.getClientRects().length; });
          if (ziel.classList.contains('an-object-mobile')) erster = ziel.querySelector('[data-object-tool][aria-pressed=true]:not([hidden]),.an-preview-properties>summary');
          ziel.scrollIntoView({ block: 'start', inline: 'nearest' });
          if (desktop) {
            var scroll = root.querySelector('.an-cms-side .an-task-fields');
            if (scroll) scroll.scrollTop = 0;
          }
          if (erster && !desktop) {
            erster.focus({ preventScroll: true });
            erster.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        }
        function close(fokus) {
          if (!active) return;
          finishScale(true);
          restoreMobileFields();
          active.querySelectorAll('.an-object-mobile-range').forEach(function (slider) {
            var field = slider.closest('label'), control = field.querySelector('input[type=number]');
            mobileRanges.delete(control); field.classList.remove('an-object-range-field'); slider.remove();
          });
          positions.forEach(function (entry) { entry[1].hidden = entry[2]; entry[0].replaceWith(entry[1]); });
          positions = [];
          active.querySelectorAll('.an-object-color-value').forEach(function (output) { output.remove(); });
          active.querySelectorAll('.an-object-base-heading').forEach(function (heading) { heading.remove(); });
          active.hidden = true; active = null;
          var closedTitle = root.querySelector('.an-designer-sheet-head .an-ui-sheet-title');
          if (closedTitle) delete closedTitle.dataset.objectTitle;
          if (options.onClose) options.onClose();
          if (root._designerSheetRest && !directInspector) root._designerSheetRest('peek');
          syncMobileTools();
          refresh();
          if (fokus !== false && openerNode && openerNode.isConnected) openerNode.focus({ preventScroll: true });
          openerNode = null;
          if (options.reveal) options.reveal();
        }
        function restoreGroupState(state) {
          panel.querySelectorAll('[data-desktop-property]').forEach(function (section) { section.open = section.dataset.desktopProperty === state; });
          desktopOpen = state; syncMobileTools();
        }
        function groupState() {
          var opened = panel && panel.querySelector('[data-desktop-property][open]');
          return opened ? opened.dataset.desktopProperty : null;
        }
        root._objectProperties = { refresh: refresh, open: open, close: close, syncValues: syncValues,
          groupState: groupState, restoreGroupState: restoreGroupState,
          setContext: function (visible) {
            var selection = root._previewProperties && root._previewProperties.selected();
            if (!visible && active) {
              var geometry = active.querySelector('.an-preview-properties');
              suspended = { group: active.dataset.objectGroup, label: currentLabel, id: selection && selection.id,
                geometryOpen: !!geometry && geometry.open, propertyGroup: groupState() };
              close(false);
            } else if (visible && suspended) {
              var previous = suspended; suspended = null;
              if (!selection || selection.id !== previous.id) return;
              open(previous.group, null, null, previous.label);
              restoreGroupState(previous.propertyGroup);
              var geometry = panel.querySelector('.an-preview-properties');
              if (geometry) geometry.open = previous.geometryOpen;
            }
          },
          setSelectionMode: function () { syncSelectionModeControl(); } };
        refresh(); return root._objectProperties;
      }
  var helpId = 0;
  function placePopover(button, popup) {
    var rect = button.getBoundingClientRect();
    popup.style.left = Math.max(12, Math.min(innerWidth - popup.offsetWidth - 12, rect.left)) + 'px';
    popup.style.top = Math.max(12, Math.min(innerHeight - popup.offsetHeight - 12, rect.bottom + 5)) + 'px';
  }
  function iconButton(button, name) {
    var label = button.getAttribute('aria-label') || button.textContent.trim();
    var paths = name === 'undo' ? '<path d="M3 10h11a6 6 0 0 1 0 12M3 10l5-5M3 10l5 5"/>'
      : name === 'redo' ? '<path d="M21 10H10a6 6 0 0 0 0 12M21 10l-5-5m5 5-5 5"/>'
      : '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>';
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
    button.setAttribute('aria-label', label); button.title = label; button.classList.add('an-icon-action');
  }
  function compactActions(host) {
    host.classList.add('an-compact-actions');
    host.querySelectorAll('[data-design-history],[data-history]').forEach(function (button) {
      iconButton(button, button.dataset.designHistory || button.dataset.history);
    });
    var save = host.querySelector('[data-design-save],[data-wpw-save],#cfg-plakat-save,[data-action=hpangSave],[data-action=saveHPCfg],#an-save');
    if (save) {
      save.classList.add('an-primary');
      if (!save.hasAttribute('aria-label')) save.setAttribute('aria-label', save.textContent.trim());
      save.textContent = save.id === 'an-save' ? 'Speichern' : 'Als Standard speichern';
    }
    var popup = host.querySelector('.an-action-popover'), menu = host.querySelector('[data-more-actions]');
    var extras = Array.from(host.querySelectorAll(':scope>button')).filter(function (button) {
      return button !== save && !button.matches('[data-history],[data-more-actions],[data-workspace-views],#an-overview');
    });
    if (extras.length && !popup) {
      popup = document.createElement('div'); popup.className = 'an-action-popover'; popup.popover = 'auto';
      popup.id = 'an-actions-' + (++helpId);
      menu = document.createElement('button'); menu.type = 'button'; menu.dataset.moreActions = '';
      menu.textContent = 'Weitere Aktionen'; iconButton(menu, 'more');
      menu.setAttribute('popovertarget', popup.id); host.append(menu, popup);
      popup.addEventListener('toggle', function () { if (popup.matches(':popover-open')) placePopover(menu, popup); });
      popup.addEventListener('click', function (event) {
        if (event.target.closest('button')) popup.hidePopover();
      });
    }
    if (popup) extras.forEach(function (button) { popup.appendChild(button); });
  }
  function split(root, left, right, initialRatio, mobileDefaultView) {
    if (root._splitView) return root._splitView;
    root.classList.add('an-split'); left.classList.add('an-split-tools'); right.classList.add('an-split-picture');
    var objectNavigation = !!root.closest('[data-designer-navigation=objects],[data-action-navigation=objects]');
    var handle = document.createElement('div'), ratio = objectNavigation ? .6
      : Number.isFinite(initialRatio) ? Math.max(.5, Math.min(.8, initialRatio)) : .5, dragging = false, explicitView = false, widthChanged = false;
    var viewbar = document.createElement('div');
    viewbar.className = 'an-workspace-view';
    viewbar.innerHTML = '<span class="an-workspace-context"></span><select aria-label="Arbeitsansicht">'
      + '<option value="split">Geteilt</option><option value="inputs">Nur Eingaben</option><option value="picture">Nur Motiv</option></select>';
    var view = viewbar.querySelector('select');
    var pictureStatus = document.createElement('span'); pictureStatus.className = 'an-workspace-picture-status';
    pictureStatus.textContent = 'Nur Motiv · Eingaben ausgeblendet'; viewbar.prepend(pictureStatus);
    root.prepend(viewbar);
    var viewButton = document.createElement('button'), viewPopup = document.createElement('div'), viewLabel = document.createElement('label');
    viewButton.type = 'button'; viewButton.dataset.workspaceViews = ''; viewButton.className = 'an-icon-action an-workspace-views';
    viewButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>';
    viewPopup.className = 'an-action-popover an-workspace-choices'; viewPopup.popover = 'auto'; viewPopup.id = 'an-workspace-views-' + (++helpId);
    viewButton.setAttribute('popovertarget', viewPopup.id);
    viewLabel.textContent = 'Arbeitsansicht'; viewPopup.appendChild(viewLabel);
    var actions = left.querySelector('.an-designer-save,.an-compact-actions');
    root.classList.toggle('an-mobile-views', !!actions);
    if (actions) { actions.appendChild(viewButton); root.appendChild(viewPopup); }
    viewPopup.addEventListener('toggle', function () { if (viewPopup.matches(':popover-open')) placePopover(viewButton, viewPopup); });
    view.onchange = function () { explicitView = true; viewPopup.hidePopover(); resize(); };
    handle.className = 'an-split-handle'; handle.tabIndex = 0;
    handle.setAttribute('role', 'separator'); handle.setAttribute('aria-orientation', 'vertical');
    handle.setAttribute('aria-label', 'Breite von Werkzeugen und Vorschau');
    handle.title = 'Trennlinie ziehen · Pfeiltasten zum Verstellen';
    root.insertBefore(handle, right);
    function resize() {
      var width = root.clientWidth;
      if (!width) { viewButton.hidden = true; return; }
      var mobile = width < 612 && !(innerWidth >= 600 && innerHeight >= 900 && width >= 480);
      /* Sehr flache Fenster (z. B. 686×432): das gestapelte Layout braucht für
         Werkzeuge, Vorschau und Speichern mehr Höhe, als vorhanden ist – seitlich
         teilen bleibt hier bedienbar, während untereinander alles geklemmt wäre. */
      var shallow = width >= 480 && innerHeight < 480 && width / innerHeight > 1.4;
      root.classList.toggle('an-split-mobile', mobile && !shallow);
      root.classList.toggle('an-split-shallow', shallow);
      var desktop = !!root.closest('.an-desktop-design');
      view.querySelector('[value=inputs]').hidden = desktop;
      if (!explicitView || desktop && view.value === 'inputs') view.value = !desktop && mobile && mobileDefaultView ? mobileDefaultView : 'split';
      root.dataset.workspaceView = view.value;
      root.querySelectorAll('[data-desktop-mode]').forEach(function (button) { button.setAttribute('aria-pressed', String(button.dataset.desktopMode === view.value)); });
      var global = root.classList.contains('an-designer-workspace');
      viewButton.hidden = (!mobile && !global) || !actions;
      viewButton.setAttribute('aria-label', 'Arbeitsansicht: ' + view.selectedOptions[0].textContent);
      viewButton.title = 'Arbeitsansicht: ' + view.selectedOptions[0].textContent;
      if (actions) ((mobile || global) && view.value === 'picture' ? viewbar : actions).appendChild(viewButton);
      /* F70 Motiv zuerst: am Telefon ist die Werkzeugspalte ein geschlossenes Blatt –
         der Arbeitsansichtswechsel bleibt in der Motivleiste erreichbar. */
      var motivBar = root.querySelector(':scope>.an-motiv-bar');
      if (motivBar && mobile && view.value === 'split' && root.dataset.anTab !== 'output' && root.classList.contains('an-motiv-first')) motivBar.appendChild(viewButton);
      if ((mobile || global) && actions) viewLabel.appendChild(view);
      else if (view.parentElement !== viewbar) { viewPopup.hidePopover(); viewbar.appendChild(view); }
      handle.hidden = mobile || view.value !== 'split';
      if (mobile || !width) return;
      var maximum = width / 2 - 12;
      var minimum = Math.min(262, maximum);
      var tools = Math.max(minimum, Math.min(maximum, desktop && !widthChanged ? 440 : (width - 12) * ratio));
      root.style.setProperty('--an-tools-width', tools + 'px');
      handle.setAttribute('aria-valuemin', Math.round(minimum));
      handle.setAttribute('aria-valuemax', Math.round(maximum));
      handle.setAttribute('aria-valuenow', Math.round(tools));
    }
    handle.onpointerdown = function (event) {
      if (event.button !== 0) return;
      event.preventDefault(); dragging = true; handle.setPointerCapture(event.pointerId); handle.focus();
    };
    handle.onpointermove = function (event) {
      if (!dragging) return;
      var box = root.getBoundingClientRect(); widthChanged = true; ratio = (event.clientX - box.left) / (box.width - 12);
      resize();
    };
    handle.onpointerup = handle.onpointercancel = function () { dragging = false; };
    handle.onkeydown = function (event) {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      widthChanged = true;
      ratio = event.key === 'Home' ? 0 : event.key === 'End' ? (objectNavigation ? 1 : .5)
        : (Number(handle.getAttribute('aria-valuenow')) + (event.key === 'ArrowRight' ? 20 : -20)) / (root.clientWidth - 12);
      resize();
    };
    var observer = new ResizeObserver(resize); observer.observe(root);
    root._splitView = { destroy: function () { observer.disconnect(); viewbar.remove(); viewButton.remove(); viewPopup.remove(); }, resize: resize };
    resize(); return root._splitView;
  }
  function expandGroups(root) {
    root.querySelectorAll('details').forEach(function (group) {
      if (group.matches('.an-fine')) group.classList.add('an-desktop-group');
      if (group.dataset.groupReady) return;
      group.dataset.groupReady = 'true'; group.open = true;
    });
  }
  function fullscreen(root, host) {
    var button = document.createElement('button'); button.type = 'button'; button.dataset.workspaceFullscreen = '';
    button.innerHTML = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5"/></svg>';
    function update() {
      var label = document.fullscreenElement ? 'Vollbild beenden' : 'Vollbild';
      button.setAttribute('aria-label', label); button.title = label;
    }
    button.onclick = async function () {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (root.requestFullscreen) await root.requestFullscreen();
        else throw M.problem('Dieser Browser unterstützt keinen Vollbildmodus. Bitte einen Browser mit Vollbildunterstützung verwenden.');
      } catch (error) { M.error(error); }
    };
    document.addEventListener('fullscreenchange', update); host.appendChild(button); update();
    return { destroy: function () { document.removeEventListener('fullscreenchange', update); } };
  }
  function compactHelp(root, target) {
    var notes = Array.from(root.querySelectorAll('.an-note,.an-muted,p[style*="font-size"]'));
    if (root.matches && root.matches('p,.an-note,.an-muted')) notes.unshift(root);
    notes.forEach(function (note) {
      if (note.id || note.hasAttribute('role') || Object.keys(note.dataset).length
        || note.closest('.an-help-popover') || note.querySelector('button,input,select,a') || !note.textContent.trim()) return;
      var owner = note.closest('fieldset'), destination = owner ? owner.querySelector('legend') : target;
      if (!destination) return;
      var existing = destination.querySelector(':scope>.an-help .an-help-popover>div');
      if (existing) {
        if (Array.from(existing.children).some(function (node) { return node.textContent === note.textContent; })) note.remove();
        else existing.appendChild(note);
        return;
      }
      var wrap = document.createElement('span'), button = document.createElement('button'), popup = document.createElement('div');
      wrap.className = 'an-help';
      button.type = 'button'; button.className = 'an-help-button'; button.textContent = 'ⓘ';
      button.setAttribute('aria-label', 'Hinweis: ' + note.textContent.trim().split(/[.!]/)[0]);
      popup.id = 'an-design-help-' + (++helpId); popup.className = 'an-help-popover'; popup.popover = 'auto';
      popup.setAttribute('role', 'tooltip'); button.setAttribute('aria-controls', popup.id); button.setAttribute('aria-expanded', 'false');
      var text = document.createElement('div'); text.appendChild(note);
      var close = document.createElement('button'); close.type = 'button'; close.textContent = 'Schließen';
      var returning = false;
      function hide(restore) {
        if (popup.matches(':popover-open')) popup.hidePopover();
        popup.classList.remove('an-help-pinned');
        if (restore) { returning = true; button.focus(); returning = false; }
      }
      function show() {
        if (returning || popup.matches(':popover-open')) return;
        popup.showPopover();
        placePopover(button, popup);
      }
      close.onclick = function () { hide(true); };
      button.onclick = function () { popup.classList.add('an-help-pinned'); show(); }; button.onfocus = show;
      button.onpointerenter = function (event) { if (event.pointerType === 'mouse') show(); };
      wrap.onpointerleave = function (event) {
        if (!wrap.contains(document.activeElement) && !wrap.contains(event.relatedTarget)) hide(false);
      };
      wrap.onfocusout = function (event) { if (!wrap.contains(event.relatedTarget)) hide(false); };
      wrap.onkeydown = function (event) {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); hide(true); }
      };
      popup.addEventListener('toggle', function () {
        var open = popup.matches(':popover-open'); button.setAttribute('aria-expanded', String(open));
        if (!open) popup.classList.remove('an-help-pinned');
      });
      popup.append(text, close); wrap.append(button, popup); destination.appendChild(wrap);
    });
  }
  function prepareCms(panel) {
    if (!document.querySelector('[data-offer-workspaces]')) return;
    if (panel.classList.contains('an-design-shell')) return;
    if (!panel.querySelector(':scope>.an-design-header')) {
      var header = document.createElement('header');
      header.className = 'an-design-header';
      header.append(panel.children[0], panel.children[1]);
      panel.prepend(header);
      panel.classList.add('an-design-shell');
      fullscreen(panel, header.querySelector('div'));
    }
    var generalHelp = document.createElement('span'); generalHelp.className = 'an-header-help';
    panel.querySelector('.an-design-header>div').appendChild(generalHelp);
    panel.querySelectorAll(':scope>div').forEach(function (section) {
      var hint = document.createElement('span'); hint.className = 'an-tab-help';
      var nav = section.querySelector(':scope>.cfg-section-nav');
      (nav || generalHelp).appendChild(hint);
      Array.from(section.children).filter(function (node) { return node.tagName === 'P'; }).forEach(function (node) {
        if (!node.querySelector('a')) compactHelp(node, hint);
      });
    });
    panel.querySelectorAll('#cms-cfg-wp .cfg-split-right .cfg-lp-inner').forEach(function (preview) {
      if (preview.dataset.pictureOnly) return;
      preview.dataset.pictureOnly = 'true';
      preview.firstElementChild.remove();
      pictureViewport(preview);
    });
    restyleColorGrids(panel);
    restyleColorRows(panel);
    restyleSliderRows(panel);
    restyleCheckRows(panel);
    compactDesignNavigation(panel);
  }
  // Checkbox-Zeilen: Kästchen nach vorn (links), Label daneben.
  function restyleCheckRows(panel) {
    panel.querySelectorAll('label>input[type=checkbox]').forEach(function (box) {
      var label = box.parentElement;
      if (label.closest('.an-gradchk')) return;
      if (label.dataset.chkrow) return;
      label.dataset.chkrow = 'true';
      label.classList.add('an-chkrow');
      label.insertBefore(box, label.firstChild);
    });
    panel.querySelectorAll('div>input[type=checkbox]').forEach(function (box) {
      var row = box.parentElement, label = row.querySelector(':scope>label');
      if (!label || row.classList.contains('an-chkrow')) return;
      row.classList.add('an-chkrow');
      if (box.id && !label.htmlFor) label.htmlFor = box.id;
      row.prepend(box);
    });
  }
  // Übrige Farb-Zeilen (HP, Wochenplan, …) ebenfalls auf Swatch-links-Zeilen umbauen.
  function restyleColorRows(panel) {
    panel.querySelectorAll('label>input[type=color],div>input[type=color]').forEach(function (input) {
      var label = input.closest('label') || input.parentElement;
      if (label.classList.contains('an-cfield') || label.dataset.crow) return;
      if (label.closest('.an-gradopts,.cfg-tpl-grad-row,.an-object-dialog,.an-object-inline')) return;
      label.dataset.crow = 'true';
      label.classList.add('an-cfield');
      var head = label.childNodes[0];
      while (head && head.nodeType === 3 && !head.textContent.trim()) head = head.nextSibling;
      if (head && head.nodeType === 3) {
        var lab = document.createElement('span'); lab.className = 'an-cfield-lab'; lab.textContent = head.textContent.trim();
        label.removeChild(head); label.appendChild(lab);
      } else if (head && head.nodeType === 1 && (head.tagName === 'SPAN' || head.tagName === 'LABEL') && !head.classList.contains('an-cfield-lab')) {
        head.classList.add('an-cfield-lab');
        label.appendChild(head);
      }
    });
  }
  function refreshColorValues(root) {
    if (!root) return;
    root.querySelectorAll('.an-cfield>input[type=color]').forEach(function (input) {
      var field = input.parentElement, output = field.querySelector('.an-color-hex');
      if (output) output.remove();
      input.title = input.value.toUpperCase();
    });
  }
  function harmonizeColors(root) {
    restyleColorRows(root);
    if (root.dataset.designer === 'drinks') root.querySelectorAll('.an-cfield>input[data-style]').forEach(function (input) {
      var label = input.parentElement.querySelector('.an-cfield-lab'); if (!label) return;
      if (!input.hasAttribute('aria-label')) input.setAttribute('aria-label', label.textContent);
      var labels = { color:'Preis / Akzent', background:'Grundfarbe', text_color:'Artikeltext',
        card_background:'Kartenfläche', price_background:'Schildfläche', price_outline_color:'Kontur',
        old_price_color:'Stattpreis', price_strike_color:'Durchstreichung',
        'decoration.footer_color':'Fuß / Zeitraum', 'decoration.leaf_color':'Blatt / Tasche', 'decoration.background_color2':'Zweite Farbe',
        'decoration.image_color2':'Zweite Farbe' };
      label.textContent = labels[input.dataset.style] || label.textContent.replace(/^Preisschild · /,'').replace(/ · Farbe$/,'');
    });
    nativeBackgrounds(root);
    root.querySelectorAll('[id^=cfg-tpl-][id$=-colors]').forEach(function (colors) {
      if (colors.dataset.harmonized) return;
      colors.dataset.harmonized = 'true';
      var grid = colors.querySelector('.an-cgrid');
      if (!grid) return;
      var legend = colors.closest('fieldset')?.querySelector(':scope>legend');
      if (legend && legend.firstChild?.nodeType === 3) legend.firstChild.textContent = 'Flächen & Text ';
      else {
        var title = document.createElement('h3'); title.className = 'an-color-heading'; title.textContent = 'Flächen & Text';
        colors.insertBefore(title, grid);
      }
      grid.classList.add('an-color-grid');
      Array.from(grid.querySelectorAll('.cfg-tpl-grad-row')).forEach(function (row) {
        var group = document.createElement('section'), heading = document.createElement('header');
        var line = row.querySelector('.an-cfield'), label = line.querySelector('.an-cfield-lab');
        var input = line.querySelector('input[type=color]'), toggle = line.querySelector('.an-gradchk');
        group.className = 'an-background-group'; heading.className = 'an-color-heading';
        var text = document.createElement('span'); text.textContent = /imgBg/.test(input.id) ? 'Bildhintergrund' : 'Seitenhintergrund';
        heading.appendChild(text); if (toggle) heading.appendChild(toggle);
        input.setAttribute('aria-label', text.textContent + ' · Grundfarbe');
        var second = row.querySelector('.cfg-tpl-grad-c2');
        if (second) {
          var secondField = document.createElement('label'), secondLabel = document.createElement('span');
          secondField.className = 'an-cfield'; secondLabel.className = 'an-cfield-lab'; secondLabel.textContent = 'Zweite Farbe';
          second.before(secondField); secondField.append(second, secondLabel);
        }
        label.textContent = 'Grundfarbe'; group.append(heading, row); colors.appendChild(group);
      });
      var extra = document.createElement('section'), extraTitle = document.createElement('h3'), extraGrid = document.createElement('div');
      extra.className = 'an-extra-color-group'; extraTitle.className = 'an-color-heading'; extraTitle.textContent = 'Kopf, Datum, Preisleiste & Fuß';
      extraGrid.className = 'an-color-grid';
      Array.from(colors.children).filter(function (node) { return node.classList.contains('an-cfield'); }).forEach(function (field) { extraGrid.appendChild(field); });
      if (extraGrid.children.length) { extra.append(extraTitle, extraGrid); colors.appendChild(extra); }
    });
    simpleBackgrounds(root);
    root.querySelectorAll('.an-cfield').forEach(function (field) {
      if (field.closest('.an-object-dialog,.an-object-inline,.an-background-group')) return;
      var parent = field.parentElement;
      if (parent.querySelectorAll(':scope>.an-cfield').length > 1) parent.classList.add('an-color-grid');
    });
    refreshColorValues(root);
    if (!root.dataset.colorValuesBound) {
      root.dataset.colorValuesBound = 'true';
      ['input','change'].forEach(function (type) { root.addEventListener(type, function () { queueMicrotask(function () { refreshColorValues(root); }); }); });
    }
    visualMarkers(root);
    compactPriceControls(root);
    plainPresets(root);
    var zoom = root.querySelector('.an-family-enlarge'), tools = root.querySelector('.an-designer-controls');
    if (zoom && tools) {
      tools.querySelectorAll('.an-family-enlarge').forEach(function (old) { if (old !== zoom) old.remove(); });
      tools.appendChild(zoom);
    }
  }
  function simpleBackgrounds(root) {
    var panel = designerFields(root, root.dataset.designer === 'homepage' ? 0 : 1);
    if (!panel) return;
    var base = root.querySelector('#hpang-gridBg,[id$="-wpBgColor"]');
    if (base && !base.closest('.an-background-group')) {
      var field = base.closest('.an-cfield'), group = document.createElement('section'), heading = document.createElement('h3');
      if (field) {
        group.className = 'an-background-group'; heading.className = 'an-color-heading'; heading.textContent = 'Seitenhintergrund';
        field.querySelector('.an-cfield-lab').textContent = 'Grundfarbe'; group.append(heading, field); panel.appendChild(group);
      }
    }
    var from = root.querySelector('[id$="-wpHeaderFrom"]');
    if (from && !from.closest('.an-background-group')) {
      var group = document.createElement('section'), heading = document.createElement('h3'), grid = document.createElement('div');
      group.className = 'an-background-group'; heading.className = 'an-color-heading'; heading.textContent = 'Kopfhintergrund · Verlauf';
      grid.className = 'an-color-grid';
      ['From','To','Dir'].forEach(function (suffix) {
        var input = root.querySelector('[id$="-wpHeader' + suffix + '"]'); if (input) grid.appendChild(input.closest('label'));
      });
      group.append(heading, grid); panel.appendChild(group);
    }
  }
  function nativeBackgrounds(root) {
    if (root.dataset.designer !== 'drinks') return;
    var panel = designerFields(root, 1);
    [['Seitenhintergrund','background','background'],['Bildhintergrund','decoration.image_background','image']].forEach(function (entry) {
      var base = root.querySelector('[data-style="' + entry[1] + '"]');
      if (!base || base.closest('.an-background-group')) return;
      var prefix = 'decoration.' + entry[2] + '_', toggle = root.querySelector('[data-style="' + prefix + 'gradient"]');
      var group = document.createElement('section'), heading = document.createElement('header'), options = document.createElement('div');
      group.className = 'an-background-group'; heading.className = 'an-color-heading'; heading.textContent = entry[0];
      options.className = 'an-background-options';
      if (toggle) {
        var field = toggle.closest('label'), label = field.querySelector('span'); if (label) label.textContent = 'Verlauf';
        heading.appendChild(field);
      }
      var field = base.closest('label'); field.querySelector('.an-cfield-lab').textContent = 'Grundfarbe';
      group.append(heading, field, options);
      ['color2','direction','pct'].forEach(function (key) {
        var control = root.querySelector('[data-style="' + prefix + key + '"]'); if (control) options.appendChild(control.closest('label'));
      });
      if (toggle) { options.hidden = !toggle.checked; toggle.addEventListener('change', function () { options.hidden = !toggle.checked; }); }
      panel.appendChild(group);
    });
  }
  function visualMarkers(root) {
    root.querySelectorAll('select[data-style=marker_type],select[data-style=marker_palette],select[id$=-savingsMarkerType],select[id$=-savingsPalette]').forEach(function (select) {
      var field = select.closest('label');
      if (!field) return;
      var picker = field.nextElementSibling;
      var palette = /palette/i.test(select.dataset.style || select.id);
      if (!picker || picker.dataset.markerFor !== (select.id || select.dataset.style)) {
        picker = document.createElement('fieldset'); picker.className = 'an-choice-group an-marker-picker' + (palette ? ' an-marker-palettes' : '');
        picker.dataset.markerFor = select.id || select.dataset.style;
        var legend = document.createElement('legend'); legend.textContent = palette ? 'Ersparnis-Farbwelt' : 'Ersparnis-Form';
        var choices = document.createElement('div'); choices.className = 'an-marker-choices';
        Array.from(select.options).forEach(function (option) {
          var button = document.createElement('button'); button.type = 'button'; button.dataset.markerChoice = option.value;
          var canvas = document.createElement('canvas'); canvas.width = 72; canvas.height = 60; canvas.setAttribute('aria-hidden', 'true');
          var entry = (palette ? markerPalettes : markerTypes).find(function (entry) { return entry[0] === option.value; });
          var label = document.createElement('span'); label.textContent = (entry ? entry[1] : option.textContent).replace(/\s*\(Zacken\)/, '');
          button.append(canvas, label); button.onclick = function () { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })); visualMarkers(root); };
          choices.appendChild(button);
        });
        picker.append(legend, choices); field.after(picker); field.classList.add('an-marker-legacy');
      }
      if (!cmsPaletteRenderer) cmsPaletteRenderer = window.WochenangeboteRenderer.create({ cfgGet: function () { return window.WochenangeboteRenderer.CFG_DEFAULTS; } });
      picker.querySelectorAll('button').forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.dataset.markerChoice === select.value));
        var canvas = button.querySelector('canvas'), ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (button.dataset.markerChoice) cmsPaletteRenderer.drawSavingsBurst(ctx,36,30,26,17,'−24%','plakat',{
          savingsMarkerType: palette ? 'starburst' : button.dataset.markerChoice, savingsPalette: palette ? button.dataset.markerChoice : 'harmonie', savingsScalePlakat:100 });
        if (palette && button.dataset.markerChoice) {
          var dot = button.querySelector('.an-marker-dot');
          if (!dot) { dot = document.createElement('i'); dot.className = 'an-marker-dot'; dot.setAttribute('aria-hidden','true'); button.prepend(dot); }
          var rgb = ctx.getImageData(36,12,1,1).data;
          dot.style.backgroundColor = 'rgb(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ')';
        }
      });
    });
  }
  function designerFields(root, index) {
    var panel = root.querySelector('[data-designer-panel="' + index + '"]');
    return panel && (panel.querySelector(':scope>details.an-desktop-group>.an-desktop-group-fields') || panel);
  }
  function pricePanel(root, fields, options) {
    var host = root.dataset.designer ? designerFields(root, 3)
      : root.querySelector('[data-action-fields=elements]') || root.querySelector('#an-style-controls');
    if (!host || !fields.length) return;
    /* Das Panel kann gerade in einem geöffneten Preis-Rahmen stecken. */
    var panel = host.querySelector('.an-price-panel') || root.querySelector('.an-price-panel');
    if (!panel) {
      panel = document.createElement('section'); panel.className = 'an-price-panel';
      panel.setAttribute('aria-label', 'Preisschildgestaltung');
      panel.innerHTML = '<h3>Preisschild</h3><p class="an-muted">Gilt für alle Preisschilder dieses '
        + (root.dataset.designer ? 'Standards' : 'Ausgabeziels') + '. Änderungen erscheinen direkt im Motiv.</p>'
        + '<div class="an-price-group" data-price-group="base"><h4>Vorlage und Form</h4><div class="an-fields" data-price-fields="base"></div></div>'
        + '<div class="an-price-group" data-price-group="colors"><h4>Farben</h4><div class="an-fields" data-price-fields="colors"></div></div>'
        + '<div class="an-price-group" data-price-group="fine"><h4>Form und Maße</h4><div class="an-fields" data-price-fields="fine"></div></div>'
        + '<div class="an-price-group" data-price-group="marker"><h4>Ersparnismarker</h4><div class="an-fields" data-price-fields="marker"></div></div>'
        + '<details data-price-settings="old"><summary>Stattpreis</summary><div class="an-fields" data-price-fields="old"></div></details>'
        + '<details data-price-settings="pos"><summary>Feineinstellungen · Position</summary><div class="an-fields" data-price-fields="pos"></div></details>';
      host.prepend(panel);
      if (options.reset) {
        var reset = document.createElement('button'); reset.type = 'button'; reset.dataset.priceReset = '';
        reset.textContent = 'Auf Vorlagenwert zurücksetzen';
        reset.onclick = function () {
          if (options.begin) options.begin();
          options.reset('price');
          if (options.end) options.end(true);
          if (root._objectProperties) root._objectProperties.syncValues();
        };
        panel.appendChild(reset);
      }
      ['input', 'change'].forEach(function (event) {
        panel.addEventListener(event, function () { queueMicrotask(function () { refreshPricePanel(root); }); });
      });
    }
    var added = false;
    fields.forEach(function (field) {
      if (panel.contains(field) || field.closest('.an-object-inline')) return;
      added = true;
      var control = field.querySelector('input,select,textarea'), key = control.dataset.style || control.dataset.cmsConfig || control.id || '';
      var compactLabels = {
        price_preset: 'Vorlage', price_shape: 'Form', price_size: 'Schriftgröße', color: 'Preisfarbe',
        price_background: 'Preisleiste', price_outline_color: 'Konturfarbe', old_price_color: 'Stattpreisfarbe',
        price_strike_color: 'Durchstreichung', old_price_size: 'Größe', old_price_font: 'Schrift',
        old_price_strike: 'Durchstreichung', 'decoration.price_radius': 'Ecken-Rundung',
        'decoration.price_skew': 'Neigung', 'decoration.price_scale': 'Größe',
        'decoration.price_dx': 'Position X', 'decoration.price_dy': 'Position Y'
      };
      var shortLabel = compactLabels[key];
      if (!shortLabel && /(?:tagPreset)$/i.test(key)) shortLabel = 'Vorlage';
      if (!shortLabel && /(?:tagShape)$/i.test(key)) shortLabel = 'Form';
      var caption = field.querySelector(':scope > span,:scope > .an-cfield-lab');
      if (caption && shortLabel) caption.textContent = shortLabel;
      if (/old_price_strike$|tagStrike$/i.test(key)) field.dataset.priceWide = 'true';
      var alias = /^(?:decoration\.price_bar_background|decoration\.price_bar_border)$/.test(key);
      if (alias) { field.dataset.priceAlias = 'true'; field.hidden = true; }
      var subgroup = M.propertyGroup(key, true);
      var group = subgroup === 'old' || subgroup === 'marker' ? subgroup
        : control.type === 'color' ? 'colors'
        : /(?:dx|dy)$|Anchor/i.test(key) ? 'pos'
        : /(?:preset|shape|scale)$/i.test(key) ? 'base' : 'fine';
      var ziel = panel.querySelector('[data-price-fields="' + group + '"]');
      ziel.appendChild(field);
      /* Die visuelle Marker-Auswahl (Canvas-Picker) gehört zu ihrem Auswahlfeld
         und zieht mit in das Preisschild-Panel. */
      var markerId = control.id || control.dataset.style;
      var picker = Array.from(root.querySelectorAll('.an-marker-picker')).find(function (candidate) {
        return candidate.dataset.markerFor === markerId;
      });
      if (picker) ziel.appendChild(picker);
    });
    var base = panel.querySelector('[data-price-fields="base"]');
    function order(field) {
      var control = field.querySelector('input,select');
      if (!control) return 99;
      var key = control.dataset.style || control.dataset.cmsConfig || control.id || '';
      return /preset$/i.test(key) ? 0 : /shape$/i.test(key) ? 1 : control.type === 'color' ? 2 : 3;
    }
    if (added) Array.from(base.children).sort(function (a, b) { return order(a) - order(b); }).forEach(function (field) { base.appendChild(field); });
    stackSliderValues(panel);
    var reset = panel.querySelector('[data-price-reset]');
    if (reset) reset.disabled = !options.canReset();
    refreshPricePanel(root);
  }
  function refreshPricePanel(root) {
    var panel = root.querySelector('.an-price-panel'); if (!panel) return;
    function key(control) { return control.dataset.style || control.dataset.cmsConfig || control.id || ''; }
    var controls = Array.from(panel.querySelectorAll('input,select'));
    var available = controls.filter(function (control) { return control.closest('label').dataset.objectUnavailable !== 'true'; });
    var shape = available.find(function (control) { return /(?:price_shape|tagShape)$/i.test(key(control)); });
    var preset = available.find(function (control) { return /(?:price_preset|tagPreset)$/i.test(key(control)); });
    var image = preset && preset.value === 'price-image' || shape && shape.value === 'price-image';
    var strike = controls.find(function (control) { return /old_price_strike$/i.test(key(control)); });
    var objectGroup = panel.closest('.an-object-inline[data-priced]')?.dataset.objectGroup;
    var subgroup = objectGroup === 'old' || objectGroup === 'marker' ? objectGroup : '';
    controls.forEach(function (control) {
      var field = control.closest('label'), id = key(control);
      var hidden = !!field.dataset.priceAlias || field.dataset.objectUnavailable === 'true' || field.classList.contains('an-marker-legacy');
      if (subgroup) hidden = hidden || M.propertyGroup(id, true) !== subgroup;
      if (/radius$/i.test(id)) hidden = hidden || image || !!shape && !['rect', 'round', 'rounded'].includes(shape.value);
      if (/price_strike_color|priceStrikeColor/i.test(id)) hidden = hidden || !!strike && strike.value === 'none';
      field.hidden = hidden;
    });
    panel.querySelectorAll('details').forEach(function (details) {
      details.hidden = !Array.from(details.querySelectorAll('label')).some(function (field) { return !field.hidden; });
    });
    panel.querySelectorAll('.an-price-group').forEach(function (group) {
      group.hidden = !Array.from(group.querySelectorAll('label')).some(function (field) { return !field.hidden; })
        && !(group.querySelector('.an-marker-picker') && (!subgroup || subgroup === 'marker'));
    });
    panel.querySelectorAll(':scope>p,[data-price-reset]').forEach(function (node) { node.hidden = !!subgroup; });
    /* Nur die Eigenschaften des gewählten Objekts zeigen: Preisschild, Stattpreis und Ersparnismarker sind getrennte Objekte. */
    var activePanel = root.querySelector('.an-object-inline[data-priced]:not([hidden])');
    var activeGroup = activePanel && panel.closest('.an-object-inline') === activePanel ? activePanel.dataset.objectGroup : '';
    var allowed = { price: ['base', 'colors', 'fine', 'pos'], marker: ['marker'], old: ['old'] }[activeGroup];
    if (allowed) {
      panel.querySelectorAll('.an-price-group[data-price-group],details[data-price-settings]').forEach(function (section) {
        var name = section.dataset.priceGroup || section.dataset.priceSettings;
        if (!allowed.includes(name)) section.hidden = true;
      });
    }
    panel.classList.toggle('an-price-scoped', !!allowed);
    stackSliderValues(panel);
    /* Felder wurden ins Panel verschoben: leergewordene Rahmen samt Überschrift ausblenden. */
    root.querySelectorAll('.cms-card,fieldset').forEach(function (box) {
      if (box.closest('.an-price-panel,.an-object-inline')) return;
      var hasControls = !!box.querySelector('input,select,textarea,button');
      if (!hasControls) { box.hidden = true; box.dataset.emptied = 'true'; }
      else if (box.dataset.emptied) { box.hidden = false; delete box.dataset.emptied; }
    });
    refreshColorValues(root);
  }
  function compactPriceControls(root) {
    var panel = designerFields(root, 3);
    if (!panel || root.dataset.designer === 'homepage' || /^week-/.test(root.dataset.designer || '')) return;
    var fine = designerFields(root, 2), colors = designerFields(root, 1);
    panel.querySelectorAll('input,select').forEach(function (control) {
      if (control.closest('.an-price-panel') || M.propertyGroup(control.dataset.style || control.id || '') === 'price') return;
      var field = control.closest('label'); if (!field || field.querySelectorAll('input,select').length !== 1) return;
      if (control.type === 'color') {
        var extra = colors.querySelector('.an-legacy-colors');
        if (!extra) {
          extra = document.createElement('section'); extra.className = 'an-extra-color-group an-legacy-colors';
          extra.innerHTML = '<h3 class="an-color-heading">Dekoration · zusätzliche Originalfarben</h3><div class="an-color-grid"></div>'; colors.appendChild(extra);
        }
        extra.querySelector('.an-color-grid').appendChild(field);
      } else if (fine && M.propertyGroup(control.dataset.style || control.id || '') === 'image') {
        var images = fine.querySelector('.an-fine-images');
        if (!images) {
          images = document.createElement('fieldset'); images.className = 'an-choice-group an-fine-images';
          images.innerHTML = '<legend>Bild</legend>'; fine.appendChild(images);
        }
        images.appendChild(field);
      }
    });
    panel.querySelectorAll('fieldset').forEach(function (fieldset) {
      if (!fieldset.querySelector('input,select,button')) fieldset.hidden = true;
    });
    panel.querySelectorAll('div').forEach(function (node) {
      if (!node.querySelector('input,select,button,summary,a,canvas') && /^(?:🎨\s*)?(?:Deko|Preisschild)-Farben$/i.test(node.textContent.trim()))
        node.classList.add('an-empty-design-group');
    });
  }
  function plainPresets(root) {
    var panel = root.querySelector('[data-designer-panel="4"]'); if (!panel) return;
    panel.querySelectorAll('[data-action=cfgPresetSave],[data-action=wpPresetSave]').forEach(function (button) {
      if (button.closest('.an-preset-create')) return;
      var header = button.parentElement, manager = header.parentElement;
      manager.classList.add('an-preset-manager');
      var field = document.createElement('label'), input = document.createElement('input'), caption = document.createElement('span');
      field.className = 'an-field'; caption.textContent = 'Vorlagenname'; input.maxLength = 80; input.dataset.globalPresetName = button.dataset.section;
      field.append(caption, input);
      header.replaceChildren(field, button); header.className = 'an-preset-create';
    });
    var heading = panel.querySelector('.an-own-presets>h3'), nestedLegend = panel.querySelector('.an-own-presets>fieldset>legend');
    if (heading && nestedLegend) heading.hidden = true;
  }
  // Slider-Zeilen 1:1 nach Entwurf: Kartenzeile = Label links · Slider · Wert rechts.
  function restyleSliderRows(panel) {
    panel.querySelectorAll('input[type=range]').forEach(function (range) {
      if (/pct/i.test(range.id || '')) return;
      if (range.closest('.an-quickbar,.an-quick,.an-gradopts,.cfg-tpl-grad-opts,.an-image-tools,.an-nudge,.hcfg-grad-opts')) return;
      var label = range.closest('label');
      if (range.closest('.an-preview-properties')) return;
      var row = label || range.parentElement;
      if (row.dataset.srow) return;
      if (row !== label && row.parentElement !== label && row !== range.parentElement) return;
      row.dataset.srow = 'true';
      row.classList.add('an-srow');
      if (row !== label) {
        var slider = document.createElement('span'); slider.className = 'an-srow-slider';
        var out = range.nextElementSibling; range.before(slider); slider.appendChild(range);
        if (out && out.matches('output,span')) slider.appendChild(out);
      }
      else if (range.parentElement) {
        // Slider + Wertausgabe in einem gemeinsamen Span halten: So bleibt die
        // Zeile im Einstellungspanel horizontal und im Objekt-Dialog gestapelt
        // (Label oben, Slider daneben), ohne dass die Spaltenbreite zur Hoehe wird.
        var slider = document.createElement('span'); slider.className = 'an-srow-slider';
        range.parentElement.insertBefore(slider, range);
        var out = range.nextElementSibling;
        slider.appendChild(range);
        if (out && out.tagName === 'OUTPUT') slider.appendChild(out);
      }
      var head = row.childNodes[0];
      while (head && head.nodeType === 3 && !head.textContent.trim()) head = head.nextSibling;
      if (head && head.nodeType === 3) {
        var lab = document.createElement('span'); lab.className = 'an-srow-lab'; lab.textContent = head.textContent.trim();
        row.removeChild(head); row.insertBefore(lab, row.firstChild);
      } else if (head && head.nodeType === 1 && (head.tagName === 'SPAN' || head.tagName === 'LABEL') && !head.classList.contains('an-srow-lab')) {
        head.classList.add('an-srow-lab');
      }
    });
  }
  /* Mockup „Preisschild-Panel“: im Panel und in den Objekt-Rahmen steht der
     Slider-Wert rechts in der Beschriftungszeile, der Slider darunter in voller
     Breite. Außerhalb dieser Bereiche bleibt die einzeilige Kartenzeile. */
  function stackSliderValues(scope) {
    scope.querySelectorAll('.an-price-panel label.an-srow, .an-object-inline .an-object-grid label.an-srow').forEach(function (row) {
      var slider = row.querySelector('.an-srow-slider');
      if (!slider) return;
      var wrapper = slider.parentElement;
      var output = row.querySelector('output[data-style-value],[id$="-val"]');
      if (slider.parentElement !== row) row.appendChild(slider);
      if (output) { output.classList.add('an-srow-value'); row.appendChild(output); }
      if (wrapper !== row && !wrapper.children.length && !wrapper.textContent.trim()) wrapper.remove();
    });
  }
  function unstackSliderValues(root) {
    root.querySelectorAll('label.an-srow').forEach(function (row) {
      if (row.closest('.an-price-panel,.an-object-inline')) return;
      var output = row.querySelector(':scope>output[data-style-value]');
      var slider = row.querySelector('.an-srow-slider');
      if (output && slider) slider.appendChild(output);
    });
  }
  // Farb-Karten (Plakat/Flyer) 1:1 nach Entwurf: Zeile = Swatch · Label · Verlauf,
  // Verlauf-Optionen als eingerückte Leiste mit zweiter Farbe, Reset in den Sektionskopf.
  function restyleColorGrids(panel) {
    panel.querySelectorAll('.hcfg-grad-row').forEach(function (row) {
      if (row.dataset.restyled) return;
      var heading = row.firstElementChild, caption = heading.querySelector('span');
      var input = row.querySelector('#hcfg-' + row.dataset.key);
      var toggle = heading.querySelector('label'), options = row.querySelector('.hcfg-grad-opts');
      var field = document.createElement('label'), name = caption.textContent.trim();
      field.className = 'an-cfield'; field.htmlFor = input.id;
      caption.classList.add('an-cfield-lab'); field.append(input, caption);
      var second = row.querySelector('.hcfg-grad-c2');
      if (options) {
        options.classList.add('an-gradopts');
        var secondField = document.createElement('label'), secondCaption = document.createElement('span');
        secondField.className = 'an-cfield'; secondField.htmlFor = second.id;
        secondCaption.className = 'an-cfield-lab'; secondCaption.textContent = 'Zweite Farbe';
        second.setAttribute('aria-label', name + ' · Zweite Farbe');
        secondField.append(second, secondCaption); options.prepend(secondField);
        options.querySelector('select').setAttribute('aria-label', name + ' · Richtung');
        options.querySelector('input[type=range]').setAttribute('aria-label', name + ' · Farbstopp');
      }
      row.replaceChildren(field);
      if (toggle) {
        toggle.classList.add('an-gradchk');
        toggle.querySelector('input').setAttribute('aria-label', name + ' · Verlauf');
        row.appendChild(toggle);
      }
      if (options) row.appendChild(options);
      row.classList.add('an-color-option');
      row.parentElement.classList.add('an-color-options');
      row.dataset.restyled = 'true';
    });
    panel.querySelectorAll('#cfg-tpl-plakat-colors>div,#cfg-tpl-flyer-colors>div').forEach(function (grid) {
      if (grid.dataset.restyled) return;
      grid.dataset.restyled = 'true';
      grid.classList.add('an-cgrid');
      Array.prototype.slice.call(grid.children).forEach(function (node) {
        if (node.matches('label') && node.querySelector('input[type=color]')) {
          var head = node.childNodes[0];
          if (head && head.nodeType === 3) {
            var lab = document.createElement('span'); lab.className = 'an-cfield-lab'; lab.textContent = head.textContent.trim();
            node.removeChild(head); node.appendChild(lab);
          }
          node.classList.add('an-cfield');
          var toggle = node.querySelector('.cfg-tpl-grad-toggle');
          if (toggle) toggle.closest('label').classList.add('an-gradchk');
        } else if (node.classList.contains('cfg-tpl-grad-row')) {
          var headRow = node.querySelector(':scope>div');
          var strip = headRow && headRow.nextElementSibling;
          var opts = node.querySelector('.cfg-tpl-grad-opts');
          if (!headRow || !strip) return;
          var input = strip.querySelector('input[type=color]:not(.cfg-tpl-grad-c2)');
          var c2 = strip.querySelector('.cfg-tpl-grad-c2');
          var gradLabel = headRow.querySelector('label');
          var labText = headRow.querySelector('span') ? headRow.querySelector('span').textContent.trim() : '';
          var line = document.createElement('div'); line.className = 'an-cfield';
          if (input) line.appendChild(input);
          var lab = document.createElement('span'); lab.className = 'an-cfield-lab'; lab.textContent = labText;
          line.appendChild(lab);
          if (gradLabel) { gradLabel.classList.add('an-gradchk'); line.appendChild(gradLabel); }
          if (opts) {
            opts.classList.add('an-gradopts');
            if (c2) opts.insertBefore(c2, opts.firstChild);
            node.replaceChildren(line, opts);
          } else node.replaceChildren(line);
        } else if (node.matches('button')) {
          node.classList.add('an-creset');
        }
      });
    });
  }
  function moveColorResets(root) {
    root.querySelectorAll('.an-creset').forEach(function (button) {
      var fieldset = button.closest('fieldset');
      if (!fieldset) return;
      var legend = fieldset.querySelector(':scope>legend');
      if (legend && button.parentElement !== legend) legend.appendChild(button);
    });
  }
  function compactDesignNavigation(panel) {
    var header = panel.querySelector('.an-design-header'), toolbar = header.firstElementChild, nav = header.children[1];
    nav.classList.add('an-design-nav');
    var location = document.createElement('div'), button = document.createElement('button'), popup = document.createElement('div'), destinations = new Map();
    location.className = 'an-design-location';
    button.type = 'button'; button.className = 'an-design-location-btn';
    button.setAttribute('aria-haspopup', 'listbox');
    popup.className = 'an-action-popover an-design-locations'; popup.popover = 'auto'; popup.id = 'an-design-locations-' + (++helpId);
    popup.setAttribute('role', 'listbox'); popup.setAttribute('aria-label', 'Designbereich');
    button.setAttribute('popovertarget', popup.id);
    button.innerHTML = '<span class="an-loc-glyph" aria-hidden="true"></span><span data-location-label>Designbereich</span><svg aria-hidden="true" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>';
    var pickerHead = document.createElement('header'), pickerFoot = document.createElement('p');
    pickerHead.className = 'an-loc-head';
    pickerHead.innerHTML = '<div><strong>Designbereich wählen</strong><small>Vorgaben für deine Ausgaben</small></div><button type="button" aria-label="Bereichsauswahl schließen">×</button>';
    pickerHead.querySelector('button').onclick = function () { popup.hidePopover(); button.focus(); };
    pickerFoot.className = 'an-loc-foot';
    pickerFoot.textContent = 'Designvorgaben · einzelne Aktionen bleiben unverändert';
    popup.appendChild(pickerHead);
    function glyph(key) {
      key = key.split('/').pop();
      var type = /drinks/.test(key) ? 'drinks' : /flyer|print/.test(key) ? 'print'
        : /plakat/.test(key) ? 'poster' : /wp/.test(key) ? 'week'
          : /hpang/.test(key) ? 'special' : /home|hp/.test(key) ? 'web' : 'shared';
      var paths = {
        drinks: '<path d="M10 3h4M10 6h4M10 3v5l-3 4v7a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-7l-3-4V3M7 13h10M7 17h10"/>',
        print: '<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2ZM9 3v16M15 5v16"/>',
        poster: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 9h5M8 17l3-4 5 5M8 19h8"/>',
        week: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 11h18M7 15h3M14 15h3M7 18h3"/>',
        special: '<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4ZM20 2v4M18 4h4"/>',
        web: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 9v11M12 13h5M12 16h3"/>',
        shared: '<path d="M4 6h16M4 12h16M4 18h16"/><rect x="7" y="4" width="3" height="4" rx="1"/><rect x="14" y="10" width="3" height="4" rx="1"/><rect x="8" y="16" width="3" height="4" rx="1"/>'
      };
      return '<span class="an-loc-glyph an-loc-' + type + '" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + paths[type] + '</svg></span>';
    }
    location.appendChild(button); toolbar.insertBefore(location, toolbar.children[1]); header.appendChild(popup);
    var observer = new MutationObserver(sync);
    observer.observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'] });
    nav.querySelectorAll('[data-id]').forEach(function (top) {
      var section = panel.querySelector('#cms-' + top.dataset.id), subnav = section && section.querySelector(':scope>.cfg-section-nav');
      var group = document.createElement('div'), heading = document.createElement('div'), grid = document.createElement('div');
      group.className = 'an-loc-group';
      group.setAttribute('role', 'group');
      var groupLabel = top.textContent.replace(/^[^\p{L}\p{N}]+/u, '').trim();
      group.setAttribute('aria-label', groupLabel);
      heading.className = 'an-loc-heading'; heading.textContent = groupLabel;
      grid.className = 'an-loc-grid'; group.append(heading, grid);
      popup.appendChild(group);
      if (subnav) observer.observe(subnav, { subtree: true, attributes: true, attributeFilter: ['class'] });
      var children = subnav ? Array.from(subnav.querySelectorAll('button[data-id]')) : [null];
      children.forEach(function (sub) {
        var item = document.createElement('button'), key = top.dataset.id + (sub ? '/' + sub.dataset.id : '');
        item.type = 'button'; item.className = 'an-loc-item'; item.dataset.value = key;
        item.setAttribute('role', 'option');
        var title = sub ? sub.textContent.replace(/^[^\p{L}\p{N}]+/u, '').trim() : groupLabel;
        item.setAttribute('aria-label', 'Vorgabe: ' + title);
        item.innerHTML = glyph(key);
        var caption = document.createElement('span'); caption.className = 'an-loc-name'; caption.textContent = title;
        item.appendChild(caption);
        var check = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        check.setAttribute('viewBox', '0 0 24 24'); check.setAttribute('width', '14'); check.setAttribute('height', '14');
        check.setAttribute('fill', 'none'); check.setAttribute('stroke', 'currentColor'); check.setAttribute('stroke-width', '3');
        check.setAttribute('aria-hidden', 'true'); check.style.visibility = 'hidden'; check.innerHTML = '<path d="M20 6L9 17l-5-5"/>';
        item.appendChild(check);
        var entry = { top: top, sub: sub, item: item, check: check, title: title, glyph: glyph(key) };
        item.onclick = function () {
          popup.hidePopover(); entry.top.click(); if (entry.sub) entry.sub.click();
        };
        grid.appendChild(item); destinations.set(key, entry);
      });
    });
    popup.appendChild(pickerFoot);
    popup.addEventListener('keydown', function (event) {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      var items = Array.from(popup.querySelectorAll('[role=option]')), index = items.indexOf(document.activeElement);
      var next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : ((index < 0 ? (event.key === 'ArrowDown' ? -1 : 0) : index) + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
      items[next].focus();
    });
    function sync() {
      var current = null;
      destinations.forEach(function (entry, key) {
        var active = entry.top.classList.contains('active') && (!entry.sub || entry.sub.classList.contains('active'));
        entry.item.classList.toggle('active', active);
        entry.item.setAttribute('aria-selected', String(active));
        entry.check.style.visibility = active ? 'visible' : 'hidden';
        if (active) current = entry;
      });
      if (current) {
        button.querySelector('[data-location-label]').textContent = 'Vorgabe: ' + current.title;
        button.querySelector('.an-loc-glyph').outerHTML = current.glyph;
      }
      fitShell();
    }
    popup.addEventListener('toggle', function () {
      var open = popup.matches(':popover-open');
      button.setAttribute('aria-expanded', String(open));
      if (open) {
        placePopover(button, popup);
        (popup.querySelector('[aria-selected=true]') || popup.querySelector('[role=option]')).focus({ preventScroll: true });
      }
    });
    var optionsButton = document.createElement('button'), optionsPopup = document.createElement('div');
    optionsButton.type = 'button'; optionsButton.className = 'an-icon-action an-design-options-toggle'; iconButton(optionsButton, 'more');
    optionsButton.setAttribute('aria-label', 'Designoptionen und Hilfe'); optionsButton.title = 'Designoptionen und Hilfe';
    optionsPopup.className = 'an-action-popover an-design-options'; optionsPopup.popover = 'auto'; optionsPopup.id = 'an-design-options-' + (++helpId);
    optionsButton.setAttribute('popovertarget', optionsPopup.id);
    var compact = toolbar.querySelector('.cms-switch'), generalHelp = toolbar.querySelector('.an-header-help');
    if (compact) optionsPopup.appendChild(compact);
    if (generalHelp) {
      generalHelp.querySelectorAll('.an-help-button').forEach(function (help) { help.textContent = help.getAttribute('aria-label').replace(/^Hinweis:\s*/, ''); });
      optionsPopup.appendChild(generalHelp);
    }
    var oldHelp = toolbar.querySelector('h3>span');
    if (oldHelp) {
      var help = document.createElement('button'); help.type = 'button'; help.textContent = 'Hilfe zum Designeditor';
      help.onclick = function () { optionsPopup.hidePopover(); oldHelp.click(); };
      oldHelp.hidden = true; optionsPopup.appendChild(help);
    }
    toolbar.insertBefore(optionsButton, toolbar.querySelector('[data-workspace-fullscreen]')); header.appendChild(optionsPopup);
    optionsPopup.addEventListener('toggle', function () { if (optionsPopup.matches(':popover-open')) placePopover(optionsButton, optionsPopup); });
    var menu = document.getElementById('cmsneu-menue-btn'), menuMarker = document.createComment('design-menu-home');
    if (menu) menu.before(menuMarker);
    function fitShell() {
      if (panel.clientWidth) panel.classList.toggle('an-design-narrow', panel.clientWidth < 612);
      var mobile = panel.clientWidth && innerWidth < 600 && Array.from(panel.querySelectorAll('[data-designer]')).some(function (node) { return node.checkVisibility(); });
      /* Styleguide: auf dem Telefon sitzt der Zoom in der Kontextzeile neben der Zielauswahl, nicht ueber dem Motiv. */
      panel.querySelectorAll('.an-designer-preview').forEach(function (preview) {
        var bar = preview._zoombar, owner = preview.closest('[data-designer]');
        if (!bar || !owner) return;
        var inHeader = !!mobile && owner.dataset.designerSheet === 'true' && owner.checkVisibility();
        if (inHeader && bar.parentElement !== toolbar) { toolbar.insertBefore(bar, optionsButton); if (preview._pictureView) preview._pictureView.size(); }
        else if (!inHeader && bar.parentElement === toolbar) { preview.prepend(bar); if (preview._pictureView) preview._pictureView.size(); }
      });
      if (menu) {
        if (mobile && menu.parentElement !== toolbar) toolbar.prepend(menu);
        else if (!mobile && menuMarker.parentNode && menu.parentNode !== menuMarker.parentNode) menuMarker.after(menu);
      }
      document.body.classList.toggle('an-global-design-mobile', !!mobile);
    }
    var shellState = new MutationObserver(fitShell); shellState.observe(panel, { attributes:true, attributeFilter:['style'] });
    observer.observe(panel, { attributes:true, attributeFilter:['style'] });
    var size = new ResizeObserver(fitShell);
    panel.addEventListener('an-workspace-ready', fitShell);
    size.observe(panel); sync();
  }
  function pictureViewport(preview, controls) {
    if (!preview._pictureView) {
      var frame = document.createElement('div'), paper = document.createElement('div');
      frame.className = 'an-designer-frame'; paper.className = 'an-designer-paper';
      while (preview.firstChild) paper.appendChild(preview.firstChild);
      frame.appendChild(paper); preview.appendChild(frame);
      /* Die Zoomstufe lebt in einer nicht eingebundenen Auswahl; bedient wird sie über die Zoomleiste. */
      var zoom = document.createElement('select');
      zoom.innerHTML = '<option value="fit">Einpassen</option><option value="0.25">25 %</option><option value="0.5">50 %</option><option value="0.75">75 %</option>'
        + '<option value="1">100 %</option><option value="1.25">125 %</option><option value="1.5">150 %</option><option value="2">200 %</option>'
        + '<option value="2.5">250 %</option><option value="3">300 %</option><option value="4">400 %</option>';
      var zoombar = document.createElement('div'); zoombar.className = 'an-zoombar';
      zoombar.innerHTML = '<button type="button" data-zoom-out aria-label="Vorschau verkleinern" title="Verkleinern">&minus;</button>'
        + '<output aria-live="polite" aria-label="Aktuelle Vorschaugröße">100 %</output>'
        + '<button type="button" data-zoom-in aria-label="Vorschau vergrößern" title="Vergrößern">+</button>'
        + '<button type="button" data-zoom-fit aria-label="Vorschau einpassen" title="Vorschau an die Oberfläche anpassen">Einpassen</button>'
        + '<button type="button" data-zoom-menu aria-haspopup="menu" aria-label="Werkzeuge zum gewählten Element" title="Ausrichten und Eigenschaften">⋯</button>';
      preview.insertBefore(zoombar, preview.firstElementChild);
      var out = zoombar.querySelector('output');
      preview._zoombar = zoombar;
      out.title = 'Vorschau einpassen'; out.onclick = function () { zoom.value = 'fit'; zoom.onchange(); };
      var steps = [.25, .5, .75, 1, 1.25, 1.5, 2, 2.5, 3, 4];
      function currentScale() {
        var width = paper.offsetWidth, height = paper.offsetHeight;
        if (!width || !height || !preview.clientWidth || !preview.clientHeight) return 1;
        return zoom.value === 'fit' ? Math.min((preview.clientWidth - 16) / width, (preview.clientHeight - fitPad()) / height, 1) : Number(zoom.value);
      }
      function fitPad() {
        var box = zoombar.parentElement === preview ? zoombar.getBoundingClientRect() : { height: 0 };
        var pad = 16 + (box.height ? box.height + 8 : 0);
        var bar = preview.querySelector(':scope>.an-output-bar');
        if (bar && !bar.hidden) pad += bar.offsetHeight + 8;
        return pad;
      }
      function step(direction) {
        var scale = currentScale(), value = null;
        if (direction > 0) {
          for (var i = 0; i < steps.length; i++) if (steps[i] > scale + .005) { value = steps[i]; break; }
        } else {
          for (var n = steps.length - 1; n >= 0; n--) if (steps[n] < scale - .005) { value = steps[n]; break; }
        }
        if (value && Array.prototype.some.call(zoom.options, function (option) { return option.value === String(value); })) {
          zoom.value = String(value); zoom.onchange();
        }
      }
      zoombar.querySelector('[data-zoom-in]').onclick = function () { step(1); };
      zoombar.querySelector('[data-zoom-out]').onclick = function () { step(-1); };
      zoombar.querySelector('[data-zoom-fit]').onclick = function () { zoom.value = 'fit'; zoom.onchange(); };
      zoombar.querySelector('[data-zoom-menu]').onclick = function () {
        var stufe = Array.from(preview.querySelectorAll('.an-stage')).find(function (node) {
          return node.getClientRects().length && node._previewMenu;
        });
        if (!stufe) return;
        var box = this.getBoundingClientRect();
        if (stufe._previewMenu.close && stufe._previewMenu.close()) return;
        stufe._previewMenu.open(box.left, box.bottom + 6);
      };
      function size() {
        if (!preview.clientWidth || !preview.clientHeight) return;
        var width = paper.offsetWidth, height = paper.offsetHeight;
        if (!width || !height) return;
        var scale = zoom.value === 'fit' || !zoom.value ? Math.min((preview.clientWidth - 16) / width, (preview.clientHeight - fitPad()) / height, 1) : Number(zoom.value);
        paper.style.transform = 'scale(' + scale + ')';
        paper.style.setProperty('--an-picture-scale', scale);
        frame.style.width = width * scale + 'px'; frame.style.height = height * scale + 'px';
        out.textContent = Math.round(scale * 100) + ' %';
      }
      zoom.onchange = function () { preview.scrollTop = 0; preview.scrollLeft = 0; size(); };
      var observer = new ResizeObserver(size); observer.observe(preview); observer.observe(paper);
      preview._pictureView = { size: size, destroy: function () { observer.disconnect(); } };
    }
    preview.classList.add('an-preview', 'an-designer-preview');
    preview.tabIndex = 0; preview.setAttribute('aria-label', 'Live-Vorschau · unabhängig scrollen');
    return preview._pictureView;
  }
  function previewTools(preview) {
    if (!preview._workspaceTools) {
      var tools = document.createElement('div'); tools.className = 'an-preview-options';
      Array.from(preview.children).forEach(function (node) {
        if (node.classList.contains('an-preview-head') || /Live-Vorschau/.test(node.textContent) && !node.querySelector('button,img,canvas')) node.remove();
        else if (node.matches('.an-tabs,p,button') || node.querySelector('.hpang-view-btn')) tools.appendChild(node);
      });
      preview._workspaceTools = tools;
    }
    return preview._workspaceTools;
  }
  function organizeDesignerFields(root) {
    if (root.dataset.designerNavigation !== 'objects') return;
    var look = designerFields(root, 1), elements = designerFields(root, 2);
    var library = elements.querySelector('[data-object-library]');
    if (!library) { library = document.createElement('div'); library.dataset.objectLibrary = ''; library.hidden = true; elements.appendChild(library); }
    root.querySelectorAll('[data-style],[data-cms-config],input[id^="cfg-"],select[id^="cfg-"]').forEach(function (control) {
      if (control.closest('.an-object-inline,.an-price-panel,.an-direct-tools,.an-family,.an-palette-group,.an-legacy-template')) return;
      var field = control.closest('label'), source = control.closest('[data-designer-panel]');
      if (!field || !source || field.querySelectorAll('input,select,textarea').length !== 1) return;
      var group = M.propertyGroup(control.dataset.style || control.dataset.cmsConfig || control.id || '');
      if (group) library.appendChild(field);
      else if (!group && ['2', '3'].includes(source.dataset.designerPanel)) look.appendChild(field);
    });
  }
  function organizeActionFields(root) {
    if (root.dataset.actionNavigation !== 'objects') return;
    var controls = root.querySelector('#an-style-controls');
    if (!controls) return;
    var look = controls.querySelector('[data-action-fields=look]'), elements = controls.querySelector('[data-action-fields=elements]');
    if (!look) {
      look = document.createElement('div'); look.dataset.actionFields = 'look';
      elements = document.createElement('div'); elements.dataset.actionFields = 'elements';
      while (controls.firstChild) look.appendChild(controls.firstChild);
      controls.append(look, elements);
    }
    look.querySelectorAll('input,select,textarea').forEach(function (control) {
      var field = control.closest('label');
      if (!field || field.querySelectorAll('input,select,textarea').length !== 1) return;
      if (M.propertyGroup(control.dataset.style || control.dataset.cmsConfig || control.id || '')) elements.appendChild(field);
    });
  }
  function mountShared(root, preview, actions, changes) {
    var body = root.querySelector('.an-shared-body');
    if (!body) {
      body = document.createElement('div'); body.className = 'an-shared-body';
      while (root.firstChild) body.appendChild(root.firstChild);
      root.appendChild(body); root.classList.add('an-shared-settings');
    }
    body.prepend(previewTools(preview)); pictureViewport(preview, body);
    root.appendChild(actions);
    changes.bind(actions, root);
  }
  function workspace(root, options) {
    if (!window.AngeboteUI || typeof window.AngeboteUI.workspace !== 'function') {
      throw new Error('AngeboteUI.workspace must be loaded before mounting a design workspace.');
    }
    return window.AngeboteUI.workspace(root, options, {
      previewTools: previewTools,
      pictureViewport: pictureViewport,
      split: split,
      compactHelp: compactHelp,
      expandGroups: expandGroups,
      restyleColorRows: restyleColorRows,
      restyleSliderRows: restyleSliderRows,
      restyleCheckRows: restyleCheckRows,
      harmonizeColors: harmonizeColors,
      refreshColorValues: refreshColorValues,
      refreshDesignContext: refreshDesignContext,
      onError: function (error) { M.error(error); }
    });
  }
  function refreshDesignContext(root) {
    var status = root && root.querySelector('[data-design-context]');
    if (!status) return;
    var info = root._designContextProvider ? root._designContextProvider() : null;
    var button = root.querySelector('[data-design-load-standard]');
    if (!info) {
      status.textContent = '';
      if (button) button.hidden = true;
      var context = status.closest('.an-design-context');
      if (context) context.hidden = true;
      return;
    }
    var context = status.closest('.an-design-context');
    if (context) context.hidden = false;
    var source = info.name
      ? info.sessionLoaded
        ? 'Eigene Vorlage: ' + info.name + (info.changed ? ' (verändert)' : '')
        : 'Standard · aus Vorlage „' + info.name + '“' + (info.changed ? ' (verändert)' : '')
      : info.changed ? 'Ungespeicherte Änderungen' : 'Gespeichert';
    status.textContent = [info.area, info.layout ? 'Aussehen: ' + info.layout : '', source].filter(Boolean).join(' · ');
    var hint = status.parentElement.querySelector('[data-save-hint]');
    if (!hint) { hint = document.createElement('small'); hint.dataset.saveHint = ''; status.after(hint); }
    hint.textContent = info.preset
      ? 'Speichern aktualisiert nur die Vorlage „' + info.preset + '“. Der Standard für neue Angebote bleibt unverändert.'
      : 'Als Standard speichern: gilt für neue Angebote, bestehende Aktionen bleiben unverändert.';
    hint.hidden = true; status.title = hint.textContent;
    var standardSave = status.parentElement.querySelector('[data-design-save-standard]');
    if (!standardSave) {
      standardSave = document.createElement('button'); standardSave.type = 'button';
      standardSave.dataset.designSaveStandard = ''; standardSave.textContent = 'Als Standard speichern';
      (button || status).after(standardSave);
    }
    standardSave.hidden = !info.preset || typeof info.saveStandard !== 'function';
    var primary = root.querySelector('.an-designer-save>.an-primary,.an-compact-actions>.an-primary');
    if (primary && primary.id !== 'an-save') primary.textContent = info.preset ? 'Vorlage speichern' : 'Als Standard speichern';
    if (primary && primary.id !== 'an-save') primary.title = info.preset ? 'Speichert die Vorlage „' + info.preset + '“' : 'Speichert den Standard für neue Angebote';
    if (button) button.hidden = typeof root._designStandardLoader !== 'function';
  }
  function mountCms(root, preview, actions, kind, history, context) {
    captureFields(root, kind);
    if (context) {
      root._designContextProvider = context.read;
      root._designStandardLoader = context.loadStandard;
    }
    if (root.dataset.designer) {
      root.querySelector('.an-designer-workspace').appendChild(preview);
      var viewHost = root.querySelector('[data-workspace-panel=view]') || root.querySelector('.an-designer-controls');
      viewHost.appendChild(preview._workspaceTools);
      pictureViewport(preview, viewHost);
      root.querySelector('.an-designer-settings').appendChild(actions);
      history.bind(actions, root);
      refreshDesignContext(root);
      moveColorResets(root);
      return;
    }
    var original = root.firstElementChild, groups = [[], [], [], [], []];
    Array.from(original.children).forEach(function (node) {
      if (node.classList.contains('cms-card')) {
        var header = node.querySelector('.cms-card-header'), body = node.querySelector('.cms-card-body');
        var title = header.textContent.trim(), section = document.createElement('fieldset');
        section.className = 'an-choice-group';
        if (body.classList.contains('cfg-anchor-grid')) section.classList.add('cfg-anchor-grid');
        var legend = document.createElement('legend'); legend.textContent = title;
        section.appendChild(legend);
        while (body.firstChild) section.appendChild(body.firstChild);
        var index = /Vorlage/.test(title) ? 0 : /Farben/.test(title) ? 1
          : /Preisschild und Marker|Position|Bezeichnung/.test(title) ? 2 : 3;
        groups[index].push(section);
      } else if (node.querySelector('[data-action=cfgPresetSave]') || node.querySelector('[onclick*="cmsSaveAsDefault"]')) {
        groups[4].push(node);
      }
    });
    groups[2].sort(function (a, b) {
      function order(node) { return /Bezeichnung/.test(node.querySelector('legend')?.textContent || '') ? 0 : 1; }
      return order(a) - order(b);
    });
    var select = groups[0][0].querySelector('#cfg-' + kind + 'Template');
    var gallery = groups[0][0].querySelector('#cfg-' + kind + 'Template-preview');
    var picker = document.createElement('details');
    picker.className = 'an-template-picker';
    picker.innerHTML = '<summary><span><strong data-template-label></strong><small>Designvorlagen · Auswahl öffnen</small></span></summary>';
    gallery.className = 'an-choices an-template-gallery';
    gallery.querySelectorAll('button').forEach(function (button) {
      button.className = 'cms-wp-preview an-choice-body';
      var active = document.createElement('span'); active.className = 'an-choice-active'; active.textContent = '✓ Aktiv'; button.appendChild(active);
    });
    picker.appendChild(gallery); groups[0][0].appendChild(picker);
    select.closest('label').classList.add('an-sr-only');
    function update() {
      picker.querySelector('[data-template-label]').textContent = select.options[select.selectedIndex].textContent;
      gallery.querySelectorAll('button').forEach(function (button) {
        var active = button.dataset.value === select.value;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      });
    }
    select.addEventListener('change', update);
    gallery.addEventListener('click', function () { update(); });
    update();
    picker.hidden = true;
    var family = document.createElement('div');
    family.innerHTML = familyControls({ template: select.value }, true);
    family.querySelector('.an-family-enlarge')?.remove();
    var oldLegend = groups[0][0].querySelector(':scope>legend');
    if (oldLegend) oldLegend.remove();
    var enlargeButton = groups[0][0].querySelector('[data-action=previewOfferTpl]');
    if (enlargeButton) {
      var oldPosition = enlargeButton.parentElement;
      enlargeButton.remove();
      if (!oldPosition.children.length) oldPosition.remove();
    }
    groups[0][0].appendChild(family);
    function syncFamilies() {
      family.querySelectorAll('[data-style=family]').forEach(function (input) { input.checked = input.value === M.familyOf(select.value); });
      family.querySelector('.an-style-variant').hidden = M.familyOf(select.value) !== 'magazine';
      family.querySelector('[data-style=variant]').value = select.value === 'modern-mag-xl' ? 'xl' : 'standard';
      familyZooms(family, select.value);
    }
    family.addEventListener('change', function (event) {
      var input = event.target, key = input.dataset.style;
      if (!key) return;
      select.value = key === 'variant' ? (input.value === 'xl' ? 'modern-mag-xl' : 'modern-magazine')
        : M.styleFamilies.find(function (entry) { return entry[0] === input.value; })[2];
      select.dispatchEvent(new Event('change', { bubbles: true }));
      syncFamilies();
    });
    family.addEventListener('click', function (event) {
      var button = event.target.closest('.an-family-zoom');
      if (!button) return;
      event.preventDefault(); event.stopPropagation();
      window.cmsPreviewOfferTpl(kind, button.dataset.templateEnlarge);
    });
    var palette = groups[1][0] && groups[1][0].querySelector('.an-palette-group');
    if (palette) palette = palette.closest('fieldset');
    if (palette) groups[0].push(palette);
    select.addEventListener('change', syncFamilies); syncFamilies();
    workspace(root, { kind: kind, title: kind === 'plakat' ? 'Plakat-Design' : 'Einzelflyer-Design',
      groups: groups, preview: preview, actions: actions,
      contextProvider: context && context.read, loadStandard: context && context.loadStandard });
    history.bind(actions, root);
    moveColorResets(root);
  }
  function mountHomepage(root, changes, paletteOptions, context) {
    captureFields(root, 'homepage');
    if (root.dataset.designer) return;
    var preview = root.querySelector('#hpang-preview-wrap').parentElement;
    preview.style.removeProperty('overflow');
    preview.style.marginBottom = '0';
    var actions = root.querySelector('[data-action=hpangSave]').parentElement, groups = [[], [], []];
    root.querySelectorAll('.cms-cfg-grid .cms-card').forEach(function (card) {
      var section = document.createElement('fieldset'), legend = document.createElement('legend');
      section.className = 'an-choice-group';
      legend.textContent = card.querySelector('.cms-card-header').textContent.trim(); section.appendChild(legend);
      var body = card.querySelector('.cms-card-body');
      var index = card.querySelector('#hpang-tagBg') ? 1 : card.querySelector('#hpang-cardRadius') ? 2 : 0;
      while (body.firstChild) section.appendChild(body.firstChild);
      groups[index].push(section);
    });
    if (paletteOptions) {
      var palette = document.createElement('fieldset');
      palette.className = 'an-choice-group'; palette.innerHTML = '<legend>Farbpalette</legend><div></div>';
      groups[0].unshift(palette);
      var picker = palettePicker(palette.lastElementChild, paletteOptions);
      ['input','change'].forEach(function (type) { root.addEventListener(type, picker.refresh); });
    }
    workspace(root, { kind: 'homepage', title: 'Homepage-Sonderangebote',
      tabs: ['Farben', 'Preis-Tag', 'Layout'], groups: groups, preview: preview, actions: actions,
      contextProvider: context && context.read, loadStandard: context && context.loadStandard });
    changes.bind(actions, root);
  }
  function mountWeek(root, preview, kind, changes, context) {
    captureFields(root, 'week-' + kind);
    if (context) {
      root._designContextProvider = context.read;
      root._designStandardLoader = context.loadStandard;
    }
    if (root.dataset.designer) {
      root.querySelector('.an-designer-workspace').appendChild(preview);
      pictureViewport(preview, root.querySelector('.an-designer-controls'));
      return;
    }
    var original = root.firstElementChild, groups = [[], [], [], [], []], actions = null;
    Array.from(original.children).forEach(function (node) {
      if (node.classList.contains('cms-card')) {
        var legend = document.createElement('legend'), fieldset = document.createElement('fieldset');
        var title = node.querySelector('.cms-card-header').textContent.trim(), body = node.querySelector('.cms-card-body');
        fieldset.className = 'an-choice-group'; legend.textContent = title; fieldset.appendChild(legend);
        while (body.firstChild) fieldset.appendChild(body.firstChild);
        var index = /Template/.test(title) ? 0 : /Farben/.test(title) ? 1 : /Schrift/.test(title) ? 2 : 3;
        if (index === 0) fieldset.classList.add('an-week-styles');
        groups[index].push(fieldset);
      } else if (node.querySelector('[data-action=saveHPCfg]')) actions = node;
      else if (node.querySelector('[data-action=wpPresetSave]')) groups[4].push(node);
    });
    var palette = groups[1][0] && groups[1][0].querySelector('.an-palette-group');
    if (palette) palette = palette.closest('fieldset');
    if (palette) groups[0].push(palette);
    if (!actions) return;
    workspace(root, { kind: 'week-' + kind, title: kind === 'home' ? 'Wochenplan · Homepage' : 'Wochenplan · Druck',
      groups: groups, preview: preview, actions: actions,
      contextProvider: context && context.read, loadStandard: context && context.loadStandard });
    changes.bind(actions, root);
  }
  var scaleLabels = { drinks: 'Getränkeflyer', drinks_single: 'Getränke-Einzelflyer', scale_large: 'Waage' };
  async function mount(root, options) {
    if (!root || root.dataset.mounted) return;
    root.dataset.mounted = 'true'; root.classList.add('an-design');
    var kind = options && options.kind || 'drinks', isSingle = kind === 'drinks_single';
    var isScale = kind === 'scale_large', areaLabel = scaleLabels[kind];
    var presetKey = isSingle ? 'drinks_single_presets' : 'presets', designTarget = isSingle ? 'single' : 'sheet';
    var scaleTarget = 'scale';
    root.innerHTML = '<p role="status">Die ' + areaLabel + '-Einstellungen werden geladen …</p>';
    try {
      var result = await M.request('/api/angebote-verwaltung?view=design'), design = result.design, mode = 'paper', ticket = 0, surface = null;
      var stored = !!design[kind];
      if (!stored) design[kind] = M.clone(design.drinks);
      var savedStandard = M.clone(design[kind]), loadedPreset = '';
      function presets() { return design[presetKey] || []; }
      function initializeArea() {
        stored = !!design[kind];
        if (!stored) design[kind] = M.clone(design.drinks);
      }
      var products = [], productsMessage = 'Produktbilder werden geladen …', productsLoading = false, productsFailed = false;
      var changes = history(function () {
        return { layout: M.clone(design[kind]), presets: M.clone(presets()), loadedPreset: loadedPreset };
      }, function (value) {
        design[kind] = value.layout; design[presetKey] = value.presets; loadedPreset = value.loadedPreset;
        refreshFields(); renderPresets(); preview().catch(M.error);
        root.querySelector('[data-design-status]').textContent = 'Geändert · noch nicht gespeichert';
      });
      function renderPresets() {
        var select = root.querySelector('[data-preset-select]'), entries = presets();
        select.innerHTML = '<option value="">Eigene Vorlage wählen</option>' + entries.map(function (preset, index) {
          return '<option value="' + index + '">' + M.esc(preset.name) + '</option>';
        }).join('');
      }
      function layoutContext() {
        var current = design[kind], state = M.designProvenanceState(current, designTarget);
        var family = M.styleFamilies.find(function (entry) { return entry[0] === M.familyOf(current.template); });
        var layout = family ? family[1] : current.template;
        if (M.familyOf(current.template) === 'magazine') layout += current.template === 'modern-mag-xl' ? ' · Großbild' : ' · Standard';
        return { area: areaLabel, layout: layout,
          preset: loadedPreset, saveStandard: function () { return persist('standard'); },
          name: state.known ? state.name : '',
          source: state.known ? '' : 'Gespeicherte Gestaltung · Vorlage unbekannt',
          changed: state.known ? state.changed
            : JSON.stringify(M.designSnapshot(current, designTarget)) !== JSON.stringify(M.designSnapshot(savedStandard, designTarget)) };
      }
      // Mit geladener Vorlage speichert „Speichern" nur diese Vorlage; der Standard für neue Getränkeaktionen bleibt unverändert.
      async function persist(how) {
        synchronizeTiles(design[kind]);
        var working = M.clone(design[kind]), payload = M.clone(design), presetIndex = -1;
        if (how === 'preset') {
          presetIndex = presets().findIndex(function (entry) { return entry.name === loadedPreset; });
          if (presetIndex < 0) { loadedPreset = ''; how = 'standard'; }
        }
        if (how === 'preset') {
          M.setDesignProvenance(working, designTarget, loadedPreset);
          var presetLayout = M.clone(working); presetLayout.pages = []; presetLayout.targets = { card: [], single: [], scale: [] };
          payload[presetKey][presetIndex] = { name: loadedPreset, layout: presetLayout };
          if (stored) payload[kind] = M.clone(savedStandard); else delete payload[kind];
        }
        if (isScale) {
          // Aktuellen Stand holen, nur den Waagenstandard und die Vorlagen ersetzen.
          var latest = (await M.request('/api/angebote-verwaltung?view=design')).design;
          var merged = M.clone(latest);
          ['presets', 'drinks_single_presets'].forEach(function (key) {
            if (Object.prototype.hasOwnProperty.call(payload, key)) merged[key] = payload[key];
          });
          if (payload[kind]) merged[kind] = payload[kind];
          payload = merged;
        }
        var saved = await M.request('/api/angebote-verwaltung?view=design', M.json('PUT', { version: payload.version == null ? design.version : payload.version, data: payload }));
        design = saved.design;
        if (how !== 'preset') stored = true;
        if (how === 'preset') design[kind] = working; else savedStandard = M.clone(design[kind]);
        root.querySelector('[data-design-status]').textContent = how === 'preset'
          ? 'Vorlage „' + loadedPreset + '“ gespeichert. Der Standard blieb unverändert.'
          : 'Designstandards gespeichert. Bestehende Aktionen wurden nicht verändert.';
        refreshFields(); renderPresets(); refreshDesignContext(root);
      }
      async function loadAreaStandard() {
        var latest = await M.request('/api/angebote-verwaltung?view=design');
        var standard = latest.design && (latest.design[kind] || (isSingle ? latest.design.drinks : null));
        if (!standard || !standard.template) throw M.problem('Der gespeicherte Standard für ' + areaLabel + ' ist nicht verfügbar.');
        M.templateStyle(standard.template);
        var changed = JSON.stringify(M.designSnapshot(design[kind], designTarget)) !== JSON.stringify(M.designSnapshot(standard, designTarget));
        if (changed && !(await M.dialog('Standard-Gestaltung laden?',
          'Die ungespeicherte Gestaltung (' + areaLabel + ') wird durch den aktuell gespeicherten Standard für neue Aktionen ersetzt. Andere Bereiche, Vorlagen und bestehende Aktionen bleiben unverändert.',
          'Standard-Gestaltung laden'))) return;
        var existingPresets = design[presetKey];
        design[kind] = M.clone(standard); loadedPreset = '';
        if (existingPresets) design[presetKey] = existingPresets;
        design.version = latest.design.version;
        refreshFields(); await preview(); changes.record();
      }
      function productStatus() {
        var status = root.querySelector('[data-design-products]');
        status.textContent = productsMessage;
        status.setAttribute('role', productsFailed ? 'alert' : 'status');
        root.querySelector('[data-design-products-retry]').hidden = !productsFailed;
      }
      async function loadProducts() {
        if (productsLoading) return;
        productsLoading = true; productsFailed = false; productsMessage = 'Produktbilder werden geladen …'; productStatus();
        try {
          var actions = await window.AngeboteDataverse.load();
          var items = actions.filter(function (action) { return action.data.kind === 'drinks'; })
            .flatMap(function (action) { return action.data.items; }).slice(0, 6).map(M.clone);
          var failures = 0, missing = 0;
          await Promise.all(items.map(async function (item) {
            try {
              if (!item.image_id) {
                var found = await window.AngeboteDataverse.findImage(item);
                if (found) item.image_id = found.image_id;
              }
              if (item.image_id) await M.image(item.image_id); else missing++;
            } catch (error) {
              failures++; item.image_id = ''; console.error('[Angebote] Getränkedesign-Produktbild', error);
            }
          }));
          products = items; productsFailed = failures > 0;
          productsMessage = failures ? 'Nicht alle Produktbilder konnten geladen werden. Die Gestaltung bleibt erhalten.'
            : !items.length ? 'Keine Getränkeartikel vorhanden · die Vorschau zeigt weiterhin beschriftete Beispieldaten.'
              : missing ? 'Vorhandene Getränkeartikel · für ' + missing + ' Artikel ist kein Produktbild hinterlegt.'
                : 'Vorhandene Getränkeartikel mit Produktbildern · nur Vorschau, keine Änderung der Angebote.';
          await preview();
        } catch (error) {
          productsFailed = true; productsMessage = 'Die Vorschauartikel konnten nicht geladen werden. Die Gestaltung bleibt erhalten.';
          console.error('[Angebote] Getränkedesign-Vorschauartikel', error);
        } finally { productsLoading = false; productStatus(); }
      }
      function fieldGroups(fields) {
        var fine = fields.querySelector('.an-fine:not(.an-more-design)'), extra = fields.querySelector('.an-more-design');
        fine.querySelector('summary').remove(); extra.querySelector('summary').remove();
        var colors = fields.querySelector(':scope>.an-fields'), font = colors.querySelector('[data-style=font]').closest('label');
        fields.querySelector('.an-settings-heading').textContent = 'Flächen & Text';
        fine.prepend(font);
        Array.from(colors.querySelectorAll('select')).forEach(function (select) { extra.prepend(select.closest('label')); });
        Array.from(extra.querySelectorAll('input[type=color]')).forEach(function (input) { colors.appendChild(input.closest('label')); });
        return [Array.from(fields.querySelectorAll(':scope>.an-choice-group,:scope>.an-legacy-template')).filter(function (node) { return !isScale || !node.classList.contains('an-density-choice'); }),
          [fields.querySelector('.an-settings-heading'), fields.querySelector(':scope>.an-fields')],
          Array.from(fine.childNodes), Array.from(extra.childNodes)];
      }
      function refreshFields() {
        var activePanel = root.querySelector('.an-object-inline:not([hidden])');
        var activeGroup = activePanel && activePanel.dataset.objectGroup;
        var groupState = activePanel && root._objectProperties.groupState();
        var geometry = root._previewProperties, geometryOpen = geometry && geometry.element.open;
        if (root._objectProperties) root._objectProperties.close(false);
        var fields = document.createElement('div'); fields.innerHTML = controls(design[kind]);
        fieldGroups(fields.firstElementChild).forEach(function (nodes, index) {
          var host = designerFields(root, index);
          host.replaceChildren.apply(host, nodes);
        });
        if (root._objectProperties) root._objectProperties.refresh();
        restyleSliderRows(root); restyleCheckRows(root); harmonizeColors(root);
        if (activeGroup) {
          root._objectProperties.open(activeGroup);
          root._objectProperties.restoreGroupState(groupState);
          if (geometry) geometry.element.open = geometryOpen;
        }
      }
      function html() {
        if (root._designerUi) root._designerUi.destroy();
        if (surface) surface.destroy();
        surface = null;
        var noteText = isScale
          ? 'Speichern ersetzt den Startstandard für das Waagenmotiv neuer Wochen- und Getränkeaktionen. Bestehende Aktionen und bereits übertragene Bilder bleiben unverändert. Für eine bestehende Aktion: Aktion öffnen, Gestaltung → Ausgabeziel „Waage“ wählen → „Designstandards übernehmen“, dann speichern.'
          : isSingle
            ? 'Dieser Standard gilt nur für den A4-Einzelflyer neuer Getränkeaktionen. Sammelflyer, Kacheln, Waagenmotive und bestehende Aktionen bleiben unverändert. Bei bestehenden Aktionen wird er erst nach ausdrücklichem Übernehmen für das Ausgabeziel „Einzelflyer“ wirksam.'
            : 'Speichern ersetzt den bisherigen Startstandard für neue Getränkeaktionen – nicht die eingebauten Vorlagen. Bestehende Flyer und veröffentlichte Angebote bleiben unverändert. Für eine bestehende Aktion: Aktion öffnen, Gestaltung → Ausgabeziel wählen → „Designstandards übernehmen“, dann speichern und veröffentlichen.';
        var sizeText = '800 × 462';
        root.innerHTML = '<div class="an-note">' + M.esc(noteText) + '</div>'
          + '<div class="an-design-layout"><section class="an-card"><h2>' + areaLabel + '-Design</h2>'
          + (isScale ? '<p>Standard für das Waagenmotiv (' + sizeText + ' px) neuer Wochen- und Getränkeaktionen.</p>'
            : isSingle ? '<p>Eigener A4-Standard mit unabhängigen Einstellungen für Gebinde, Pfand, Literpreis, Stattpreis, Rabatt und Zusatztext. Die bisherige Gestaltung wird zunächst ohne Speichern übernommen.</p>'
              : '<p>Standards für Getränkeangebote. Wochenangebote verwenden die gespeicherten Originalvorlagen aus dem <a href="/cms.html?tab=cfg">CMS-Wochenangebotsdesign</a>.</p>')
          + '<div data-design-fields>' + controls(design[kind]) + '</div>'
          + '<div class="an-actions"><button type="button" class="an-primary" data-design-save>Designstandards speichern</button>'
          + '<button type="button" data-design-discard>Änderungen verwerfen</button>'
          + '<button type="button" data-design-reset>Vorlage auf Original zurücksetzen</button>'
          + (isScale || isSingle ? '' : '<button type="button" data-design-copy>Bisherige Flyer-Farben übernehmen</button>') + '</div>'
          + '<fieldset class="an-choice-group"><legend>Eigene Designvorlagen</legend>'
          + '<p class="an-muted">Anlegen und Löschen werden erst mit „Designstandards speichern“ dauerhaft übernommen.</p>'
          + '<label class="an-field"><span>Vorlagenname</span><input data-preset-name maxlength="80"></label>'
          + '<div class="an-actions"><button type="button" data-preset-add>+ Vorlage anlegen</button></div>'
          + '<label class="an-field"><span>Eigene Designvorlage</span><select data-preset-select></select></label>'
          + '<div class="an-actions"><button type="button" data-preset-load>Vorlage laden</button>'
          + '<button type="button" data-preset-delete>Vorlage löschen</button></div></fieldset>'
          + '<p data-design-status role="status"></p></section>'
          + '<section class="an-preview"><div class="an-preview-head"><h2>Live-Vorschau · Musterartikel</h2>'
          + '</div>' + (isScale || isSingle ? '' : previewTabs(mode, 'data-design-mode'))
          + '<p data-design-products class="an-muted" role="status"></p><button type="button" data-design-products-retry hidden>Produktbilder erneut laden</button>'
          + '<p class="an-note">' + (isScale ? 'Die Vorschau zeigt das Waagenmotiv im echten Format (' + sizeText + ' px) mit einem Musterartikel. Änderungen gelten für alle Artikel neuer Aktionen.'
            : isSingle ? 'Die A4-Vorschau verwendet den echten Getränke-Einzelflyer-Renderer. Beispiel-Zusatztext dient nur dazu, das leere Textfeld gestalten zu können; er wird nicht in Aktionen übernommen.'
              : 'Nur die erste Kachel ist als Musterkachel bearbeitbar. Ihre Änderungen gelten automatisch für alle Kacheln dieser Ausgabe. Titel und Logo gelten für die ganze Seite.') + '</p>'
          + '<div data-design-preview></div></section></div>';
        renderPresets();
        if (isScale) root.querySelector('.an-density-choice').remove();
        captureFields(root, kind);
        var settings = root.querySelector('.an-card'), fields = root.querySelector('[data-design-fields]>div');
        var groups = fieldGroups(fields);
        groups.push([settings.querySelector(':scope>fieldset')]);
        var actions = settings.querySelector(':scope>.an-actions'), status = settings.querySelector('[data-design-status]');
        actions.appendChild(status);
        var note = root.querySelector(':scope>.an-note');
        var workspaceUi = workspace(root, { kind: 'drinks', idKey: kind, title: areaLabel + '-Design', groups: groups,
          preview: root.querySelector('.an-preview'), actions: actions, contextProvider: layoutContext,
          loadStandard: loadAreaStandard, visibility: true });
        changes.bind(actions, root);
        workspaceUi.help.appendChild(note); compactHelp(workspaceUi.help, workspaceUi.help);
        var link = root.parentElement.querySelector(':scope>p');
        if (link) workspaceUi.help.appendChild(link);
        productStatus();
        preview().catch(M.error);
      }
      async function preview() {
        synchronizeTiles(design[kind]);
        var current = ++ticket, data = sample(design[kind], 'drinks', products, isScale || isSingle ? 1 : 0, isSingle), host = root.querySelector('[data-design-preview]');
        await previewChoices(root, design[kind], 'drinks');
        if (current !== ticket) return;
        var target = isScale ? scaleTarget : isSingle ? 'single' : mode === 'paper' ? 'sheet' : mode === 'cards' ? 'card' : 'scale';
        var source = target === 'sheet' ? data.layout.pages[0] : data.layout.targets[target][0];
        var rendered = target === 'sheet' ? await M.render(data, 0, 1) : await M.renderTarget(data, target, data.items[0].id, 1);
        if (current !== ticket) return;
        if (!surface) {
          surface = window.AngeboteVorschauEditor.mount(host, {
            toolsHost: root.querySelector('.an-designer-direct'),
            selectionMountTo: root.querySelector('[data-preview-selection-host]') || undefined,
            multiSelect: true,
            showMultiToggle: false,
            alignmentAccordion: true,
            visibility: true,
            textSizeTypes: ['name', 'pack', 'description', 'deposit', 'base'],
            shapeOptions: (definitions.find(function (entry) { return entry[0] === 'price_shape'; }) || [])[2],
            selectionScope: function () { return kind + ':' + target; },
            begin: changes.begin, end: changes.end,
            select: function (element) {
              if (root._designerSheetRest) root._designerSheetRest('expanded');
              root._designerUi.select('elements');
            },
            properties: function (element) {
              var group = element.type === 'shape' ? 'shape' : ['image', 'logo'].includes(element.type) ? 'image'
                : ['price', 'old_price', 'discount'].includes(element.type) ? 'price' : 'text';
              root._objectProperties.open(group, null, element.type === 'discount' ? 'marker' : element.type === 'old_price' ? 'old_price' : '', element.label);
            },
            change: function (element, delta) {
              if (delta.dx) delta.dx /= element.unitScale;
              if (delta.dy) delta.dy /= element.unitScale;
              M.updateAdjustment(design[kind], element.id, delta);
              root.querySelector('[data-design-status]').textContent = 'Geändert · noch nicht gespeichert';
              preview().catch(M.error);
              changes.record();
            }
          });
          compactHelp(root.querySelector('.an-designer-direct'), root.querySelector('.an-designer-help'));
        }
        var canvas = rendered.canvas, width = canvas.width, height = canvas.height;
        canvas.setAttribute('aria-label', 'Live-Vorschau der Designstandards');
        surface.update(canvas, source.elements.filter(function (element) {
          var adjustment = (design[kind].adjustments || {})[M.adjustmentKey(data, target, element, source.elements)];
          return (!element.hidden || adjustment && adjustment.hidden) && (!element.item_id || element.item_id === data.items[0].id);
        }).map(function (element) {
          var key = M.adjustmentKey(data, target, element, source.elements);
          var adjustment = (design[kind].adjustments || {})[key];
          var box = M.adjustmentBox(element);
          var label = elementLabels[element.type];
          if (element.type === 'shape') {
            var shapes = source.elements.filter(function (entry) { return entry.type === 'shape' && entry.item_id === element.item_id; });
            label += ' ' + (shapes.indexOf(element) + 1);
          }
          if (element.item_id) label += ' · ' + (element.type === 'shape' ? 'Artikel ' : '')
            + (data.items.findIndex(function (it) { return it.id === element.item_id; }) + 1);
          return { id: key, type: element.type, itemId: element.item_id || '', hidden: !!element.hidden, resizeWidth: true,
            fontSize: ['name', 'pack', 'description', 'deposit', 'base'].includes(element.type) ? element.font_size : null,
            fill: element.type === 'shape' ? element.fill : null, shape: element.type === 'shape' ? element.shape : null,
            scalePercent: ((adjustment && adjustment.scale) || 1) * 100,
            adjustmentBox: { x: box.x, y: box.y, w: box.w, h: box.h },
            widthPercent: ((adjustment && adjustment.width) || 1) * 100, heightPercent: ((adjustment && adjustment.height) || 1) * 100,
            label: label,
            x: element.x, y: element.y, w: element.w, h: element.h, rotation: element.rotation, unitScale: 1 };
        }), width, height);
      }
      var liveInputValues = new WeakMap();
      function applyFieldChange(target) {
        if (change(design[kind], target)) { preview().catch(M.error); changes.record(); }
        if (target.dataset.style) root.querySelector('[data-design-status]').textContent = 'Geändert · noch nicht gespeichert';
      }
      root.addEventListener('input', function (e) {
        var target = e.target;
        if (!target.dataset.style || !['color', 'range', 'number'].includes(target.type)) return;
        if (target.type === 'number' && (!target.value || target.validity.badInput)) return;
        applyFieldChange(target);
        liveInputValues.set(target, target.value);
      });
      root.addEventListener('change', function (e) {
        if (liveInputValues.has(e.target) && liveInputValues.get(e.target) === e.target.value) {
          liveInputValues.delete(e.target);
          return;
        }
        applyFieldChange(e.target);
      });
      root.addEventListener('click', async function (e) {
        var palette = e.target.closest('[data-offer-palette]');
        if (palette) {
          if (await applyPalette(design[kind], palette.dataset.offerPalette)) {
            refreshFields(); await preview(); changes.record();
            root.querySelector('[data-design-status]').textContent = 'Palette übernommen · noch nicht gespeichert';
          }
          return;
        }
        if (e.target.closest('[data-design-products-retry]')) { await loadProducts(); return; }
        var tab = e.target.closest('[data-design-mode]');
        if (tab) { mode = tab.dataset.designMode; selectPreview(root, mode, 'data-design-mode'); preview().catch(M.error); return; }
        if (e.target.closest('[data-design-discard]')) {
          if (!(await M.dialog('Änderungen verwerfen?', 'Ungespeicherte Gestaltung und Änderungen an eigenen Vorlagen werden verworfen.', 'Änderungen verwerfen'))) return;
          try {
            design = (await M.request('/api/angebote-verwaltung?view=design')).design;
            initializeArea();
            savedStandard = M.clone(design[kind]);
            html(); changes.record(); root.querySelector('[data-design-status]').textContent = 'Gespeicherter Stand wiederhergestellt';
          } catch (error) { await M.error(error); }
          return;
        }
        if (e.target.closest('[data-preset-add]')) {
          var name = root.querySelector('[data-preset-name]').value.trim();
          if (!name) { await M.dialog('Vorlagenname fehlt', 'Bitte einen Namen für die eigene Designvorlage eingeben.'); return; }
          var entries = presets(), index = entries.findIndex(function (preset) { return preset.name === name; });
          if (index >= 0 && !(await M.dialog('Vorlage ersetzen?', 'Die eigene Vorlage „' + name + '“ wird durch die aktuelle Gestaltung ersetzt.', 'Vorlage ersetzen'))) return;
          if (index < 0 && entries.length >= 99) { await M.dialog('Vorlagenliste ist voll', 'Bitte zuerst eine nicht mehr benötigte eigene Vorlage löschen.'); return; }
          synchronizeTiles(design[kind]);
          var layout = M.clone(design[kind]); layout.pages = []; layout.targets = { card: [], single: [], scale: [] };
          var preset = { name: name, layout: layout };
          if (index >= 0) entries[index] = preset; else entries.push(preset);
          design[presetKey] = entries; renderPresets();
          M.setDesignProvenance(design[kind], designTarget, name); loadedPreset = name; refreshDesignContext(root);
          changes.record();
          root.querySelector('[data-design-status]').textContent = 'Vorlage angelegt · bitte Designstandards speichern';
          return;
        }
        if (e.target.closest('[data-preset-load],[data-preset-delete]')) {
          var selected = root.querySelector('[data-preset-select]').value;
          if (selected === '') { await M.dialog('Vorlage auswählen', 'Bitte zuerst eine eigene Designvorlage auswählen.'); return; }
          var entries = presets(), entry = entries[Number(selected)];
          if (e.target.closest('[data-preset-delete]')) {
            if (!(await M.dialog('Vorlage löschen?', 'Die eigene Vorlage „' + entry.name + '“ wird aus der Liste entfernt.', 'Vorlage löschen'))) return;
            entries.splice(Number(selected), 1); design[presetKey] = entries; renderPresets();
          } else {
            design[kind] = M.clone(entry.layout);
            M.setDesignProvenance(design[kind], designTarget, entry.name);
            loadedPreset = entry.name;
            refreshFields();
            preview().catch(M.error);
            refreshDesignContext(root);
          }
          root.querySelector('[data-design-status]').textContent = 'Geändert · bitte Designstandards speichern';
          changes.record();
          return;
        }
        if (e.target.closest('[data-design-reset]')) {
          if (!(await M.dialog('Vorlage auf Original zurücksetzen?', 'Farben, Größen, Ersparnismarker und freie Anpassungen werden in der Vorschau auf die Originalwerte der ausgewählten Vorlage zurückgesetzt. Erst „Designstandards speichern“ übernimmt dies als Startstandard für neue Aktionen. Bestehende Flyer bleiben erhalten.', 'Vorschau zurücksetzen'))) return;
          var reset = M.blank('drinks').layout; M.useTemplate(reset, design[kind].template);
          design[kind] = reset; loadedPreset = ''; refreshFields();
          root.querySelector('[data-design-status]').textContent = 'Originalwerte in der Vorschau · noch nicht gespeichert';
          try { await preview(); } catch (error) { await M.error(error); }
          changes.record();
          return;
        }
        var save = e.target.closest('[data-design-save]'), copy = e.target.closest('[data-design-copy]');
        if (!save && !copy) return;
        var button = save || copy; button.disabled = true;
        try {
          if (copy) {
            var old = await M.request('/api/cms-config'), cfg = (old.data || {}).design_config || {};
            if (!Object.keys(cfg).length) throw M.problem('Es sind noch keine bisherigen Flyer-Farbwerte gespeichert.');
            Object.assign(design[kind], { color: cfg.flyer_decoTitleColor || cfg.titleColor || '#bb421e',
              background: cfg.flyer_decoBgColor || cfg.bgColor || '#fffdf6',
              title_color: cfg.flyer_decoLeafColor || cfg.leafColor || '#234c38',
              price_size: Math.max(14, Math.min(100, cfg.priceFontFlyer || 58)),
              image_rotation: cfg.imgRotation || 0 });
            refreshFields();
            root.querySelector('[data-design-status]').textContent = 'Übernommen · bitte Designstandards speichern';
            await preview();
            changes.record();
          } else {
            await persist(loadedPreset ? 'preset' : 'standard');
          }
        } catch (error) { await M.error(error); }
        finally { button.disabled = false; }
      });
      html();
      changes.reset();
      loadProducts();
    } catch (e) {
      delete root.dataset.mounted;
      root.innerHTML = '<p class="an-status an-error" role="alert">Die Designstandards konnten nicht geladen werden.</p><button type="button">Erneut versuchen</button>';
      root.querySelector('button').onclick = function () { mount(root, { kind: kind }); };
      await M.error(e);
    }
  }
  return { mount: mount, mountCms: mountCms, mountHomepage: mountHomepage, mountWeek: mountWeek, mountShared: mountShared, mountWorkspace: workspace, prepareCms: prepareCms, compactHelp: compactHelp,
    pictureViewport: pictureViewport, history: history, historyShortcut: historyShortcut,
    split: split, compactActions: compactActions, objectProperties: objectProperties, syncRemoveButton: syncRemoveButton,
    expandGroups: expandGroups,
    fullscreen: fullscreen,
    controls: controls, change: change, previewChoices: previewChoices,
    paletteControls: paletteControls, applyPalette: applyPalette, palettePicker: palettePicker,
    cmsPaletteValues: cmsPaletteValues, applyCmsPaletteValues: applyCmsPaletteValues,
    cmsEffectiveColors: cmsEffectiveColors, cmsPaletteState: cmsPaletteState, fieldInventory: fieldInventory,
    refreshDesignContext: refreshDesignContext,
    previewTabs: previewTabs, selectPreview: selectPreview, outputPreview: outputPreview, cards: cards };
})();
