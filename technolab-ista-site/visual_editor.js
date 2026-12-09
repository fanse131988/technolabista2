/* ============================================================================
   ÉDITEUR VISUEL « CLIQUEZ & MODIFIEZ » + SYNCHRONISATION CLOUD
   TechnoLAB-ISTA — module autonome, sans dépendance au chargement.
   ----------------------------------------------------------------------------
   POUR LE VISITEUR : applique silencieusement le contenu publié dans le cloud
   (textes, images, ajouts). Si le cloud est injoignable, le site d'origine
   (intégré au fichier) reste affiché : aucune page blanche possible.

   POUR L'ADMINISTRATEUR (#admin-pro ou Ctrl+Shift+A) : barre d'outils simple,
   édition du texte en cliquant dessus, remplacement d'images en un clic,
   ajout guidé de photos / services / actualités, et gros bouton vert
   « PUBLIER LES MODIFICATIONS ».

   Compatibilité : Firefox / Chrome / Safari, en file:// comme en https://.
   Aucun module ES, aucun bundler. Firebase est chargé à la demande (UMD compat).
   ============================================================================ */
(function (W, D) {
  'use strict';

  /* Plus aucune configuration à copier : la synchronisation est assurée par
     le module IstaSync (fonction serveur Netlify + repli local silencieux). */


  /* ========================================================================== */
  var VE = W.IstaVisual || (W.IstaVisual = {});
  VE.version = '1.0.0';
  var FILE = location.protocol === 'file:';

  var PAGES = [
    ['accueil', 'Accueil'], ['presentation', 'Présentation'], ['a-propos', 'À propos'],
    ['campus', 'Campus'], ['licences', 'Licences'], ['masters', 'Masters'],
    ['actualites', 'Actualités'], ['international', 'International'], ['alumni', 'Alumni'],
    ['galerie', 'Galerie'], ['contact', 'Contact']
  ];
  var PAGE_LABEL = {};
  PAGES.forEach(function (p) { PAGE_LABEL[p[0]] = p[1]; });

  var state = VE.state = {
    cloudReady: false,     /* SDK Firebase chargé + authentifié ? */
    configured: false,     /* configuration Firebase renseignée ? */
    authed: false,
    user: null,
    version: 0,
    updatedAt: '',
    pages: {},             /* pageId -> { texts:{}, images:{}, extras:[] } */
    collections: { services: [], actus: [], photos: [] },
    draft: { texts: {}, images: {}, collections: { services: [], actus: [], photos: [] } },
    mode: 'public',        /* public | admin */
    currentPage: 'accueil',
    status: 'hors-ligne'
  };

  /* ------------------------------------------------------------------ outils */
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(sel, root) { return (root || D).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || D).querySelectorAll(sel)); }
  function store(k, v) {
    try {
      if (v === undefined) return W.localStorage.getItem(k);
      W.localStorage.setItem(k, v);
    } catch (e) { return null; }
  }
  function storeDel(k) { try { W.localStorage.removeItem(k); } catch (e) {} }
  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  /* -------------------------------------------------------------- 1. PAGE DOM */
  function pageEl(id) { return D.getElementById('page-' + id); }
  function showPage(id) {
    if (typeof W.switchPage === 'function') { try { W.switchPage(id); return; } catch (e) {} }
    $$('.page-view').forEach(function (v) { v.classList.add('hidden'); });
    var el = pageEl(id); if (el) el.classList.remove('hidden');
  }
  VE.showPage = showPage;

  /* ----------------------------------------- 2. COLLECTE DES ZONES ÉDITABLES
     On repère les éléments qui contiennent du texte « simple » (titres,
     paragraphes, boutons, liens, prix, téléphones…). Chaque zone reçoit une clé
     stable : page + position + balise. L'empreinte du texte d'origine permet de
     retrouver la zone même si l'ordre change légèrement. */
  var INLINE_OK = /^(B|STRONG|EM|I|SPAN|BR|SMALL|SUP|SUB|U|S|MARK|TIME)$/;
  var TEXT_TAGS = /^(H1|H2|H3|H4|H5|H6|P|SPAN|A|BUTTON|LI|STRONG|EM|SMALL|TD|TH|DIV|BLOCKQUOTE|LABEL|FIGCAPTION|SUMMARY|DT|DD)$/;
  var STOP_TAGS = /^(SCRIPT|STYLE|NOSCRIPT|SVG|IFRAME|INPUT|TEXTAREA|SELECT|OPTION|IMG|VIDEO|CANVAS|TEMPLATE)$/;

  function hasBlockChild(el) {
    for (var i = 0; i < el.children.length; i++) {
      if (!INLINE_OK.test(el.children[i].tagName)) return true;
    }
    return false;
  }
  function isLeafText(el) {
    if (!TEXT_TAGS.test(el.tagName)) return false;
    if (el.getAttribute('data-ve-skip') === '1') return false;
    if (el.closest && el.closest('#ista-ve-bar, .ista-ve-modal, #ista-ve-panel')) return false;
    if (!norm(el.textContent)) return false;
    if (el.querySelector('a, img, svg, iframe, input, button, ul, ol, table')) return false;
    if (hasBlockChild(el)) return false;
    return true;
  }
  function textTargets(root) {
    var out = [];
    (function walk(node) {
      for (var i = 0; i < node.children.length; i++) {
        var el = node.children[i];
        if (STOP_TAGS.test(el.tagName)) continue;
        if (isLeafText(el)) { out.push(el); continue; }
        walk(el);
      }
    })(root);
    return out;
  }
  function imageTargets(root) {
    return $$('img', root).filter(function (img) {
      if (img.closest && img.closest('#ista-ve-bar, .ista-ve-modal, #ista-ve-panel')) return false;
      var w = img.getBoundingClientRect().width;
      return (img.getAttribute('src') || '').length > 0 && w > 24;
    });
  }
  var keyCache = {};
  function buildKeys(pageId) {
    var root = pageEl(pageId);
    if (!root) return { texts: [], images: [] };
    if (keyCache[pageId]) return keyCache[pageId];
    var texts = textTargets(root).map(function (el, i) {
      var key = 't|' + pageId + '|' + i;
      el.setAttribute('data-ve-key', key);
      el.setAttribute('data-ve-tag', el.tagName);
      return { key: key, el: el, orig: norm(el.textContent), tag: el.tagName };
    });
    var images = imageTargets(root).map(function (img, i) {
      var key = 'i|' + pageId + '|' + i;
      img.setAttribute('data-ve-key', key);
      return { key: key, el: img, orig: img.getAttribute('src') || '' };
    });
    keyCache[pageId] = { texts: texts, images: images };
    return keyCache[pageId];
  }

  /* ------------------------------------------------------- 3. APPLICATION
     Ordre de priorité (exigence « fallback de sécurité ») :
       1. données du cloud (ou brouillon local de l'admin)
       2. sinon, le contenu d'origine intégré dans le fichier
     Toute zone inchangée n'est jamais touchée. */
  function applyPage(pageId) {
    var keys = buildKeys(pageId);
    var cloud = (state.pages[pageId] || {});
    var draftTexts = state.draft.texts;
    var draftImages = state.draft.images;

    /* --- textes --- */
    keys.texts.forEach(function (item) {
      var src = draftTexts[item.key] || (cloud.texts && cloud.texts[item.key]);
      if (!src) return;
      var val = (typeof src === 'string') ? src : src.v;
      if (val == null) return;
      /* vérification : si la zone ne contient plus le texte d'origine, on
         cherche une voisine équivalente pour éviter d'écraser autre chose */
      var target = item.el;
      if (draftTexts[item.key] || !cloud.texts) { /* brouillon : écriture directe */ }
      else {
        var expected = (typeof src === 'object' && src.o != null) ? norm(src.o) : null;
        if (expected && norm(target.textContent) !== expected) {
          var found = null;
          keys.texts.forEach(function (other) {
            if (found || other.key === item.key) return;
            if (norm(other.el.textContent) === expected) found = other.el;
          });
          if (found) target = found; else return;
        }
      }
      if (norm(target.textContent) !== norm(val)) target.textContent = val;
    });

    /* --- images --- */
    keys.images.forEach(function (item) {
      var src = draftImages[item.key] || (cloud.images && cloud.images[item.key]);
      if (!src) return;
      var url = (typeof src === 'string') ? src : src.src;
      if (!url || item.el.getAttribute('src') === url) return;
      item.el.removeAttribute('srcset');
      item.el.setAttribute('src', url);
      if (src.alt) item.el.setAttribute('alt', src.alt);
    });

    renderExtras(pageId);
  }

  function applyAll() {
    PAGES.forEach(function (p) { applyPage(p[0]); });
  }
  VE.applyAll = applyAll;

  /* -------------------------------------------- 4. AJOUTS GUIDÉS (photos,
     services, actualités) : rendus dans des blocs au style du site, ajoutés à
     la fin de la page concernée. Aucun champ technique demandé à l'utilisateur. */
  function extrasHost(pageId, kind) {
    var page = pageEl(pageId);
    if (!page) return null;
    var id = 'ista-ve-extra-' + kind + '-' + (kind === 'actus' ? pageId : 'site');
    var host = D.getElementById(id);
    if (host) return host;
    host = D.createElement('section');
    host.id = id;
    host.className = 'ista-ve-extra';
    host.setAttribute('data-ve-skip', '1');
    page.appendChild(host);
    return host;
  }
  function extraCardHTML(kind, item) {
    var img = item.image ? '<div class="vec-img"><img src="' + esc(item.image) + '" alt="' + esc(item.title) + '" loading="lazy"></div>' : '';
    var price = item.price ? '<div class="vec-price">' + esc(item.price) + '</div>' : '';
    var date = item.date ? '<div class="vec-date">' + esc(item.date) + '</div>' : '';
    return '<article class="ve-card ve-card-' + kind + '">' + img +
      '<div class="ve-card-body">' + date +
      '<h3>' + esc(item.title || '') + '</h3>' +
      '<p>' + esc(item.text || '') + '</p>' + price + '</div></article>';
  }
  function renderExtras(pageId) {
    var C = state.draft.collections.services.length ? state.draft.collections : state.collections;
    var kinds = [['services', 'Nos offres'], ['actus', 'Actualités'], ['photos', 'Galerie photos']];
    kinds.forEach(function (k) {
      var list = (C[k[0]] || []).filter(function (it) {
        return k[0] === 'actus' ? (it.page || pageId) === pageId : (it.page || 'site') === pageId;
      });
      if (!list.length) return;
      var host = extrasHost(pageId, k[0]);
      if (!host) return;
      host.innerHTML = '<div class="ve-extra-inner"><h2>' + esc(k[1]) + '</h2><div class="ve-grid">' +
        list.map(function (it) { return extraCardHTML(k[0], it); }).join('') + '</div></div>';
    });
  }

  /* ============================================================== SYNCHRONISATION
     Aucun compte à créer, aucune clé à copier. Le module IstaSync (fichier
     sync.js) choisit tout seul le meilleur moyen disponible :
       • en ligne  → le serveur du site (fonction Netlify) : partagé par tous ;
       • en local  → le petit serveur local, ou le stockage du navigateur.
     Les textes d'origine restent écrits dans le fichier : si tout manque, le
     site s'affiche quand même. */
  var SY = null;
  function sync() { return SY || (SY = W.IstaSync || null); }
  VE.sync = function () { return sync(); };

  function cloudReady() {
    var s = sync();
    return !!(s && s.state && s.state.online);
  }
  /* le mot de passe du site (mémorisé seulement après une connexion réussie) */
  function sitePassword() {
    try { return W.localStorage.getItem('ista-site-pass') || ''; } catch (e) { return ''; }
  }
  VE.cloudReady = cloudReady;

  /* ------- normalisation : l'édition visuelle et le rendu historique parlent
     le même langage ({pages{accueil{annonce…}}, contact, footer, annonce…}) -- */
  function fromFlat(doc) {
    var out = { pages: { accueil: {} }, contact: {}, footer: {}, annonce: {}, popup: {},
                popinfo: {}, reserved: {}, events: [], news: [], videos: [], social: [], gallery: [] };
    doc = doc || {};
    var texts = doc.texts || {}, images = doc.images || {}, coll = doc.collections || {};

    Object.keys(texts).forEach(function (k) {
      var parts = String(k).split('|');
      if (parts[0] !== 't' || parts.length < 3) return;
      var pid = parts[1], idx = parseInt(parts[2], 10);
      var v = texts[k];
      if (pid === 'site') {                       /* rubriques communes */
        var map = { 0: ['annonce', 'badge'], 1: ['annonce', 'title'], 2: ['annonce', 'text'],
                    3: ['annonce', 'deadline'], 4: ['popinfo', 'label'], 5: ['popinfo', 'title'],
                    6: ['popinfo', 'text'], 7: ['reserved', 'title'], 8: ['reserved', 'text'],
                    9: ['popup', 'title'], 10: ['popup', 'text'] };
        if (map[idx]) out[map[idx][0]][map[idx][1]] = v;
        return;
      }
      out.pages[pid] = out.pages[pid] || {};
      var field = (idx === 0) ? 'title' : (idx === 1 ? 'lead' : (idx === 2 ? 'text' : 'extra' + idx));
      out.pages[pid][field] = v;
    });

    Object.keys(images).forEach(function (k) {
      var parts = String(k).split('|');
      if (parts[0] !== 'i' || parts.length < 3) return;
      var pid = parts[1];
      if (pid === 'site') return;
      out.pages[pid] = out.pages[pid] || {};
      out.pages[pid].banner = images[k];
    });

    if (coll.events) out.events = coll.events;
    if (coll.news) out.news = coll.news;
    if (coll.videos) out.videos = coll.videos;
    if (coll.gallery) out.gallery = coll.gallery;
    if (coll.services) out.services = coll.services;
    if (coll.actus) out.actus = coll.actus;
    return out;
  }
  VE.fromFlat = fromFlat;

  /* ------- lecture du contenu publié -> état de l'éditeur ------------------- */
  function pullCloud() {
    var s = sync();
    if (!s) return Promise.resolve(false);
    return s.pull().then(function (payload) {
      if (!payload || !payload.data) return false;
      var d = payload.data;
      state.version = payload.version || 0;
      state.updatedAt = payload.updatedAt || '';
      state.doc = d;
      state.pages = {};
      state.collections = d.collections || { services: [], actus: [], photos: [] };
      /* textes et images par page, tels que l'éditeur les comprend */
      Object.keys(d.pages || {}).forEach(function (pid) { state.pages[pid] = { texts: {}, images: {} }; });
      applyAll();
      if (typeof W.istaApplyPublished === 'function') {
        try { W.istaApplyPublished(payload); } catch (e) {}
      }
      return true;
    }).catch(function () { return false; });
  }
  VE.pullCloud = pullCloud;

  /* mise à jour en direct : les autres appareils reçoivent le contenu sans
     recharger la page (toutes les 12 s, uniquement si l'onglet est visible) */
  var watchTimer = null, lastSeenVersion = 0;
  function subscribe() {
    if (watchTimer) return;
    watchTimer = setInterval(function () {
      if (D.hidden) return;
      var s = sync(); if (!s || !s.state.online) return;
      s.pull().then(function (payload) {
        if (!payload) return;
        if (payload.version && payload.version !== lastSeenVersion) {
          lastSeenVersion = payload.version;
          if (typeof W.istaApplyPublished === 'function') {
            try { W.istaApplyPublished(payload); } catch (e) {}
          }
          if (state.mode === 'admin' && VE.onCloudUpdate) VE.onCloudUpdate();
        }
      }).catch(function () {});
    }, 12000);
  }
  VE.subscribe = subscribe;

  /* ------------------------------------------------------------- MOT DE PASSE
     Un seul mot de passe, choisi la première fois, mémorisé (empreinte).
     Pas d'adresse e-mail, pas de code technique. */
  function signInWithCode(pass) {
    var s = sync();
    if (!s) return Promise.reject(new Error('cloud-indisponible'));
    return s.checkPassword(pass).then(function (r) {
      if (!r.ok) throw new Error('code-incorrect');
      state.authed = true;
      state.password = pass;
      store('ista-ve-signed', '1');
      return pullCloud().then(function () { subscribe(); return true; });
    });
  }
  VE.signInWithCode = signInWithCode;

  function signOut() {
    state.authed = false;
    storeDel('ista-ve-signed');
    try { W.localStorage.removeItem('ista-site-pass'); } catch (e) {}
  }
  VE.signOut = signOut;

  /* ------------------------------------------------------------- PUBLICATION
     On assemble tout ce que l'administrateur a modifié puis on l'envoie d'un
     seul geste : tous les navigateurs affichent la nouvelle version. */
  function currentDoc() {
    var base = state.doc ? JSON.parse(JSON.stringify(state.doc)) : {};
    base.texts = mergeMaps((state.doc && state.doc.texts) || {}, state.draft.texts, function (k, v) { return v; });
    base.images = mergeMaps((state.doc && state.doc.images) || {}, state.draft.images, function (k, v) { return v; });
    var coll = base.collections || { services: [], actus: [], photos: [] };
    coll.services = (coll.services || []).concat(state.draft.collections.services || []);
    coll.actus = (coll.actus || []).concat(state.draft.collections.actus || []);
    coll.photos = (coll.photos || []).concat(state.draft.collections.photos || []);
    if (state.draft.collections.events) coll.events = (coll.events || []).concat(state.draft.collections.events);
    if (state.draft.collections.news) coll.news = (coll.news || []).concat(state.draft.collections.news);
    base.collections = coll;
    return base;
  }
  VE.currentDoc = currentDoc;

  function publish() {
    var s = sync();
    if (!s) return Promise.reject(new Error('cloud-indisponible'));
    if (!state.authed) return Promise.reject(new Error('non-connecté'));
    var doc = currentDoc();
    return s.publish(doc, state.password || sitePassword()).then(function (r) {
      if (!r.ok) throw new Error(r.raison || 'publication');
      state.doc = doc;
      state.version = r.version;
      state.updatedAt = new Date().toISOString();
      state.draft = { texts: {}, images: {}, collections: { services: [], actus: [], photos: [] } };
      undoStack = [];
      saveDraft();
      applyAll();
      if (typeof W.istaApplyPublished === 'function') {
        try { W.istaApplyPublished({ version: r.version, updatedAt: state.updatedAt, data: doc }); } catch (e) {}
      }
      return r.version;
    });
  }
  VE.publish = publish;

  function mergeMaps(base, add, fn) {
    var out = {};
    Object.keys(base || {}).forEach(function (k) { out[k] = base[k]; });
    Object.keys(add || {}).forEach(function (k) { out[k] = fn(k, add[k]); });
    return out;
  }

  /* ------------------------------------------------------- IMAGES (envoi)
     Compression automatique (max 1600 px, JPEG 82 %) puis envoi au serveur du
     site. Jamais de base64 dans le stockage du navigateur. */
  function compressImage(file, maxSide, quality) {
    var s = sync();
    if (s && s.compress) return s.compress(file, maxSide, quality);
    return Promise.reject(new Error('compression indisponible'));
  }
  VE.compressImage = compressImage;

  function uploadImage(file, pageId) {
    return compressImage(file).then(function (blob) {
      var s = sync();
      return s.uploadPhoto(blob, state.password || sitePassword(), pageId || 'site');
    });
  }
  VE.uploadImage = uploadImage;

  function uploadBlob(blob, pageId) {
    var s = sync();
    if (!s) return Promise.reject(new Error('indisponible'));
    return s.uploadPhoto(blob, state.password || sitePassword(), pageId || 'site');
  }
  VE.uploadBlob = uploadBlob;

  /* export du contenu (mode sans serveur) : fichier à conserver */
  VE.exportContent = function () {
    var s = sync();
    if (!s) return false;
    return s.exportFile(currentDoc());
  };


  /* ================================================================ ÉDITEUR == */
  var undoStack = [];
  var memImages = {};       /* mode démo : aperçu en mémoire, jamais en base */
  var draftKey = 'ista-ve-draft';

  function saveDraft() {
    /* seuls les textes et les ajouts sont conservés localement (jamais d'images) */
    try {
      store(draftKey, JSON.stringify({
        texts: state.draft.texts,
        collections: state.draft.collections,
        at: Date.now()
      }));
    } catch (e) {}
  }
  function loadDraft() {
    try {
      var j = JSON.parse(store(draftKey) || 'null');
      if (!j) return;
      state.draft.texts = j.texts || {};
      state.draft.collections = j.collections || { services: [], actus: [], photos: [] };
    } catch (e) {}
  }
  function clearDraft() {
    state.draft = { texts: {}, images: {}, collections: { services: [], actus: [], photos: [] } };
    undoStack = [];
    storeDel(draftKey);
  }

  function dirty() {
    return Object.keys(state.draft.texts).length + Object.keys(state.draft.images).length +
      state.draft.collections.services.length + state.draft.collections.actus.length +
      state.draft.collections.photos.length;
  }
  VE.dirty = dirty;

  /* ---------------------------------------------------------------- CSS ---- */
  var CSS = '.ista-ve-on .ista-ve-zone { cursor: text; }' +
    '.ista-ve-on .ista-ve-zone:hover { outline: 2px dashed #da9d3c; outline-offset: 3px; border-radius: 4px; }' +
    '.ista-ve-on .ista-ve-zone.ista-ve-active { outline: 2px solid #da9d3c; background: rgba(218,157,60,.10); }' +
    '.ista-ve-on .ista-ve-imgwrap { position: relative; }\n.ista-ve-badge {' +
    '  position: absolute; z-index: 40; display: none; align-items: center; gap: 6px;' +
    '  background: #0f2a44; color: #fff; border: 1px solid rgba(218,157,60,.9);' +
    '  border-radius: 999px; padding: 7px 12px; font: 600 12px/1 Poppins, system-ui, sans-serif;' +
    '  cursor: pointer; box-shadow: 0 8px 22px -8px rgba(6,23,37,.7);\n}' +
    '.ista-ve-on .ista-ve-imgwrap:hover .ista-ve-badge { display: inline-flex; }' +
    '.ista-ve-badge:hover { background: #da9d3c; color: #0f2a44; }\n\n/* barre d\'outils */' +
    '#ista-ve-bar {' +
    '  position: fixed; inset: 0 0 auto 0; z-index: 99990; display: flex; flex-wrap: wrap;' +
    '  align-items: center; gap: 10px; padding: 10px 14px; background: rgba(15,42,68,.98);' +
    '  color: #fff; font: 400 13px/1.2 Poppins, system-ui, sans-serif; backdrop-filter: blur(6px);' +
    '  box-shadow: 0 10px 30px -12px rgba(0,0,0,.6);\n}' +
    '#ista-ve-bar .ve-logo { display: flex; align-items: center; gap: 8px; font-weight: 700; letter-spacing: .02em; }' +
    '#ista-ve-bar .ve-logo b { color: #da9d3c; }\n#ista-ve-bar .ve-spacer { flex: 1 1 auto; }' +
    '#ista-ve-bar select, #ista-ve-bar button, #ista-ve-bar input {' +
    '  font: inherit; border-radius: 10px; border: 1px solid rgba(255,255,255,.18);' +
    '  background: rgba(255,255,255,.07); color: #fff; padding: 9px 12px; cursor: pointer;\n}' +
    '#ista-ve-bar select option { color: #0f2a44; }' +
    '#ista-ve-bar button:hover { background: rgba(255,255,255,.16); }' +
    '#ista-ve-bar .ve-btn-add { background: #1d4f74; border-color: #2c6b96; font-weight: 600; }' +
    '#ista-ve-bar .ve-btn-publish {' +
    '  background: #1a9e5c; border-color: #17b268; color: #fff; font-weight: 700;' +
    '  letter-spacing: .04em; padding: 12px 18px; box-shadow: 0 8px 20px -8px rgba(26,158,92,.9);' +
    '}\n#ista-ve-bar .ve-btn-publish:hover { background: #17b268; }' +
    '#ista-ve-bar .ve-btn-publish[disabled] { opacity: .5; cursor: default; }' +
    '#ista-ve-bar .ve-dot { width: 9px; height: 9px; border-radius: 999px; background: #9aa7b4; display: inline-block; }' +
    '#ista-ve-bar .ve-dot.on { background: #34d399; box-shadow: 0 0 0 3px rgba(52,211,153,.25); }' +
    '#ista-ve-bar .ve-hint { font-size: 12px; color: #c9d6e2; }' +
    'body.ista-ve-on { padding-top: 64px !important; }\n' +
    '/* panneau latéral (connexion / état) */\n#ista-ve-panel {' +
    '  position: fixed; z-index: 99995; right: 16px; top: 76px; width: 330px; max-width: calc(100vw - 32px);' +
    '  background: #fff; color: #0f2a44; border-radius: 16px; padding: 18px;' +
    '  font: 400 13px/1.5 Poppins, system-ui, sans-serif; box-shadow: 0 30px 70px -24px rgba(6,23,37,.55);' +
    '  border: 1px solid #e2e8ef;\n}' +
    '#ista-ve-panel h3 { font: 700 15px/1.3 Poppins, system-ui; margin-bottom: 6px; }' +
    '#ista-ve-panel p { color: #55657a; margin-bottom: 12px; }' +
    '#ista-ve-panel input, #ista-ve-panel select, #ista-ve-panel textarea {' +
    '  width: 100%; padding: 11px 12px; border: 1px solid #d7dee7; border-radius: 10px; font: inherit; margin-bottom: 10px;' +
    '}\n#ista-ve-panel button {' +
    '  width: 100%; padding: 12px; border: 0; border-radius: 10px; font: 700 13px Poppins, system-ui;' +
    '  background: #0f2a44; color: #fff; cursor: pointer;\n}' +
    '#ista-ve-panel button.ve-secondary { background: #eef2f6; color: #0f2a44; }' +
    '#ista-ve-panel .ve-state { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #55657a; margin-bottom: 10px; }' +
    '/* fenêtres « Ajouter » */' +
    '.ista-ve-modal { position: fixed; inset: 0; z-index: 99999; background: rgba(6,23,37,.55); display: flex; align-items: center; justify-content: center; padding: 18px; }' +
    '.ista-ve-modal .card {' +
    '  width: 520px; max-width: 100%; max-height: 90vh; overflow: auto; background: #fff; border-radius: 18px;' +
    '  padding: 22px; font: 400 14px/1.5 Poppins, system-ui, sans-serif; color: #0f2a44;' +
    '  box-shadow: 0 40px 90px -30px rgba(0,0,0,.6);\n}' +
    '.ista-ve-modal h2 { font: 700 19px/1.25 Poppins, system-ui; margin-bottom: 4px; }' +
    '.ista-ve-modal .sub { color: #64748b; font-size: 13px; margin-bottom: 16px; }' +
    '.ista-ve-modal label { display: block; font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: #475569; margin: 12px 0 6px; }' +
    '.ista-ve-modal input, .ista-ve-modal textarea, .ista-ve-modal select {' +
    '  width: 100%; padding: 12px 13px; border: 1px solid #d7dee7; border-radius: 11px; font: inherit;' +
    '}\n.ista-ve-modal textarea { min-height: 84px; resize: vertical; }' +
    '.ista-ve-modal .row { display: flex; gap: 10px; }' +
    '.ista-ve-modal .actions { display: flex; gap: 10px; margin-top: 20px; }' +
    '.ista-ve-modal .actions button { flex: 1; padding: 13px; border-radius: 11px; border: 0; font: 700 14px Poppins, system-ui; cursor: pointer; }' +
    '.ista-ve-modal .actions .ok { background: #1a9e5c; color: #fff; }' +
    '.ista-ve-modal .actions .cancel { background: #eef2f6; color: #0f2a44; }' +
    '.ista-ve-modal .pick { display: flex; align-items: center; gap: 10px; margin-top: 6px; }' +
    '.ista-ve-modal .pick img { width: 64px; height: 48px; object-fit: cover; border-radius: 8px; border: 1px solid #e2e8ef; }' +
    '.ista-ve-modal .pick button { padding: 10px 14px; border-radius: 10px; border: 1px dashed #94a3b8; background: #f8fafc; cursor: pointer; font: 600 13px Poppins; }' +
    '/* bloc d\'ajouts */\n.ista-ve-extra { padding: 56px 20px; background: #fff; }' +
    '.ista-ve-extra .ve-extra-inner { max-width: 1180px; margin: 0 auto; }' +
    '.ista-ve-extra h2 { font: 700 30px/1.2 Cinzel, Georgia, serif; color: #0f2a44; margin-bottom: 22px; }' +
    '.ista-ve-extra h2:after { content: \'\'; display: block; width: 64px; height: 3px; background: #da9d3c; margin-top: 12px; }' +
    '.ve-grid { display: grid; gap: 18px; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }' +
    '.ve-card { border: 1px solid #e6ebf1; border-radius: 14px; overflow: hidden; background: #fff; display: flex; flex-direction: column; }' +
    '.ve-card .vec-img img { width: 100%; height: 170px; object-fit: cover; display: block; }' +
    '.ve-card-body { padding: 16px; }' +
    '.ve-card-body h3 { font: 700 16px/1.35 Poppins, system-ui; color: #0f2a44; margin-bottom: 6px; }' +
    '.ve-card-body p { color: #5b6b7c; font-size: 13.5px; line-height: 1.55; }' +
    '.ve-card .vec-price { margin-top: 10px; font: 700 15px Poppins, system-ui; color: #b5842a; }' +
    '.ve-card .vec-date { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; margin-bottom: 6px; }' +
    '/* messages */\n#ista-ve-toast {' +
    '  position: fixed; z-index: 100000; left: 50%; bottom: 26px; transform: translate(-50%, 20px);' +
    '  background: #0f2a44; color: #fff; padding: 14px 20px; border-radius: 12px; opacity: 0;' +
    '  font: 600 13.5px Poppins, system-ui; transition: all .25s ease; pointer-events: none; max-width: 92vw; text-align: center;' +
    '  box-shadow: 0 20px 50px -20px rgba(0,0,0,.7);\n}' +
    '#ista-ve-toast.on { opacity: 1; transform: translate(-50%, 0); }' +
    '#ista-ve-toast.ok { background: #1a9e5c; }\n#ista-ve-toast.err { background: #b42318; }' +
    '@media (max-width: 720px) {' +
    '  #ista-ve-bar { gap: 8px; padding: 8px 10px; font-size: 12px; }' +
    '  #ista-ve-bar .ve-hint { display: none; }\n  #ista-ve-bar select { max-width: 42vw; }' +
    '  #ista-ve-bar .ve-btn-publish { padding: 10px 12px; }' +
    '  body.ista-ve-on { padding-top: 96px !important; }\n}\n  ';

  function ensureCSS() {
    if (D.getElementById('ista-ve-css')) return;
    var st = D.createElement('style');
    st.id = 'ista-ve-css';
    st.appendChild(D.createTextNode(CSS));
    D.head.appendChild(st);
  }

  /* ------------------------------------------------------------- messages -- */
  function toast(msg, kind, ms) {
    ensureCSS();
    var t = D.getElementById('ista-ve-toast');
    if (!t) { t = D.createElement('div'); t.id = 'ista-ve-toast'; D.body.appendChild(t); }
    t.className = 'on ' + (kind || '');
    t.textContent = msg;
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.className = ''; }, ms || 3200);
  }
  VE.toast = toast;

  /* --------------------------------------------------------- mode édition --- */
  function enterAdmin() {
    if (state.mode === 'admin') { decorate(); return; }
    loadDraft();   /* les essais non publiés ne concernent que l'administrateur */
    state.mode = 'admin';
    ensureCSS();
    D.documentElement.classList.add('ista-ve-lock');
    D.body.classList.add('ista-ve-on');
    D.body.classList.remove('pro-mode');
    var pro = D.getElementById('pro-root');
    if (pro) { pro.classList.add('hidden'); pro.style.display = ''; pro.innerHTML = ''; }
    var legacy = D.getElementById('admin-root');
    if (legacy) { legacy.classList.add('hidden'); legacy.style.display = 'none'; }
    /* on rétablit l'enveloppe publique (au cas où une console l'a masquée) */
    ['header', 'footer'].forEach(function (s) { var e = $(s); if (e) e.style.display = ''; });
    $$('body > main').forEach(function (m) { m.style.display = ''; });
    /* le pop-up d'accueil masquerait les clics : on le referme en édition */
    try {
      if (W.closeHomePopup) W.closeHomePopup();
      var hp = D.getElementById('home-popup');
      if (hp) { hp.classList.add('hidden'); hp.style.display = 'none'; }
    } catch (e) {}
    state.currentPage = currentPageId();
    showPage(state.currentPage);
    decorate();          /* les zones cliquables existent dès l'ouverture */
    renderBar();
    bindEditing();
    applyAll();
    toast(state.authed ? 'Mode édition activé — cliquez sur un texte pour le modifier.'
      : 'Mode édition — connectez-vous avec votre code pour publier.', '');
  }
  VE.enterAdmin = enterAdmin;

  function exitAdmin() {
    state.mode = 'public';
    D.body.classList.remove('ista-ve-on');
    D.documentElement.classList.remove('ista-ve-lock');
    var bar = D.getElementById('ista-ve-bar');
    if (bar) bar.remove();
    var panel = D.getElementById('ista-ve-panel');
    if (panel) panel.remove();
    $$('.ista-ve-modal').forEach(function (m) { m.remove(); });
    $$('[contenteditable="true"]').forEach(function (e) { e.removeAttribute('contenteditable'); e.classList.remove('ista-ve-active'); });
    $$('.ista-ve-badge').forEach(function (b) { b.remove(); });
    $$('.ista-ve-imgwrap').forEach(function (w) { w.classList.remove('ista-ve-imgwrap'); });
    showPage(state.currentPage);
    try {
      if (history.replaceState) history.replaceState(null, '', location.pathname + location.search);
      else location.hash = '';
    } catch (e) {}
    toast('Vous voyez maintenant le site comme vos visiteurs.', 'ok');
  }
  VE.exitAdmin = exitAdmin;

  function currentPageId() {
    var visible = $$('.page-view').filter(function (v) { return !v.classList.contains('hidden'); })[0];
    if (!visible) return 'accueil';
    return (visible.id || '').replace(/^page-/, '') || 'accueil';
  }

  /* ------------------------------------------------------------- barre ------ */
  function renderBar() {
    var old = D.getElementById('ista-ve-bar');
    if (old) old.remove();
    var bar = D.createElement('div');
    bar.id = 'ista-ve-bar';
    bar.setAttribute('data-ve-skip', '1');
    bar.innerHTML =
      '<span class="ve-logo">✏️ <b>Mode édition</b></span>' +
      '<select id="ista-ve-page" title="Choisir la page à modifier">' +
      PAGES.map(function (p) {
        return '<option value="' + p[0] + '"' + (p[0] === state.currentPage ? ' selected' : '') + '>' + esc(p[1]) + '</option>';
      }).join('') + '</select>' +
      '<button class="ve-btn-add" id="ista-ve-add-photo">+ Ajouter une photo</button>' +
      '<button class="ve-btn-add" id="ista-ve-add-service">+ Ajouter un service / produit</button>' +
      '<button class="ve-btn-add" id="ista-ve-add-news">+ Ajouter une actualité</button>' +
      '<span class="ve-spacer"></span>' +
      '<span class="ve-hint"><span class="ve-dot ' + (state.authed ? 'on' : '') + '"></span> ' +
      (state.authed ? 'Connecté' : 'Non connecté') + ' · v' + (state.version || 0) + '</span>' +
      '<button id="ista-ve-undo" title="Annuler la dernière modification">↶ Annuler</button>' +
      '<button id="ista-ve-account">' + (state.authed ? 'Mon compte' : 'Se connecter') + '</button>' +
      '<button class="ve-btn-publish" id="ista-ve-publish">PUBLIER LES MODIFICATIONS</button>' +
      '<button id="ista-ve-exit" title="Fermer l’édition">✕ Quitter</button>';
    D.body.appendChild(bar);

    $('#ista-ve-page').addEventListener('change', function () {
      state.currentPage = this.value;
      showPage(state.currentPage);
      window.scrollTo(0, 0);
      applyPage(state.currentPage);
    });
    $('#ista-ve-add-photo').addEventListener('click', function () { openAdd('photos'); });
    $('#ista-ve-add-service').addEventListener('click', function () { openAdd('services'); });
    $('#ista-ve-add-news').addEventListener('click', function () { openAdd('actus'); });
    $('#ista-ve-undo').addEventListener('click', undoLast);
    $('#ista-ve-account').addEventListener('click', openAccount);
    $('#ista-ve-publish').addEventListener('click', onPublish);
    $('#ista-ve-exit').addEventListener('click', exitAdmin);
  }

  /* --------------------------------------------------- édition des textes --- */
  var activeEl = null;
  function bindEditing() {
    if (bindEditing.done) return;
    bindEditing.done = true;
    D.addEventListener('click', function (ev) {
      if (state.mode !== 'admin') return;
      if (ev.target.closest('#ista-ve-bar, #ista-ve-panel, .ista-ve-modal, .ista-ve-badge')) {
        if (activeEl) commitEdit();   /* valider le texte en cours avant toute action */
        return;
      }
      var zone = ev.target.closest('.ista-ve-zone');
      if (!zone) return;
      ev.preventDefault();
      startEdit(zone);
    }, true);
    /* cliquer n'importe où ailleurs valide la modification en cours */
    D.addEventListener('focusout', function (ev) {
      if (activeEl && ev.target === activeEl) setTimeout(function () { if (activeEl) commitEdit(); }, 0);
    }, true);
    D.addEventListener('keydown', function (ev) {
      if (!activeEl) return;
      if (ev.key === 'Escape') { ev.preventDefault(); cancelEdit(); }
      if (ev.key === 'Enter' && !/^(P|DIV|LI|BLOCKQUOTE)$/.test(activeEl.tagName)) { ev.preventDefault(); commitEdit(); }
    }, true);
  }

  function markZones(pageId) {
    var keys = buildKeys(pageId);
    marked[pageId] = true;
    keys.texts.forEach(function (t) { t.el.classList.add('ista-ve-zone'); });
    keys.images.forEach(function (i) { wrapImage(i); });
  }

  function wrapImage(item) {
    var img = item.el;
    if (img.__veWrapped) return;
    img.__veWrapped = true;
    var parent = img.parentNode;
    if (!parent) return;
    var wrap = D.createElement('span');
    wrap.className = 'ista-ve-imgwrap';
    wrap.setAttribute('data-ve-skip', '1');
    wrap.style.display = 'block';
    wrap.style.position = 'relative';
    parent.insertBefore(wrap, img);
    wrap.appendChild(img);
    var badge = D.createElement('span');
    badge.className = 'ista-ve-badge';
    badge.innerHTML = '🖼 Changer l’image';
    badge.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      pickImageFor(item.key, img);
    });
    wrap.appendChild(badge);
  }

  function startEdit(el) {
    if (activeEl && activeEl !== el) commitEdit();
    activeEl = el;
    el.dataset.veBackup = el.textContent;
    el.setAttribute('contenteditable', 'true');
    el.classList.add('ista-ve-active');
    el.focus();
    try {
      var r = D.createRange(); r.selectNodeContents(el);
      var sel = W.getSelection(); sel.removeAllRanges(); sel.addRange(r);
    } catch (e) {}
    toast('Tapez votre texte, puis cliquez ailleurs (ou appuyez sur Entrée).', '', 2600);
  }

  function commitEdit() {
    if (!activeEl) return;
    var el = activeEl, key = el.getAttribute('data-ve-key');
    var before = el.dataset.veBackup || '';
    var after = norm(el.textContent);
    el.removeAttribute('contenteditable');
    el.classList.remove('ista-ve-active');
    el.dataset.veBackup = '';
    activeEl = null;
    if (!key || norm(before) === after) return;
    state.draft.texts[key] = { v: after, o: norm(before) };
    undoStack.push({ type: 'text', key: key, prev: norm(before), next: after });
    saveDraft();
    toast('Modification enregistrée — cliquez sur « PUBLIER » pour la mettre en ligne.', '', 2600);
  }
  VE.commitEdit = commitEdit;

  function cancelEdit() {
    if (!activeEl) return;
    var el = activeEl;
    el.textContent = el.dataset.veBackup || el.textContent;
    el.removeAttribute('contenteditable');
    el.classList.remove('ista-ve-active');
    el.dataset.veBackup = '';
    activeEl = null;
  }

  function undoLast() {
    if (activeEl) commitEdit();
    var a = undoStack.pop();
    if (!a) { toast('Rien à annuler.', '', 2000); return; }
    if (a.type === 'text') {
      delete state.draft.texts[a.key];
      var el = D.querySelector('[data-ve-key="' + a.key + '"]');
      if (el) el.textContent = a.prev;
      if (state.pages[a.key.split('|')[1]] && state.pages[a.key.split('|')[1]].texts) {
        delete state.pages[a.key.split('|')[1]].texts[a.key];
      }
      toast('Modification annulée.', 'ok', 2200);
    } else if (a.type === 'image') {
      delete state.draft.images[a.key];
      delete memImages[a.key];
      var img = D.querySelector('[data-ve-key="' + a.key + '"]');
      if (img && a.prev) img.setAttribute('src', a.prev);
      toast('Image précédente rétablie.', 'ok', 2200);
    } else if (a.type === 'add') {
      var list = state.draft.collections[a.kind] || [];
      state.draft.collections[a.kind] = list.filter(function (it) { return it.id !== a.id; });
      applyAll();
      toast('Ajout annulé.', 'ok', 2200);
    }
    saveDraft();
  }
  VE.undoLast = undoLast;

  /* ------------------------------------------------------------- images ---- */
  function filePicker(cb) {
    var inp = D.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.style.display = 'none';
    inp.setAttribute('data-ve-file', '1');
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (f) cb(f);
    });
    D.body.appendChild(inp);
    inp.click();
    setTimeout(function () { if (inp.parentNode) inp.parentNode.removeChild(inp); }, 90000);
  }

  function pickImageFor(key, imgEl) {
    filePicker(function (file) {
      toast('Photo en cours de préparation…', '', 2000);
      var prev = imgEl.getAttribute('src');
      var pageId = key.split('|')[1];
      uploadImage(file, pageId).then(function (url) {
        state.draft.images[key] = { src: url };
        undoStack.push({ type: 'image', key: key, prev: prev });
        imgEl.removeAttribute('srcset');
        imgEl.setAttribute('src', url);
        saveDraft();
        toast('Image remplacée. Cliquez sur « PUBLIER » pour la mettre en ligne.', 'ok', 3000);
      }).catch(function (err) {
        /* mode démonstration ou cloud indisponible : aperçu en mémoire uniquement */
        compressImage(file).then(function (blob) {
          var url = URL.createObjectURL(blob);
          memImages[key] = url;
          state.draft.images[key] = { src: url, local: true };
          imgEl.setAttribute('src', url);
          saveDraft();
          toast('Aperçu affiché. Pour que cette photo apparaisse sur les autres appareils, ' +
            'activez la connexion cloud (bouton « Mon compte »).', 'err', 6000);
        }).catch(function () { toast('Impossible de lire cette image.', 'err'); });
      });
    });
  }

  /* -------------------------------------------------------- ajouts guidés -- */
  function openAdd(kind) {
    ensureCSS();
    var titles = {
      photos: ['Ajouter une photo', 'Elle apparaîtra dans la galerie de la page choisie.'],
      services: ['Ajouter un service / produit', 'Un titre, une courte description, un prix si besoin.'],
      actus: ['Ajouter une actualité', 'Une nouvelle visible par tous vos visiteurs.']
    };
    var t = titles[kind];
    var modal = D.createElement('div');
    modal.className = 'ista-ve-modal';
    modal.innerHTML =
      '<div class="card" role="dialog" aria-modal="true">' +
      '<h2>' + esc(t[0]) + '</h2><div class="sub">' + esc(t[1]) + '</div>' +
      '<label>Titre</label><input id="ve-f-title" placeholder="Ex. : Licence Réseaux & Cybersécurité">' +
      '<label>Description</label><textarea id="ve-f-text" placeholder="Quelques mots simples, sans jargon."></textarea>' +
      '<div class="row">' +
      (kind !== 'photos' ? '<div style="flex:1"><label>Prix (facultatif)</label><input id="ve-f-price" placeholder="Ex. : 250 000 FCFA / an"></div>' : '') +
      '<div style="flex:1"><label>Page</label><select id="ve-f-page">' +
      PAGES.map(function (p) {
        var d = kind === 'actus' ? (p[0] === 'actualites' ? '" selected' : '') : (p[0] === state.currentPage ? ' selected' : '');
        return '<option value="' + p[0] + '"' + d + '>' + esc(p[1]) + '</option>';
      }).join('') + '</select></div></div>' +
      '<label>Photo</label>' +
      '<div class="pick"><img id="ve-f-prev" alt="" style="display:none"><button type="button" id="ve-f-pick">📷 Choisir une photo</button></div>' +
      '<div class="actions"><button class="cancel" id="ve-f-cancel">Annuler</button><button class="ok" id="ve-f-ok">Ajouter</button></div>' +
      '</div>';
    D.body.appendChild(modal);
    var chosen = null, previewURL = null;

    $('#ve-f-pick', modal).addEventListener('click', function () {
      filePicker(function (file) {
        toast('Préparation de la photo…', '', 1600);
        compressImage(file).then(function (blob) {
          chosen = blob;
          previewURL = URL.createObjectURL(blob);
          var p = $('#ve-f-prev', modal);
          p.src = previewURL; p.style.display = 'block';
        }).catch(function () { toast('Image illisible.', 'err'); });
      });
    });
    $('#ve-f-cancel', modal).addEventListener('click', function () { modal.remove(); });
    modal.addEventListener('click', function (e) { if (e.target === modal) modal.remove(); });
    $('#ve-f-ok', modal).addEventListener('click', function () {
      var title = norm($('#ve-f-title', modal).value) || (kind === 'photos' ? 'Photo' : 'Sans titre');
      var text = norm($('#ve-f-text', modal).value);
      var price = $('#ve-f-price', modal) ? norm($('#ve-f-price', modal).value) : '';
      var page = $('#ve-f-page', modal).value;
      var id = uid();
      var item = { id: id, title: title, text: text, price: price, page: page, at: new Date().toISOString() };
      var finish = function (imgURL) {
        if (imgURL) item.image = imgURL;
        state.draft.collections[kind].push(item);
        undoStack.push({ type: 'add', kind: kind, id: id });
        saveDraft();
        modal.remove();
        if (kind === 'actus') { showPage(page); state.currentPage = page; }
        applyAll();
        renderBar();
        toast('Ajout enregistré. Cliquez sur « PUBLIER » pour le mettre en ligne.', 'ok', 3200);
      };
      if (chosen) {
        if (previewURL) URL.revokeObjectURL(previewURL);
        var fd = chosen;
        /* envoi vers le cloud ; sans cloud, aperçu local (jamais en base) */
        var tmpURL = URL.createObjectURL(fd);
        uploadBlob(fd, page).then(finish).catch(function () {
          toast('Aperçu local de la photo. Activez le cloud pour la partager.', 'err', 5000);
          finish(tmpURL);
        });
      } else finish(null);
    });
    setTimeout(function () { var f = $('#ve-f-title', modal); if (f) f.focus(); }, 60);
  }

  /* -------------------------------------------------------------- publier -- */
  function onPublish() {
    if (state.mode !== 'admin') return;
    if (activeEl) commitEdit();
    if (!state.authed) {
      openAccount();
      toast('Entrez votre mot de passe pour publier.',
        'err', 3600);
      return;
    }
    if (!dirty()) { toast('Aucune modification à publier pour le moment.', '', 2600); return; }
    var btn = D.getElementById('ista-ve-publish');
    if (btn) { btn.disabled = true; btn.textContent = 'Publication en cours…'; }
    publish().then(function (v) {
      if (btn) { btn.disabled = false; btn.textContent = 'PUBLIER LES MODIFICATIONS'; }
      renderBar();
      var s1 = sync();
      var shared = !!(s1 && s1.state && s1.state.online);
      toast(shared
        ? '✅ Vos modifications sont en ligne pour tout le monde ! (version ' + v + ')'
        : '✅ Modifications enregistrées sur cet appareil. Utilisez « Enregistrer la mise à jour » pour les emporter.', 'ok', 5600);
    }).catch(function (err) {
      if (btn) { btn.disabled = false; btn.textContent = 'PUBLIER LES MODIFICATIONS'; }
      if (String(err && err.message) === 'non-connecté') { openAccount(); return; }
      toast(String(err && err.message || '').indexOf('Mot de passe') === 0
        ? String(err.message)
        : 'La publication n’a pas abouti. Vérifiez votre connexion internet, puis réessayez.', 'err', 6000);
    });
  }
  VE.onPublish = onPublish;

  /* -------------------------------------------------------------- compte --- */
  function s0PasswordSet() {
    var s = sync();
    return !!(s && s.state && (s.state.passwordSet || (function () {
      try { return !!W.localStorage.getItem('ista-site-pass'); } catch (e) { return false; }
    })()));
  }

  function openAccount(focus) {
    ensureCSS();
    var old = D.getElementById('ista-ve-panel');
    if (old) old.remove();
    var p = D.createElement('div');
    p.id = 'ista-ve-panel';
    p.setAttribute('data-ve-skip', '1');
    var cloudLine = cloudReady()
      ? '<div class="ve-state"><span class="ve-dot ' + (state.authed ? 'on' : '') + '"></span>' +
        (state.authed ? 'Connecté · version ' + state.version + ' en ligne' : 'Publication partagée disponible — connectez-vous') + '</div>'
      : '<div class="ve-state"><span class="ve-dot"></span>Mode aperçu : vos essais restent sur cet appareil. ' +
        'Pour publier sur tous les appareils, ouvrez le site depuis sa version en ligne (netlify.app).</div>';

    if (!state.authed) {
      var setup = !s0PasswordSet();
      p.innerHTML = '<h3>' + (setup ? 'Choisissez votre mot de passe' : 'Entrez votre mot de passe') + '</h3>' +
        '<p>' + (setup
          ? 'Première connexion : choisissez le mot de passe de votre site. Il sera demandé à chaque fois, ' +
            'et c’est lui qui protège la publication. Notez-le quelque part de sûr.'
          : 'Saisissez le mot de passe du site pour modifier et publier.') + '</p>' +
        '<input id="ve-pin" type="password" autocomplete="current-password" placeholder="Mot de passe (4 caractères minimum)">' +
        (setup ? '<input id="ve-pin2" type="password" autocomplete="new-password" placeholder="Répétez le mot de passe">' : '') +
        '<button id="ve-login">' + (setup ? 'Choisir ce mot de passe' : 'Entrer') + '</button>' +
        '<p style="margin-top:10px;font-size:12px">Aucun compte à créer, aucune clé à copier : le mot de passe est ' +
        'enregistré sur le site lui-même.</p>' +
        '<button class="ve-secondary" id="ve-console">Console avancée</button>' +
        '<button class="ve-secondary" id="ve-close" style="margin-top:6px">Fermer</button>';
      D.body.appendChild(p);
      var go = function () {
        var code = $('#ve-pin', p).value;
        var code2 = $('#ve-pin2', p);
        if (code2 && code2.value !== code) { toast('Les deux mots de passe ne sont pas identiques.', 'err', 3600); return; }
        $('#ve-login', p).textContent = 'Un instant…';
        signInWithCode(code).then(function () {
          p.remove(); renderBar(); applyAll();
          toast('Bienvenue ! Vous pouvez modifier le site et publier.', 'ok', 3600);
        }).catch(function (e) {
          $('#ve-login', p).textContent = setup ? 'Choisir ce mot de passe' : 'Entrer';
          toast(String(e.message) === 'code-incorrect'
            ? 'Mot de passe incorrect. Réessayez.'
            : 'Le mot de passe doit comporter au moins 4 caractères.', 'err', 4600);
        });
      };
      $('#ve-login', p).addEventListener('click', go);
      $('#ve-pin', p).addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
      $('#ve-console', p).addEventListener('click', function () {
        p.remove();
        try { location.hash = '#console'; } catch (e) {}
        if (W.istaApplyRoute) W.istaApplyRoute();
      });
      $('#ve-close', p).addEventListener('click', function () { p.remove(); });
      setTimeout(function () { var i = $('#ve-pin', p); if (i) i.focus(); }, 60);
      return;
    }

    p.innerHTML = '<h3>Mon compte</h3>' + cloudLine +
      '<p>Version en ligne : <b>v' + state.version + '</b>' +
      (state.updatedAt ? '<br>Dernière publication : ' + esc(new Date(state.updatedAt).toLocaleString('fr-FR')) : '') +
      '<br>Modifications non publiées : <b>' + dirty() + '</b></p>' +
      '<button id="ve-publish2" style="background:#1a9e5c">Publier maintenant</button>' +
      '<button class="ve-secondary" id="ve-savefile">Enregistrer la mise à jour (fichier)</button>' +
      '<button class="ve-secondary" id="ve-reload">Recharger le contenu en ligne</button>' +
      '<button class="ve-secondary" id="ve-logout">Se déconnecter</button>' +
      '<button class="ve-secondary" id="ve-console">Console avancée</button>' +
      '<button class="ve-secondary" id="ve-close">Fermer</button>';
    D.body.appendChild(p);
    $('#ve-console', p).addEventListener('click', function () {
      p.remove();
      try { location.hash = '#console'; } catch (e) {}
      if (W.istaApplyRoute) W.istaApplyRoute();
    });
    $('#ve-savefile', p).addEventListener('click', function () {
      VE.exportContent();
      toast('Fichier de mise à jour enregistré dans vos téléchargements.', 'ok', 4200);
    });
    $('#ve-publish2', p).addEventListener('click', function () { p.remove(); onPublish(); });
    $('#ve-reload', p).addEventListener('click', function () {
      clearDraft(); applyAll(); pullCloud().then(function () {
        p.remove(); renderBar();
        toast('Contenu rechargé depuis la version en ligne.', 'ok');
      });
    });
    $('#ve-logout', p).addEventListener('click', function () {
      signOut(); p.remove(); renderBar();
      toast('Vous êtes déconnecté.', '', 2400);
    });
    $('#ve-close', p).addEventListener('click', function () { p.remove(); });
  }
  VE.openAccount = openAccount;

  /* ------------------------------------------------------------- marquage -- */
  var marked = {};

  function decorate() {
    if (state.mode !== 'admin') return;
    PAGES.forEach(function (p) { markZones(p[0]); });
  }

  /* ------------------------------------------------------------- démarrage - */
  function boot() {
    state.configured = true;
    state.authed = store('ista-ve-signed') === '1';
    state.password = sitePassword();
    /* 1) le contenu d'origine est déjà dans la page ; le contenu publié est
          appliqué dès qu'il arrive (aucune attente, aucune page vide). */
    var s0 = sync();
    if (s0) {
      s0.start().then(function () { return pullCloud(); }).then(function () {
        subscribe();
        if (state.mode === 'admin') renderBar();
      }).catch(function () {});
    }
    /* 2) re-application douce après les rendus des autres modules */
    [0, 350, 1200, 2600].forEach(function (ms) {
      setTimeout(function () { if (state.mode === 'admin') applyAll(); }, ms);
    });
    if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', decorate);
    else decorate();
  }

  /* --------------------------------------------------------------- API ----- */
  VE.open = function () {
    enterAdmin();
    /* on vérifie d'abord si un mot de passe existe déjà, puis on propose la
       connexion : le panneau montre toujours le bon formulaire. */
    /* le mot de passe n'est demandé qu'au moment de publier */
  };
  VE.close = exitAdmin;

  /* quitte le mode édition sans effacer l'ancre courante (bascule vers une
     autre interface, sans message ni changement d'URL) */
  VE.stop = function () {
    if (state.mode !== 'admin') return;
    state.mode = 'public';
    D.body.classList.remove('ista-ve-on');
    D.documentElement.classList.remove('ista-ve-lock');
    ['ista-ve-bar', 'ista-ve-panel'].forEach(function (id) {
      var e = D.getElementById(id); if (e) e.remove();
    });
    $$('.ista-ve-modal').forEach(function (m) { m.remove(); });
    $$('[contenteditable="true"]').forEach(function (e) { e.removeAttribute('contenteditable'); e.classList.remove('ista-ve-active'); });
    $$('.ista-ve-badge').forEach(function (b) { b.remove(); });
    $$('.ista-ve-imgwrap').forEach(function (w) { w.classList.remove('ista-ve-imgwrap'); });
  };
  VE.state = state;
  VE.pages = PAGES;
  VE.fileMode = FILE;

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window, document);
