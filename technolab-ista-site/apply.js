/* ============================================================================
   APPLICATION DU CONTENU PUBLIÉ + VISIBILITÉ GARANTIE
   ----------------------------------------------------------------------------
   Deux responsabilités, aucune dépendance externe :

   1) VISIBILITÉ (le bug « Annonces — À la une » invisible)
      Les effets d'apparition (.ista-reveal) partaient de opacity:0 et
      attendaient un IntersectionObserver. Sur Firefox/Edge en ligne, quand
      l'observateur ne se déclenche pas (protection anti-pistage, restauration
      d'onglet, réseau lent), le bloc restait invisible.
      → Le contenu est désormais visible PAR DÉFAUT. L'animation ne fait que
        l'accentuer, elle ne peut plus jamais cacher quoi que ce soit :
        • filet de sécurité CSS (animation désactivée si le script ne tourne pas) ;
        • minuterie qui force l'affichage après 1 s, puis 2,5 s ;
        • à chaque changement de page, chaque retour d'onglet, chaque impression ;
        • et si l'observateur échoue, tout est affiché immédiatement.

   2) CONTENU PUBLIÉ
      Le contenu publié (textes, photos, annonces, actualités, agenda) est
      appliqué à la page, y compris les éléments créés dynamiquement. Les
      textes d'origine écrits dans le fichier restent le secours.
   ========================================================================== */
(function (W, D) {
  'use strict';

  /* ========================================================== 1. VISIBILITÉ */

  var VIS_CSS = [
    '/* sécurité anti-invisibilité : l’animation ne peut plus rien cacher */',
    'html.ista-vis { --ista-vis: 1; }',
    '.ista-reveal{opacity:1 !important;transform:none !important;}',
    '.ista-reveal:not(.is-visible){opacity:1 !important;transform:none !important;}',
    '@media (prefers-reduced-motion: reduce){.ista-reveal{opacity:1 !important;transform:none !important;transition:none !important;}}'
  ].join('\n');

  function injectSafetyCss() {
    if (D.getElementById('ista-vis-safety')) return;
    var st = D.createElement('style');
    st.id = 'ista-vis-safety';
    st.textContent = VIS_CSS +
      '\n.ve-grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));}' +
      '.ista-ve-extra .ve-card{background:#fff;border:1px solid #e5e7eb;box-shadow:0 1px 2px rgba(0,0,0,.04);}' +
      '.ista-ve-extra .ve-card img{width:100%;height:100%;object-fit:cover;}';
    (D.head || D.documentElement).appendChild(st);
  }

  /* marque comme visibles tous les blocs d'apparition présents dans la page */
  function forceReveal(root) {
    try {
      var scope = root || D;
      var list = scope.querySelectorAll('.ista-reveal, .ista-anim, [data-ista-reveal]');
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        if (el.classList && !el.classList.contains('is-visible')) el.classList.add('is-visible');
        if (el.style && el.style.opacity === '0') el.style.opacity = '';
        if (el.style && el.style.transform) el.style.transform = '';
      }
    } catch (e) {}
  }

  /* observe les ajouts de contenu (pages, listes, pop-ups) */
  var lastMutationApply = 0;

  function watchNewContent() {
    if (!W.MutationObserver || !D.body) return;
    try {
      var mo = new W.MutationObserver(function (muts) {
        var touched = false;
        for (var i = 0; i < muts.length; i++) {
          if (muts[i].addedNodes && muts[i].addedNodes.length) { touched = true; break; }
        }
        if (touched) {
          forceReveal(D);
          var now = Date.now();
          if (now - lastMutationApply > 400) {
            lastMutationApply = now;
            var pl = W.ISTA_PUBLISHED;
            if (pl && pl.data) { try { applyStatic(pl.data); } catch (e) {} }
            applyDynamic();
          }
        }
      });
      mo.observe(D.body, { childList: true, subtree: true });
    } catch (e) {}
  }

  function installVisibility() {
    injectSafetyCss();
    try { injectMenuCss(); } catch (e) {}
    forceReveal(D);

    /* 1) immédiat, puis après les routines d'animation des autres modules */
    var delays = [0, 120, 400, 1000, 2500];
    delays.forEach(function (ms) { setTimeout(function () { forceReveal(D); }, ms); });

    /* 2) changements de page (le routeur du site réaffiche des sections) */
    W.addEventListener('hashchange', function () { setTimeout(function () { forceReveal(D); }, 60); });

    /* 3) retour sur l'onglet, redimensionnement, impression */
    D.addEventListener('visibilitychange', function () { if (!D.hidden) forceReveal(D); });
    W.addEventListener('focus', function () { forceReveal(D); });
    W.addEventListener('resize', function () { forceReveal(D); });
    W.addEventListener('beforeprint', function () { forceReveal(D); });

    /* 4) filet ultime : plus aucune section à l'opacité 0 après 3 s */
    setTimeout(function () {
      try {
        var all = D.querySelectorAll('section, article, .ista-reveal');
        for (var i = 0; i < all.length; i++) {
          var el = all[i];
          if (el.classList && el.classList.contains('ista-reveal')) el.classList.add('is-visible');
        }
      } catch (e) {}
    }, 3000);

    /* 5) si l'observateur d'intersection est absent ou en échec */
    if (!('IntersectionObserver' in W)) forceReveal(D);
  }

  /* ====================================================== 2. CONTENU PUBLIÉ */

  function val(v) {
    if (v && typeof v === 'object') {
      if (v.src !== undefined) return v.src;         /* image : {src: url} */
      if (v.v !== undefined) return v.v;             /* texte : {v, o} */
      if (v.value !== undefined) return v.value;
      return '';
    }
    return v;
  }

  function txt(id, value) {
    value = val(value);
    if (value === undefined || value === null || value === '') return;
    var el = D.getElementById(id);
    if (!el) return;
    if (el.textContent !== String(value)) el.textContent = String(value);
  }
  function html(id, value) {
    value = val(value);
    if (value === undefined || value === null || value === '') return;
    var el = D.getElementById(id);
    if (el) el.innerHTML = String(value);
  }
  function img(id, value) {
    value = val(value);
    if (!value) return;
    var el = D.getElementById(id);
    if (el && el.getAttribute('src') !== value) el.setAttribute('src', value);
  }

  /* texte ciblé par sa position dans une section (pour les zones de l'éditeur) */
  function byKey(key) {
    return D.querySelector('[data-ve-key="' + key + '"]');
  }

  function applyStatic(d) {
    if (!d) return;
    var pages = d.pages || {};

    /* textes saisis dans l'éditeur visuel (clés t|<page>|<n>) */
    var texts = d.texts || {};
    Object.keys(texts).forEach(function (k) {
      var el = byKey(k);
      var v = val(texts[k]);
      if (!el) {
        /* la clé vient d'une autre numérotation : on retrouve la zone par son
           texte d'origine (indispensable pour les visiteurs) */
        var origin = (texts[k] && typeof texts[k] === 'object') ? texts[k].o : null;
        if (origin) {
          var all = D.querySelectorAll('h1,h2,h3,h4,p,span,a,button,li,strong,small,div');
          for (var i = 0; i < all.length; i++) {
            var t = (all[i].textContent || '').trim();
            if (t === String(origin).trim() && all[i].children.length === 0) { el = all[i]; break; }
          }
        }
      }
      if (!el || v === undefined || v === null) return;
      if (el.getAttribute('data-ve-tag') === 'img') el.setAttribute('src', v);
      else if ((el.textContent || '') !== String(v)) el.textContent = String(v);
    });
    var images = d.images || {};
    /* textes modifiés depuis la console : repérés par leur texte d'origine */
    var allTexts = {};
    Object.keys(texts || {}).forEach(function (k) { allTexts[k] = texts[k]; });
    Object.keys(d.textsByPage || {}).forEach(function (pid) {
      var m = d.textsByPage[pid] || {};
      Object.keys(m).forEach(function (k) { if (k.indexOf('o:') === 0) allTexts[k] = m[k]; });
    });
    Object.keys(texts || {}).forEach(function (k) { if (k.indexOf('o:') === 0) allTexts[k] = texts[k]; });

    Object.keys(allTexts).forEach(function (k) {
      if (k.indexOf('o:') !== 0) return;
      var origin = k.slice(2);
      var nouveau = val(allTexts[k]);
      if (!origin || nouveau === '') return;
      var all = D.querySelectorAll('h1,h2,h3,h4,p,li,a,button,strong,small,span,div');
      for (var i = 0; i < all.length; i++) {
        var e = all[i];
        if (e.children.length) continue;
        if (e.closest && e.closest('#ista-con')) continue;
        if ((e.textContent || '').trim() === origin) { e.textContent = nouveau; break; }
      }
    });

    Object.keys(images).forEach(function (k) {
      var el = byKey(k);
      var v = val(images[k]);
      if (el && v) el.setAttribute('src', v);
    });

    /* textes saisis dans les formulaires de la console (page par page) */
    Object.keys(d.textsByPage || {}).forEach(function (pid) {
      var m = d.textsByPage[pid] || {};
      var map = { 0: 'title', 1: 'lead', 2: 'text' };
      Object.keys(map).forEach(function (idx) {
        var v = val(m[idx]);
        if (v === undefined || v === '') return;
      });
    });

    /* bandeau de chaque page */
    Object.keys(pages).forEach(function (pid) {
      var p = pages[pid] || {};
      if (p.banner) {
        img('ista-cms-' + pid + '-banner', p.banner);
        if (pid === 'accueil') img('ista-cms-accueil-banner', p.banner);
      }
    });

    /* une modification de texte notée « o:<origine> » concerne aussi la page :
       on la retrouve par son texte d'origine dans TOUTE la page visible */
    Object.keys(d.textsByPage || {}).forEach(function (pid) {
      var m = d.textsByPage[pid] || {};
      Object.keys(m).forEach(function (k) {
        if (k.indexOf('o:') !== 0) return;
        var origin = k.slice(2), nouveau = val(m[k]);
        if (!origin || !nouveau) return;
        var all = D.querySelectorAll('h1,h2,h3,h4,p,li,a,button,strong,small,span');
        for (var i = 0; i < all.length; i++) {
          if (all[i].children.length) continue;
          if (all[i].closest && all[i].closest('#ista-con')) continue;
          if ((all[i].textContent || '').trim() === origin) { all[i].textContent = nouveau; break; }
        }
      });
    });

    /* titre / chapeau / texte des pages */
    var pg = pages.accueil || {};
    txt('ista-cms-home-kicker', pg.kicker);
    txt('ista-cms-home-title', pg.title);
    txt('ista-cms-home-lead', pg.lead);
    txt('ista-cms-home-text', pg.text);
    /* les autres pages : titre principal + chapeau */
    Object.keys(pages).forEach(function (pid) {
      if (pid === 'accueil') return;
      var pp = pages[pid] || {};
      txt('ista-cms-' + pid + '-title', pp.title);
      txt('ista-cms-' + pid + '-kicker', pp.kicker);
      txt('ista-cms-' + pid + '-lead', pp.lead);
      txt('ista-cms-' + pid + '-text', pp.text);
    });

    /* Annonces — À la une (la liste publiée prime sur le fichier) */
    var a = (d.annonce && Object.keys(d.annonce).length) ? d.annonce : (pg.annonce || {});
    if (a.items && a.items.length) {
      var first = a.items[0];
      a = { badge: first.badge, title: first.title, text: first.text,
            deadline: first.deadline, points: first.points };
    }
    txt('ista-cms-annonce-badge', a.badge);
    txt('ista-cms-annonce-title', a.title);
    txt('ista-cms-annonce-text', a.text);
    txt('ista-cms-deadline', a.deadline);
    if (a.points && a.points.length) {
      var ul = D.getElementById('ista-cms-annonce-points');
      if (ul) {
        ul.innerHTML = a.points.map(function (p) {
          if (typeof p === 'string') return '<li>' + p + '</li>';
          return '<li>• <strong>' + (p.label || '') + '</strong> ' + (p.value || '') + '</li>';
        }).join('');
      }
    }

    /* pop-up d'information et encadrés */
    var pi = d.popinfo || {};
    txt('ista-cms-popinfo-label', pi.label);
    txt('ista-cms-popinfo-title', pi.title);
    txt('ista-cms-popinfo-text', pi.text);
    var rs = d.reserved || {};
    txt('ista-cms-reserved-title', rs.title);
    txt('ista-cms-reserved-text', rs.text);

    /* contact et pied de page */
    var c = d.contact || {};
    Object.keys(c).forEach(function (k) {
      txt('ista-cms-contact' + k.charAt(0).toUpperCase() + k.slice(1), c[k]);
    });
    var f = d.footer || {};
    Object.keys(f).forEach(function (k) {
      txt('ista-cms-footer' + k.charAt(0).toUpperCase() + k.slice(1), f[k]);
    });
  }

  /* listes : agenda, actualités, vidéos, galerie — rendues ici pour être
     indépendantes de tout module externe */
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderEvents(list) {
    var box = D.getElementById('ista-cms-events');
    if (!box || !list || !list.length) return;
    box.innerHTML = list.map(function (ev) {
      return '<div class="py-4 grid grid-cols-12 gap-3 items-start">' +
        '<span class="col-span-3 sm:col-span-2 text-[10px] font-bold uppercase tracking-wider ' +
        (ev.highlight ? 'text-[#da9d3c]' : 'text-[#0f2a44]') + '">' + esc(ev.date) + '</span>' +
        '<div class="col-span-9 sm:col-span-10">' +
        '<p class="font-bold text-[#222222]">' + esc(ev.title) + '</p>' +
        (ev.meta ? '<p class="text-[10px] text-[#da9d3c] font-semibold mt-0.5">' + esc(ev.meta) + '</p>' : '') +
        (ev.desc ? '<p class="text-[#444444] mt-1">' + esc(ev.desc) + '</p>' : '') +
        '</div></div>';
    }).join('');
  }

  function renderNews(list) {
    var box = D.getElementById('ista-cms-news');
    if (!box || !list || !list.length) return;
    box.innerHTML = list.map(function (n, i) {
      var idx = (typeof n.modal === 'number') ? n.modal : i;
      var pic = n.image
        ? '<img src="' + esc(n.image) + '" alt="' + esc(n.title) + '" loading="lazy" class="w-full h-full object-cover">'
        : '<svg viewBox="0 0 24 24" class="w-8 h-8 text-[#da9d3c]" fill="none" stroke="currentColor" stroke-width="1.6">' +
          '<path stroke-linecap="round" stroke-linejoin="round" d="M4 5h11a1 1 0 0 1 1 1v13H5a1 1 0 0 1-1-1z"/>' +
          '<path stroke-linecap="round" d="M16 9h3a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-3M7.5 9h5M7.5 12.5h5M7.5 16h3"/></svg>';
      return '<article onclick="openNewsModal(' + idx + ')" class="cursor-pointer group flex gap-4 bg-[#f1f1f1] hover:bg-white border border-gray-200 transition p-3">' +
        '<div class="w-24 h-24 shrink-0 overflow-hidden bg-[#0f2a44] flex items-center justify-center">' + pic + '</div>' +
        '<div><span class="text-[9px] uppercase tracking-widest text-[#da9d3c] font-bold">' + esc(n.badge || '') + '</span>' +
        '<p class="text-xs font-bold text-[#0f2a44] mt-1 leading-snug group-hover:text-[#da9d3c] transition">' + esc(n.title) + '</p></div></article>';
    }).join('');
  }

  /* cartes ajoutées depuis l'éditeur (services, actualités, photos) */
  /* crée l'emplacement d'affichage s'il n'existe pas encore dans la page */
  function ensureExtraHost(kind, label) {
    var accueil = D.getElementById('page-accueil');
    if (!accueil) return null;
    var box = D.createElement('div');
    box.id = 'ista-ve-extra-' + kind + '-accueil';
    box.className = 'ista-ve-extra';
    box.innerHTML = '<div class="max-w-[1180px] mx-auto px-4 sm:px-8 py-10">' +
      '<p class="text-xl sm:text-2xl font-medium text-[#da9d3c]">' + esc(label) + '</p>' +
      '<div class="ve-grid mt-5"></div></div>';
    /* juste après la section « Annonces — À la une » */
    var anchor = D.getElementById('home-annonces');
    if (anchor && anchor.parentNode === accueil && anchor.nextSibling) {
      accueil.insertBefore(box, anchor.nextSibling);
    } else {
      accueil.appendChild(box);
    }
    return box;
  }

  function renderExtras(coll) {
    if (!coll) return;
    [
      ['service', 'services', 'Nos services'],
      ['news', 'actus', 'Nouvelles'],
      ['photo', 'photos', 'Photos']
    ].forEach(function (t) {
      var kind = t[0], list = coll[t[1]] || [];
      var host = D.getElementById('ista-ve-extra-' + kind + '-accueil') ||
                 D.getElementById('ista-ve-extra-' + kind + '-site');
      if (!host) host = ensureExtraHost(kind, t[2]);
      if (!host || !list.length) return;
      host.style.display = '';
      var grid = host.querySelector('.ve-grid');
      if (!grid) { grid = D.createElement('div'); grid.className = 've-grid'; host.appendChild(grid); }
      host = grid;
      host.innerHTML = list.map(function (it) {
        return '<article class="ve-card bg-white border border-gray-200 shadow-sm overflow-hidden">' +
          (it.image ? '<div class="aspect-video bg-[#0f2a44] overflow-hidden"><img src="' + esc(it.image) +
            '" alt="' + esc(it.title) + '" loading="lazy" class="w-full h-full object-cover"></div>' : '') +
          '<div class="p-4"><p class="font-bold text-[#0f2a44] text-sm">' + esc(it.title) + '</p>' +
          (it.text ? '<p class="text-xs text-[#444444] mt-1 leading-relaxed">' + esc(it.text) + '</p>' : '') +
          (it.price ? '<p class="mt-2 text-[#da9d3c] font-bold text-xs">' + esc(it.price) + '</p>' : '') +
          '</div></article>';
      }).join('');
    });
  }

  function videoId(link) {
    var v = String(link || '').trim();
    if (!v) return '';
    if (/^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    var m = v.match(/(?:v=|youtu\.be\/|\/embed\/|\/shorts\/|\/v\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  }

  function renderVideos(list) {
    var box = D.getElementById('ista-cms-videos');
    if (!box || !list || !list.length) return;
    box.innerHTML = list.map(function (v) {
      var id = videoId(v.link || v.videoId);
      var thumb = id ? 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' : '';
      return '<div class="bg-white border border-gray-200 shadow-sm overflow-hidden group">' +
        '<div class="relative aspect-video bg-[#0f2a44] cursor-pointer" data-video="' + esc(id) + '" ' +
        'role="button" tabindex="0" aria-label="Lire la vidéo : ' + esc(v.title || '') + '">' +
        (thumb ? '<img src="' + thumb + '" alt="' + esc(v.title || '') + '" loading="lazy" ' +
          'class="absolute inset-0 w-full h-full object-cover opacity-90 group-hover:opacity-100 transition">' : '') +
        '<div class="absolute inset-0 flex items-center justify-center">' +
        '<span class="w-14 h-14 rounded-full bg-white/90 group-hover:bg-[#da9d3c] flex items-center justify-center shadow-lg transition">' +
        '<svg viewBox="0 0 24 24" fill="currentColor" class="w-6 h-6 text-[#0f2a44] translate-x-[1px]">' +
        '<path d="M8 5.5v13l11-6.5-11-6.5Z"/></svg></span></div>' +
        (v.badge ? '<span class="absolute top-3 left-3 text-[10px] uppercase tracking-widest bg-[#da9d3c] ' +
          'text-[#0f2a44] font-bold px-2 py-0.5 rounded">' + esc(v.badge) + '</span>' : '') +
        '</div>' +
        '<p class="p-3 text-xs font-bold text-[#0f2a44]">' + esc(v.title || '') + '</p></div>';
    }).join('');
    /* un clic ouvre le lecteur du site avec le bon identifiant */
    Array.prototype.forEach.call(box.querySelectorAll('[data-video]'), function (card) {
      var open = function () {
        var id = card.getAttribute('data-video');
        if (!id) return;
        /* on complète la bibliothèque du site pour que le lecteur affiche
           aussi les vidéos ajoutées depuis la console */
        try {
          if (W.VIDEO_LIBRARY && !W.VIDEO_LIBRARY[id]) {
            var t = card.getAttribute('aria-label') || '';
            W.VIDEO_LIBRARY[id] = { title: t.replace(/^Lire la vidéo\s*:\s*/, '') || 'TechnoLAB-ISTA TV' };
          }
        } catch (e) {}
        if (typeof W.openVideoModal === 'function') { W.openVideoModal(id); return; }
        W.open('https://www.youtube.com/watch?v=' + id, '_blank');
      };
      card.addEventListener('click', open);
      card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
  }

  /* rubriques créées depuis la console : blocs titre + texte + photo */
  var RUB_CSS = [
    /* rubriques créées depuis la console : surbrillance dorée de la charte */
    '#ista-rubriques .ista-rub{position:relative;background:#fffbf3;',
    '  border-top:3px solid #da9d3c;box-shadow:inset 0 0 0 1px rgba(218,157,60,.18);',
    '  transition:background .35s ease, box-shadow .35s ease, transform .35s ease;}',
    /* filet doré qui s’allume sur le côté gauche */
    '#ista-rubriques .ista-rub::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;',
    '  background:linear-gradient(180deg,#da9d3c,rgba(218,157,60,0));',
    '  opacity:.55;transition:opacity .35s ease,width .35s ease;}',
    '#ista-rubriques .ista-rub:hover,#ista-rubriques .ista-rub:focus-within{',
    '  background:#fff7e6;box-shadow:inset 0 0 0 1px rgba(218,157,60,.35),0 10px 28px rgba(218,157,60,.18);',
    '  transform:translateY(-2px);}',
    '#ista-rubriques .ista-rub:hover::before,#ista-rubriques .ista-rub:focus-within::before{opacity:1;width:6px;}',
    /* le titre prend la couleur or au survol */
    '#ista-rubriques .ista-rub h2{position:relative;display:inline-block;',
    '  transition:color .3s ease;padding-bottom:10px;}',
    '#ista-rubriques .ista-rub h2::after{content:"";position:absolute;left:0;bottom:0;height:5px;width:64px;',
    '  background:#da9d3c;transition:width .35s ease;}',
    '#ista-rubriques .ista-rub:hover h2{color:#0f2a44;}',
    '#ista-rubriques .ista-rub:hover h2::after{width:100%;}',
    /* le soulignement doré s’efface quand le mot lui-même est surligné */
    '#ista-rubriques .ista-rub h2:hover::after{opacity:0;}',
    '#ista-rubriques .ista-rub h2::after{transition:width .35s ease,opacity .2s ease;}',
    /* photo : cadre doré discret qui se renforce au survol */
    '#ista-rubriques .ista-rub img{transition:transform .45s ease,box-shadow .35s ease;',
    '  box-shadow:0 0 0 1px rgba(218,157,60,.25);}',
    '#ista-rubriques .ista-rub:hover img{transform:scale(1.015);',
    '  box-shadow:0 0 0 3px rgba(218,157,60,.55),0 12px 26px rgba(15,42,68,.18);}',
    /* LE TEXTE : au survol de l’écriture, son fond devient BLEU CLAIR.
       Titre : bleu clair franc (#cfe0f5) avec texte navy (contraste ~11:1).
       Paragraphes / sous-rubriques : bleu plus doux (#e6effc). */
    /* toutes les écritures des rubriques en gras (titres, sous-titres, textes) */
    '#ista-rubriques .ista-rub h2{font-weight:800;}',
    '#ista-rubriques .ista-rub h3{font-weight:800;}',
    '#ista-rubriques .ista-rub p,#ista-rubriques .ista-rub li{font-weight:800;}',
    '#ista-rubriques .ista-rub strong{font-weight:800;}',
    '#ista-rubriques .ista-rub h2,#ista-rubriques .ista-rub h3,',
    '#ista-rubriques .ista-rub p,#ista-rubriques .ista-rub li,',
    '#ista-rubriques .ista-rub strong,#ista-rubriques .ista-rub span{',
    '  transition:background-color .25s ease,color .25s ease,box-shadow .25s ease;',
    '  border-radius:6px;}',
    /* on surligne le texte, pas toute la ligne */
    '#ista-rubriques .ista-rub h2,#ista-rubriques .ista-rub h3{',
    '  display:inline-block;width:auto;padding:2px 8px;margin-left:-8px;}',
    '#ista-rubriques .ista-rub p,#ista-rubriques .ista-rub li{',
    '  display:inline-block;padding:2px 6px;margin-left:-6px;}',
    /* survol du titre : mot surligné en bleu clair, texte navy */
    '#ista-rubriques .ista-rub h2:hover,#ista-rubriques .ista-rub h3:hover{',
    '  background-color:#cfe0f5 !important;color:#0f2a44 !important;',
    '  box-shadow:0 4px 14px rgba(15,42,68,.18);}',
    /* survol des paragraphes et sous-rubriques : bleu clair plus doux */
    '#ista-rubriques .ista-rub p:hover,#ista-rubriques .ista-rub li:hover,',
    '#ista-rubriques .ista-rub strong:hover{',
    '  background-color:#e6effc !important;color:#0f2a44 !important;}',
    /* accessibilité : la zone survolée est aussi visible au clavier */
    '#ista-rubriques .ista-rub h2:focus-visible,',
    '#ista-rubriques .ista-rub p:focus-visible{',
    '  background-color:#cfe0f5 !important;color:#0f2a44 !important;outline:2px solid #0f2a44;}',
    '@media (prefers-reduced-motion: reduce){',
    '  #ista-rubriques .ista-rub,#ista-rubriques .ista-rub::before,#ista-rubriques .ista-rub h2::after,',
    '  #ista-rubriques .ista-rub img,#ista-rubriques .ista-rub h2,#ista-rubriques .ista-rub p{',
    '  transition:none !important;transform:none !important;}}'
  ].join('\n');

  function injectRubCss() {
    if (D.getElementById('ista-rub-css')) return;
    var st = D.createElement('style');
    st.id = 'ista-rub-css';
    st.textContent = RUB_CSS;
    (D.head || D.documentElement).appendChild(st);
  }

  /* même surbrillance que les rubriques de contenu, mais pour le menu du site
     (rubriques de la barre du haut et sous-rubriques des menus déroulants) */
  var MENU_CSS = [
    /* rubriques du menu : écriture plus grande et en gras, sans déborder de la barre */
    'nav .nav-link,nav .nav-dropdown>button,nav .nav-dropdown>a{',
    '  font-size:clamp(12px,0.92vw,13.5px) !important;font-weight:700 !important;',
    '  letter-spacing:0 !important;}',
    /* on resserre légèrement l’espacement pour que tout tienne sur une ligne */
    'nav[class*="gap-5"]{gap:12px !important;}',
    'nav .nav-dropdown>button{gap:4px !important;}',
    /* sous-rubriques des menus déroulants : plus grandes et en gras */
    '.nav-dropdown-menu button,.nav-dropdown-menu a{',
    '  font-size:14px !important;font-weight:600 !important;padding-top:11px !important;',
    '  padding-bottom:11px !important;}',
    '.nav-dropdown-menu button span,.nav-dropdown-menu a span{',
    '  font-size:14px !important;font-weight:600 !important;}',
    /* barre du bas « Vues : Accueil … » */
    '.page-pill{font-size:13px !important;font-weight:700 !important;}',
    /* rubriques de la barre du haut : le mot de la rubrique passe en navy sur fond bleu clair
       (l’en-tête fixe a ses propres couleurs, définies dans index.html) */
    'nav:not(.ih-nav) .nav-link:hover,nav:not(.ih-nav) .nav-dropdown>button:hover,nav:not(.ih-nav) .nav-dropdown>a:hover{',
    '  color:#0f2a44 !important;background-color:#cfe0f5 !important;box-shadow:0 0 0 6px #cfe0f5;',
    '  border-radius:6px;transition:background-color .2s ease,color .2s ease,box-shadow .2s ease;}',
    'nav:not(.ih-nav) .nav-link:hover svg,nav:not(.ih-nav) .nav-dropdown>button:hover svg{color:#0f2a44 !important;}',
    /* sous-rubriques des menus déroulants (fond navy : bleu clair pour rester lisible) */
    '.nav-dropdown-menu button:hover,.nav-dropdown-menu a:hover{',
    '  background-color:#cfe0f5 !important;color:#0f2a44 !important;}',
    '.nav-dropdown-menu button:hover svg,.nav-dropdown-menu a:hover svg{color:#0f2a44 !important;}',
    '.nav-dropdown-menu button:hover span,.nav-dropdown-menu a:hover span{color:#0f2a44 !important;}',
    /* barre du bas « Vues : Accueil … » */
    '.page-pill:hover{background-color:#cfe0f5 !important;color:#0f2a44 !important;}',
    '@media (prefers-reduced-motion: reduce){nav .nav-link{transition:none !important;}}'
  ].join('\n');

  function injectMenuCss() {
    if (D.getElementById('ista-menu-css')) return;
    var st = D.createElement('style');
    st.id = 'ista-menu-css';
    st.textContent = MENU_CSS;
    (D.head || D.documentElement).appendChild(st);
  }

  function renderRubriques(list) {
    var accueil = D.getElementById('page-accueil');
    var host = D.getElementById('ista-rubriques');
    if (!accueil) return;
    if (!list || !list.length) { if (host) host.remove(); return; }
    injectRubCss();
    if (!host) {
      host = D.createElement('div');
      host.id = 'ista-rubriques';
      var anchor = D.getElementById('home-annonces');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(host, anchor.nextSibling);
      else accueil.appendChild(host);
    }
    var page = (D.querySelector('.page-view:not(.hidden)') || {}).id || 'page-accueil';
    var pid = page.replace('page-', '');
    host.innerHTML = list.filter(function (r) {
      return !r.pages || !r.pages.length || r.pages.indexOf(pid) >= 0;
    }).map(function (r) {
      /* styles directs : le site n'embarque pas toutes les classes de grille,
         on garantit ainsi la même mise en page sur tous les navigateurs */
      var txt = 'flex:1 1 320px;min-width:0;';
      return '<section class="ista-rub" style="max-width:1320px;margin:0 auto;padding:70px 32px;' +
        'display:flex;flex-wrap:wrap;gap:48px;align-items:center">' +
        (r.image ? '<div style="flex:0 1 46%;min-width:280px">' +
          '<img src="' + esc(r.image) + '" alt="' + esc(r.title || '') + '" loading="lazy" ' +
          'style="width:100%;height:300px;object-fit:cover;display:block"></div>' : '') +
        '<div style="' + txt + '">' +
        '<h2 tabindex="0" style="font-size:clamp(2.7rem,5vw,4.4rem);line-height:1.08;font-weight:800;' +
        'color:#333333;margin:0">' + esc(r.title || '') + '</h2>' +
        (r.text ? '<div style="margin:18px 0 0;max-width:64ch">' +
          String(r.text).split(/\r?\n/).filter(function (l) { return l.trim(); }).map(function (l) {
            return '<p tabindex="0" style="font-size:1.5rem;font-weight:800;color:#2f3a45;' +
              'margin:0 0 14px;line-height:1.6">' + esc(l) + '</p>';
          }).join('') + '</div>' : '') +
        '</div></section>';
    }).join('');
  }

  function renderGallery(list) {
    var box = D.getElementById('ista-cms-gallery');
    if (!box || !list || !list.length) return;
    box.innerHTML = list.map(function (g) {
      var src = g.img || g.image || g.src || '';
      return '<figure class="overflow-hidden bg-white border border-gray-200 shadow-sm">' +
        (src ? '<img src="' + esc(src) + '" alt="' + esc(g.cap || g.title || '') + '" loading="lazy" ' +
          'class="w-full h-56 object-cover">' : '') +
        '<figcaption class="p-3 text-xs text-[#0f2a44] font-semibold">' + esc(g.cap || g.title || '') +
        (g.cat ? ' <span class="text-[#da9d3c] font-normal">· ' + esc(g.cat) + '</span>' : '') +
        '</figcaption></figure>';
    }).join('');
  }

  function applyDynamic() {
    var payload = W.ISTA_PUBLISHED;
    if (!payload || !payload.data) return;
    var d = payload.data;
    var coll = d.collections || {};
    renderEvents(d.events || coll.events);
    renderNews(d.news || coll.news);
    renderGallery(d.gallery || coll.photos);
    renderVideos(d.videos || coll.videos);
    renderRubriques(d.rubriques || coll.rubriques);
    renderExtras(coll);
  }

  /* point d'entrée utilisé par sync.js à chaque nouveau contenu publié */
  var applyGen = 0;
  W.istaApplyPublished = function (payload) {
    try { if (!payload) payload = W.ISTA_PUBLISHED;
      W.ISTA_PUBLISHED = payload;
      var d = payload.data || {};
      applyStatic(d);
      applyDynamic();
      forceReveal(D);
      /* le site finit son propre rendu après nous : on réapplique, sans effet
         si rien n'a changé (écriture conditionnelle, donc jamais de boucle) */
      var gen = ++applyGen;
      [300, 900, 1800, 3200, 5000].forEach(function (ms) {
        setTimeout(function () {
          if (gen !== applyGen) return;
          try { applyStatic(d); } catch (e) {}
        }, ms);
      });
      /* les modules historiques (pop-up, compteurs) sont prévenus s'ils existent */
      if (false && typeof W.IstaAdmin_render === 'function' && W.IstaAdmin) {
        try {
          W.IstaAdmin.state = W.IstaAdmin.mergeDeep(W.IstaAdmin.state || W.IstaAdmin.seed(), d);
          W.IstaAdmin_render();
        } catch (e) {}
      }
    } catch (e) {}
  };

  /* ------------------------------------------------------------------ départ */
  function start() {
    installVisibility();
    watchNewContent();
    setTimeout(applyDynamic, 300);
    setTimeout(applyDynamic, 1500);
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start);
  else start();

  W.IstaVisible = { forceReveal: forceReveal, apply: function () { applyStatic(W.ISTA_PUBLISHED && W.ISTA_PUBLISHED.data); applyDynamic(); } };
})(window, document);

/* ============================================================================
   EN-TÊTE : le site pose un padding sur le <body> par script au chargement ;
   on réapplique donc la hauteur de l'en-tête après coup, sur plusieurs rythmes,
   pour que le contenu ne passe jamais sous le bandeau.
   ========================================================================== */
(function (W, D) {
  function headerHeight() {
    var h = D.getElementById('ista-header');
    return h ? Math.round(h.getBoundingClientRect().height) : 0;
  }
  function reserveSpace() {
    var h = headerHeight();
    if (D.body) D.body.style.setProperty('padding-top', h + 'px', 'important');
    if (h) D.documentElement.style.setProperty('--ih-h', h + 'px');
  }
  function boot() {
    reserveSpace();
    [80, 300, 900, 2000, 3500].forEach(function (ms) { setTimeout(reserveSpace, ms); });
    W.addEventListener('resize', function () { setTimeout(reserveSpace, 120); });
    W.addEventListener('load', reserveSpace);
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window, document);
