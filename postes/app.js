// Postes no Mapa — PS Consultoria e Assessoria Elétrica
// Tela, mapa, GPS, fotos e armazenamento no aparelho. Cálculos em geo.js.
(function () {
  "use strict";
  var VERSAO = "1.7 (20/12/2026)";
  var G = window.GEO;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var uid = function () { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var toastT;
  function toast(msg, ms) { var t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("on"); }, ms || 2600); }
  function metros(v) { if (v == null || !isFinite(v)) return "—"; return v >= 10000 ? (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " km" : Math.round(v).toLocaleString("pt-BR") + " m"; }
  function nomeArq(s) { return String(s || "obra").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").slice(0, 60); }
  function hoje() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

  // ---------------- Armazenamento (IndexedDB) ----------------
  var DB = (function () {
    var dbp;
    function open() {
      if (!dbp) dbp = new Promise(function (res, rej) {
        var r = indexedDB.open("postes-no-mapa", 1);
        r.onupgradeneeded = function () {
          var d = r.result;
          d.createObjectStore("obras", { keyPath: "id" });
          d.createObjectStore("fotos", { keyPath: "id" }).createIndex("obra", "obra");
          d.createObjectStore("tiles", { keyPath: "k" }).createIndex("t", "t");
        };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error); };
      });
      return dbp;
    }
    function run(store, mode, fn) {
      return open().then(function (db) {
        return new Promise(function (res, rej) {
          var tx = db.transaction(store, mode), out, rq = fn(tx.objectStore(store));
          if (rq) rq.onsuccess = function () { out = rq.result; };
          tx.oncomplete = function () { res(out); };
          tx.onerror = tx.onabort = function () { rej(tx.error); };
        });
      });
    }
    return {
      get: function (s, k) { return run(s, "readonly", function (st) { return st.get(k); }); },
      put: function (s, v) { return run(s, "readwrite", function (st) { return st.put(v); }); },
      del: function (s, k) { return run(s, "readwrite", function (st) { return st.delete(k); }); },
      all: function (s) { return run(s, "readonly", function (st) { return st.getAll(); }); },
      count: function (s) { return run(s, "readonly", function (st) { return st.count(); }); },
      clear: function (s) { return run(s, "readwrite", function (st) { return st.clear(); }); },
      porObra: function (obraId) { return run("fotos", "readonly", function (st) { return st.index("obra").getAll(obraId); }); },
      apagaPrefixo: function (pre) {
        return open().then(function (db) {
          return new Promise(function (res, rej) {
            var tx = db.transaction("tiles", "readwrite"), c = 0;
            tx.objectStore("tiles").openCursor(IDBKeyRange.bound(pre, pre + "\uffff")).onsuccess = function (e) { var cur = e.target.result; if (cur) { cur.delete(); c++; cur.continue(); } };
            tx.oncomplete = function () { res(c); }; tx.onerror = function () { rej(tx.error); };
          });
        });
      },
      apagaVelhos: function (n) {
        return open().then(function (db) {
          return new Promise(function (res, rej) {
            var tx = db.transaction("tiles", "readwrite"), c = 0;
            tx.objectStore("tiles").index("t").openCursor().onsuccess = function (e) { var cur = e.target.result; if (cur && c < n) { cur.delete(); c++; cur.continue(); } };
            tx.oncomplete = function () { res(c); }; tx.onerror = function () { rej(tx.error); };
          });
        });
      }
    };
  })();

  // ---------------- Configurações ----------------
  var CFG0 = { media: 30, prec: 3, exigir: true, fmt: "dec", tela: true, camada: "sat", url: "", limite: 5000, fotosBackup: true, v: 2 };
  var cfg = Object.assign({}, CFG0);
  try { Object.assign(cfg, JSON.parse(localStorage.getItem("postes-cfg") || "{}")); } catch (e) { /* configuração padrão */ }
  if (!(cfg.v >= 2)) { cfg.media = Math.max(cfg.media || 0, 30); cfg.prec = Math.min(cfg.prec || 3, 3); cfg.exigir = true; cfg.v = 2; }
  function salvaCfg() { try { localStorage.setItem("postes-cfg", JSON.stringify(cfg)); } catch (e) { /* sem espaço */ } }
  function prec(v) { return v == null ? "?" : v < 10 ? v.toFixed(1).replace(".", ",") : String(Math.round(v)); }
  function fmtCoord(p) { return cfg.fmt === "utm" ? "UTM " + G.fmtUTM(p) : cfg.fmt === "dms" ? G.fmtDMS(p) : G.fmtDec(p); }

  // ---------------- Estado ----------------
  var obra = null, ativoId = null, alvoId = null, moverId = null, modoMira = false;
  var gps = { pos: null, watch: null, subs: [], erro: null };
  var heading = null, headingT = 0, wakeLock = null;
  var viewAtual = "vObras", viewAntesConfig = "vObras";
  var fotosCache = {}; // pontoId -> [registro de foto] da obra aberta

  function ponto(id) { return obra && obra.pontos.find(function (p) { return p.id === id; }); }
  function proxN() { return obra.pontos.reduce(function (m, p) { return Math.max(m, p.n || 0); }, 0) + 1; }
  function salvaObra() {
    obra.alterado = Date.now();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    return DB.put("obras", obra).catch(function (e) { alert("Não consegui salvar no celular: " + (e && e.message || e) + ". Faça um backup e libere espaço."); });
  }
  async function carregaFotos() {
    fotosCache = {};
    if (!obra) return;
    var l = await DB.porObra(obra.id);
    l.sort(function (a, b) { return a.t - b.t; });
    l.forEach(function (f) { (fotosCache[f.ponto] = fotosCache[f.ponto] || []).push(f); });
  }
  function totalFotos() { var n = 0; Object.keys(fotosCache).forEach(function (k) { if (ponto(k)) n += fotosCache[k].length; }); return n; }

  // ---------------- Telas ----------------
  var VIEWS = ["vObras", "vMapa", "vPontos", "vSeguir", "vEnviar", "vConfig"];
  function titulo(a, b) { $("#titulo").textContent = a; $("#subtitulo").textContent = b || ""; }
  function subObra() { return [obra.local, obra.servico ? obra.servico + (obra.kva ? " " + obra.kva + " kVA" : "") : ""].filter(Boolean).join(" · "); }
  function pushNav() { if (!history.state || !history.state.app) history.pushState({ app: 1 }, ""); }
  function mostra(v) {
    VIEWS.forEach(function (id) { $("#" + id).hidden = id !== v; });
    var naObra = ["vMapa", "vPontos", "vSeguir", "vEnviar"].indexOf(v) >= 0;
    $("#nav").hidden = !naObra;
    $$("#nav button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === v); });
    $("#bVoltar").hidden = v === "vObras";
    $("#bConfig").hidden = v === "vConfig";
    if (v === "vConfig" && viewAtual !== "vConfig") viewAntesConfig = viewAtual;
    viewAtual = v;
    if (v !== "vObras") pushNav();
    if (v === "vObras") { obra = null; titulo("Postes no Mapa", "Levantamento de rede em campo"); pararGPS(); soltarTela(); renderObras(); }
    else if (v === "vConfig") { titulo("Configurações", ""); renderConfig(); }
    else { titulo(obra.cliente || "Obra", subObra()); iniciarGPS(); prenderTela(); }
    if (v === "vMapa") { initMapa(); setTimeout(function () { mapa.invalidateSize(); }, 60); desenhar(); atualizaPainel(); }
    if (v === "vPontos") renderPontos();
    if (v === "vSeguir") renderSeguir();
    if (v === "vEnviar") renderEnviar();
    window.scrollTo(0, 0);
  }
  function voltar() {
    var d = document.querySelector("dialog[open]");
    if (d) { d.close(); return true; }
    if (moverId) { moverId = null; desenhar(); return true; }
    if (modoMira) { setMira(false); return true; }
    if (viewAtual === "vConfig") { if (viewAntesConfig !== "vConfig" && (obra || viewAntesConfig === "vObras")) mostra(obra ? viewAntesConfig : "vObras"); else mostra("vObras"); return viewAtual !== "vObras"; }
    if (viewAtual !== "vObras") { mostra("vObras"); return false; }
    return false;
  }
  window.addEventListener("popstate", function () { if (voltar()) pushNav(); });
  $("#bVoltar").onclick = function () { if (history.state && history.state.app) history.back(); else voltar(); };
  $("#bConfig").onclick = function () { mostra("vConfig"); };
  $$("#nav button").forEach(function (b) { b.onclick = function () { mostra(b.dataset.v); }; });
  $$("dialog [data-close]").forEach(function (b) { b.addEventListener("click", function () { b.closest("dialog").close(); }); });

  // ---------------- Lista de obras ----------------
  async function renderObras() {
    var box = $("#listaObras"), l = await DB.all("obras");
    l.sort(function (a, b) { return (b.alterado || 0) - (a.alterado || 0); });
    box.innerHTML = "";
    if (!l.length) { box.innerHTML = '<p class="hint">Nenhuma obra ainda. Toque em Nova obra para começar.</p>'; return; }
    l.forEach(function (o) {
      var r = G.rede(o), b = document.createElement("button");
      b.className = "obra";
      b.innerHTML = "<b>" + esc(o.cliente || "Obra sem nome") + (o.recebida ? " · recebida" : "") + "</b><span>" + esc([o.local, o.municipio].filter(Boolean).join(" · ")) +
        "</span><span>" + esc([o.servico, o.kva ? o.kva + " kVA" : ""].filter(Boolean).join(" ")) + "</span><span>" + r.n + " pontos · " + metros(r.total) +
        " · " + new Date(o.alterado || o.criado).toLocaleDateString("pt-BR") + "</span>";
      b.onclick = function () { abrirObra(o); };
      box.appendChild(b);
    });
  }
  async function abrirObra(o, tela) {
    obra = o; obra.pontos = obra.pontos || [];
    ativoId = obra.pontos.length ? obra.pontos[obra.pontos.length - 1].id : null;
    alvoId = null; moverId = null; semAutoCentro = false; setMira(false, true);
    await carregaFotos();
    mostra(tela || "vMapa");
    if (mapa) enquadrar(true);
  }
  $("#bNova").onclick = function () { formObra(null); };

  // ---------------- Dados da obra ----------------
  var CAMPOS = [["oCliente", "cliente"], ["oLocal", "local"], ["oMun", "municipio"], ["oServ", "servico"], ["oKva", "kva"], ["oRede", "rede"], ["oTensao", "tensao"], ["oCabo", "cabo"], ["oObs", "obs"]];
  var obraEdit = null;
  function formObra(o) {
    obraEdit = o;
    $("#dObraTit").textContent = o ? "Dados da obra" : "Nova obra";
    CAMPOS.forEach(function (c) { $("#" + c[0]).value = o ? (o[c[1]] || "") : ""; });
    if (!o) $("#oMun").value = "Nova Brasilândia D'Oeste";
    $("#oExtra").hidden = !o;
    $("#dObra").showModal();
  }
  $("#fObra").addEventListener("submit", async function (e) {
    if (e.submitter && e.submitter.value !== "ok") return;
    var o = obraEdit || { id: uid(), criado: Date.now(), pontos: [] };
    CAMPOS.forEach(function (c) { o[c[1]] = $("#" + c[0]).value.trim(); });
    if (!o.cliente) o.cliente = "Obra " + new Date().toLocaleDateString("pt-BR");
    var nova = !obraEdit;
    obra = o; await salvaObra();
    if (nova) { toast("Obra criada. Vá ao primeiro ponto e toque em Marcar aqui."); abrirObra(o, "vMapa"); }
    else { titulo(obra.cliente, subObra()); if (viewAtual === "vPontos") renderPontos(); }
  });
  $("#bDuplicar").onclick = async function () {
    var o = JSON.parse(JSON.stringify(obraEdit)), map = {};
    o.id = uid(); o.criado = o.alterado = Date.now(); o.cliente += " (cópia)"; delete o.recebida; delete o.origem;
    o.pontos.forEach(function (p) { var n = uid(); map[p.id] = n; p.id = n; });
    o.pontos.forEach(function (p) { p.pai = p.pai ? map[p.pai] || null : null; });
    await DB.put("obras", o);
    $("#dObra").close(); toast("Cópia criada, sem as fotos."); abrirObra(o, "vPontos");
  };
  $("#bExcluirObra").onclick = async function () {
    var o = obraEdit;
    if (!confirm("Excluir a obra " + (o.cliente || "") + " com " + o.pontos.length + " pontos e as fotos? Isso não tem volta. Se quiser guardar, faça o backup antes.")) return;
    var fotos = await DB.porObra(o.id);
    for (var i = 0; i < fotos.length; i++) await DB.del("fotos", fotos[i].id);
    await DB.del("obras", o.id);
    $("#dObra").close(); toast("Obra excluída."); mostra("vObras");
  };

  // ---------------- GPS ----------------
  function iniciarGPS() {
    if (gps.watch != null) return;
    if (!("geolocation" in navigator)) { gps.erro = { code: 0, message: "Este navegador não tem GPS." }; atualizaGPS(); return; }
    gps.watch = navigator.geolocation.watchPosition(function (p) {
      var c = p.coords;
      gps.pos = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude, head: c.heading, vel: c.speed, t: Date.now() };
      gps.erro = null;
      gps.subs.slice().forEach(function (f) { f(gps.pos); });
      atualizaGPS();
    }, function (e) { gps.erro = e; atualizaGPS(); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }
  function pararGPS() { if (gps.watch != null) { navigator.geolocation.clearWatch(gps.watch); gps.watch = null; } }
  function msgErroGPS(e) {
    if (!e) return "";
    if (e.code === 1) return "GPS bloqueado. Permita a localização para este app (cadeado ao lado do endereço > Permissões > Local).";
    if (e.code === 2) return "Sem posição. Ligue a Localização do Android e vá para céu aberto.";
    if (e.code === 3) return "O GPS está demorando. Fique em céu aberto.";
    return e.message || "Erro no GPS";
  }
  function classePrec(acc) { return acc <= cfg.prec ? "bom" : acc <= cfg.prec * 2 ? "medio" : "ruim"; }
  var ultimoDesenhoEu = 0;
  function atualizaGPS() {
    atualizaPainel();
    if (viewAtual === "vSeguir") atualizaSeguir();
    if (mapa && gps.pos && Date.now() - ultimoDesenhoEu > 400) { ultimoDesenhoEu = Date.now(); desenhaEu(); }
  }
  setInterval(function () { if (obra && viewAtual === "vMapa") atualizaPainel(); }, 2000);

  // Bússola
  function onOri(e) {
    var h = null;
    if (e.webkitCompassHeading != null) h = e.webkitCompassHeading;
    else if (e.absolute && e.alpha != null) h = 360 - e.alpha;
    if (h == null) return;
    var ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    heading = (h + ang + 360) % 360; headingT = Date.now();
    if (viewAtual === "vSeguir") atualizaSeta();
  }
  if ("ondeviceorientationabsolute" in window) window.addEventListener("deviceorientationabsolute", onOri);
  else window.addEventListener("deviceorientation", onOri);

  // Tela acesa
  async function prenderTela() {
    if (!cfg.tela || wakeLock || !("wakeLock" in navigator) || document.visibilityState !== "visible") return;
    try { wakeLock = await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release", function () { wakeLock = null; }); } catch (e) { wakeLock = null; }
  }
  function soltarTela() { if (wakeLock) { wakeLock.release().catch(function () {}); wakeLock = null; } }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && obra) prenderTela(); });

  // ---------------- Mapa ----------------
  var mapa = null, camadas = {}, camadaAtual = null, grupoVaos, grupoRede, eu = null, euCirc = null, linhaAlvo = null;
  var tilesNovos = 0;
  // Busca um quadro do mapa: primeiro o guardado no celular, depois a internet (guarda o que vier).
  // Devolve { blob, nd } onde nd = imagem "Map data not yet available" (o satélite não tem esse zoom ali).
  function obterQuadro(layer, z, x, y) {
    var url = urlQuadro(layer, z, x, y), k = layer.options.id + "/" + z + "/" + x + "/" + y;
    return DB.get("tiles", k).catch(function () { return null; }).then(function (rec) {
      var velho = rec && Date.now() - rec.t > 45 * 864e5;
      if (rec && (!velho || !navigator.onLine)) {
        // quadros guardados antes desta versão não têm a marca de "sem dados": confere uma vez
        if (layer.options.verificaVazio && rec.nd === undefined) return semDados(rec.blob).then(function (nd) { guardaTile(k, rec.blob, nd); return { blob: rec.blob, nd: nd }; });
        return { blob: rec.blob, nd: !!rec.nd };
      }
      if (!navigator.onLine) return null;
      // sinal fraco: desiste em 7 s e usa o guardado
      var ctl = window.AbortController ? new AbortController() : null, to = setTimeout(function () { if (ctl) ctl.abort(); }, 7000);
      return fetch(url, { mode: "cors", credentials: "omit", signal: ctl ? ctl.signal : undefined })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); })
        .then(function (b) {
          clearTimeout(to);
          return (layer.options.verificaVazio ? semDados(b) : Promise.resolve(false)).then(function (nd) {
            guardaTile(k, b, nd); return { blob: b, nd: nd };
          });
        })
        .catch(function () { clearTimeout(to); return rec ? { blob: rec.blob, nd: !!rec.nd } : null; });
    });
  }
  function urlQuadro(layer, z, x, y) {
    var o = layer.options, sub = o.subdomains || "abc";
    return L.Util.template(layer._url, L.extend({ z: z, x: x, y: y, r: "", s: sub[Math.abs(x + y) % sub.length] }, o));
  }
  // O satélite manda uma imagem cinza clara escrita "Map data not yet available" onde não tem foto naquele zoom.
  function semDados(blob) {
    return createImageBitmap(blob).then(function (b) {
      var c = document.createElement("canvas"); c.width = c.height = 16;
      var g = c.getContext("2d"); g.drawImage(b, 0, 0, 16, 16);
      var d = g.getImageData(0, 0, 16, 16).data, s = 0, s2 = 0, sat = 0, n = 256;
      for (var i = 0; i < d.length; i += 4) { var l = (d[i] + d[i + 1] + d[i + 2]) / 3; s += l; s2 += l * l; sat += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); }
      var m = s / n, sd = Math.sqrt(Math.max(0, s2 / n - m * m));
      return m > 180 && sd < 30 && sat / n < 12;
    }).catch(function () { return false; });
  }
  // Recorta um quarto do quadro de zoom menor e amplia, quando o zoom pedido não tem foto
  function quadroOuPai(layer, z, x, y, nivel) {
    return obterQuadro(layer, z, x, y).then(function (r) {
      if (r && !r.nd) return { blob: r.blob, nivel: nivel };
      if (!layer.options.verificaVazio || nivel >= 5 || z <= 1) return r ? { blob: r.blob, nivel: nivel } : null;
      return quadroOuPai(layer, z - 1, x >> 1, y >> 1, nivel + 1);
    });
  }
  var TileCache = L.TileLayer.extend({
    createTile: function (coords, done) {
      var img = document.createElement("img"), layer = this, fim = false, url = urlQuadro(this, coords.z, coords.x, coords.y);
      img.alt = ""; img.setAttribute("role", "presentation");
      img.onload = function () { if (img._obj) URL.revokeObjectURL(img._obj); if (!fim) { fim = true; done(null, img); } };
      img.onerror = function () { if (!fim) { fim = true; done(new Error("quadro"), img); } };
      function usar(b) { img._obj = URL.createObjectURL(b); img.src = img._obj; }
      quadroOuPai(layer, coords.z, coords.x, coords.y, 0).then(function (r) {
        if (!r) { if (navigator.onLine) img.src = url; else img.onerror(); return; }
        if (!r.nivel) return usar(r.blob);
        // recorte do quadro maior
        return createImageBitmap(r.blob).then(function (bmp) {
          var f = 1 << r.nivel, tam = bmp.width / f, sx = (coords.x % f) * tam, sy = (coords.y % f) * tam;
          var c = document.createElement("canvas"); c.width = c.height = 256;
          var g = c.getContext("2d"); g.imageSmoothingQuality = "high";
          g.drawImage(bmp, sx, sy, tam, tam, 0, 0, 256, 256);
          c.toBlob(function (b) { if (b) usar(b); else img.onerror(); }, "image/jpeg", 0.9);
        });
      }).catch(function () { img.onerror(); });
      return img;
    }
  });
  function guardaTile(k, b, nd) {
    if (!b || b.size < 100) return;
    DB.put("tiles", { k: k, blob: b, t: Date.now(), nd: !!nd }).then(function () {
      if (++tilesNovos >= 150) { tilesNovos = 0; DB.count("tiles").then(function (n) { if (n > cfg.limite) DB.apagaVelhos(n - cfg.limite + Math.round(cfg.limite * 0.05)); }); }
    }).catch(function () {});
  }
  function criaCamadas() {
    try { if (!localStorage.getItem("postes-tiles17")) DB.apagaPrefixo("esri/").then(function () { localStorage.setItem("postes-tiles17", "1"); }).catch(function () {}); } catch (e) {}
    camadas.sat = new TileCache("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { id: "esri2", maxNativeZoom: 19, maxZoom: 21, verificaVazio: true, attribution: "Satélite: Esri, Maxar, Earthstar Geographics" });
    camadas.ruas = new TileCache("https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      { id: "osm", maxNativeZoom: 19, maxZoom: 21, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
    camadas.nada = L.layerGroup();
    camadas.pers = cfg.url && /^https:\/\/.+\{z\}.+\{x\}.+\{y\}/.test(cfg.url) ? new TileCache(cfg.url, { id: "pers", maxNativeZoom: 19, maxZoom: 21, attribution: "Mapa personalizado" }) : null;
    [camadas.sat, camadas.ruas, camadas.pers].forEach(function (l) { if (l) ligaAvisoTiles(l); });
  }
  function usaCamada(nome) {
    if (!camadas[nome]) nome = "sat";
    if (camadaAtual && camadas[camadaAtual]) mapa.removeLayer(camadas[camadaAtual]);
    camadas[nome].addTo(mapa); camadaAtual = nome;
    $("#semMapaAviso").hidden = nome !== "nada";
    $("#tileAviso").hidden = true; falhasTile = 0; okTile = 0;
    $$("#camadaMenu [data-camada]").forEach(function (b) { b.classList.toggle("on", b.dataset.camada === nome); b.hidden = b.dataset.camada === "pers" && !camadas.pers; });
    var g = $("#map"); g.style.background = nome === "nada" ? "repeating-linear-gradient(0deg,#e8ece9 0 39px,#cfd8d3 39px 40px),repeating-linear-gradient(90deg,#e8ece9 0 39px,#cfd8d3 39px 40px)" : "#d9dfdc";
    if (nome === "nada") g.style.backgroundBlendMode = "multiply";
  }
  function initMapa() {
    if (mapa) return;
    mapa = L.map("map", { zoomControl: false, attributionControl: false, maxZoom: 21, minZoom: 3, worldCopyJump: true }).setView([-11.72, -62.31], 13);
    L.control.attribution({ position: "topleft", prefix: '<a href="https://leafletjs.com">Leaflet</a>' }).addTo(mapa);
    L.control.scale({ imperial: false, position: "topleft", maxWidth: 140 }).addTo(mapa);
    criaCamadas();
    usaCamada(cfg.camada);
    grupoVaos = L.layerGroup().addTo(mapa);
    grupoRede = L.layerGroup().addTo(mapa);
    mapa.on("zoomend", function () { desenhar(); });
    mapa.on("click movestart", function () { $("#camadaMenu").hidden = true; });
    mapa.on("move", function () { if (modoMira) atualizaPainel(); });
    enquadrar(true);
  }
  function enquadrar(semAnim) {
    if (!mapa || !obra) return;
    if (obra.pontos.length > 1) mapa.fitBounds(L.latLngBounds(obra.pontos.map(function (p) { return [p.lat, p.lon]; })).pad(0.15), { animate: !semAnim, maxZoom: 18 });
    else if (obra.pontos.length === 1) mapa.setView([obra.pontos[0].lat, obra.pontos[0].lon], 17, { animate: !semAnim });
    else if (gps.pos) mapa.setView([gps.pos.lat, gps.pos.lon], 17, { animate: !semAnim });
  }
  $("#bEnquadrar").onclick = function () { if (obra.pontos.length) enquadrar(); else toast("A obra ainda não tem pontos."); };
  $("#bCentro").onclick = function () { if (gps.pos) mapa.setView([gps.pos.lat, gps.pos.lon], Math.max(mapa.getZoom(), 17)); else toast(msgErroGPS(gps.erro) || "Esperando o GPS…"); };
  // Escolha do mapa de fundo: menu com as opções, e a escolha fica guardada
  $("#bCamada").onclick = function () { var m = $("#camadaMenu"); m.hidden = !m.hidden; };
  $$("#camadaMenu [data-camada]").forEach(function (b) {
    b.onclick = function () { cfg.camada = b.dataset.camada; salvaCfg(); usaCamada(cfg.camada); $("#camadaMenu").hidden = true; };
  });
  $("#bVoltaSat").onclick = function () { cfg.camada = "sat"; salvaCfg(); usaCamada("sat"); };
  // Aviso quando o mapa não chega (sem internet ou servidor fora)
  var falhasTile = 0, okTile = 0;
  function ligaAvisoTiles(layer) {
    layer.on("tileload", function () { okTile++; $("#tileAviso").hidden = true; });
    layer.on("tileerror", function () {
      falhasTile++;
      if (falhasTile >= 6 && okTile === 0) {
        var a = $("#tileAviso"); a.hidden = false;
        a.textContent = navigator.onLine ? "O mapa não carregou. Confira a internet e escolha Satélite de novo no botão do mapa." : "Sem internet: só aparece o mapa que já foi aberto antes. Os pontos e o GPS funcionam.";
      }
    });
  }
  var semAutoCentro = false;
  function desenhaEu() {
    var p = gps.pos; if (!p) return;
    var ll = [p.lat, p.lon];
    if (!eu) {
      euCirc = L.circle(ll, { radius: p.acc, color: "#2979ff", weight: 1, fillOpacity: 0.12, interactive: false }).addTo(mapa);
      eu = L.marker(ll, { icon: L.divIcon({ className: "", html: '<div class="eu"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(mapa);
      if (obra && !obra.pontos.length && !semAutoCentro) { semAutoCentro = true; mapa.setView(ll, 17); }
    } else { eu.setLatLng(ll); euCirc.setLatLng(ll); euCirc.setRadius(p.acc); }
    var alvo = alvoId && ponto(alvoId);
    if (alvo && viewAtual !== "vObras") {
      if (!linhaAlvo) linhaAlvo = L.polyline([ll, [alvo.lat, alvo.lon]], { color: "#ffeb3b", weight: 3, dashArray: "8 8", interactive: false }).addTo(mapa);
      else linhaAlvo.setLatLngs([ll, [alvo.lat, alvo.lon]]);
    } else if (linhaAlvo) { mapa.removeLayer(linhaAlvo); linhaAlvo = null; }
  }
  function classe(p) {
    var e = p.equip || {};
    if (e.trafo) return "trafo";
    if (e.medicao || p.tipo === "Padrão de medição") return "med";
    if (p.tipo === "Poste existente" || p.tipo === "Derivação na rede existente") return "exist";
    if (p.tipo === "Referência" || /^Travessia/.test(p.tipo || "")) return "ref";
    return "";
  }
  function desenhar() {
    if (!mapa || !obra) return;
    grupoRede.clearLayers(); grupoVaos.clearLayers();
    var r = G.rede(obra), z = mapa.getZoom();
    obra.pontos.forEach(function (p) {
      var i = r.info[p.id]; if (!i.pai) return;
      L.polyline([[i.pai.lat, i.pai.lon], [p.lat, p.lon]], { color: "#ff1744", weight: 4, opacity: 0.95, interactive: false }).addTo(grupoVaos);
      if (z >= 15) L.marker([(i.pai.lat + p.lat) / 2, (i.pai.lon + p.lon) / 2], { icon: L.divIcon({ className: "", html: '<span class="vl">' + Math.round(i.vao) + " m</span>", iconSize: [0, 0] }), interactive: false, keyboard: false }).addTo(grupoVaos);
    });
    obra.pontos.forEach(function (p) {
      var cls = "pm " + classe(p) + (p.id === ativoId ? " ativo" : "") + (p.id === alvoId ? " alvo" : "") + (p.feito ? " feito" : "");
      var nf = (fotosCache[p.id] || []).length;
      var mk = L.marker([p.lat, p.lon], {
        icon: L.divIcon({ className: "", html: '<div class="' + cls + '">' + p.n + (nf ? '<span class="cam">📷</span>' : "") + (p.feito ? '<span class="ok">✓</span>' : "") + "</div>", iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14] }),
        keyboard: false, draggable: p.id === moverId, zIndexOffset: p.id === moverId ? 2000 : 0
      });
      if (p.id === moverId) mk.on("dragend", function () { var ll = mk.getLatLng(); var d = G.dist(p, { lat: ll.lat, lon: ll.lng }); p.lat = ll.lat; p.lon = ll.lng; p.origem = "mapa"; p.acc = null; moverId = null; salvaObra(); desenhar(); atualizaPainel(); toast(G.rotulo(p) + " movido " + metros(d) + "."); });
      else mk.on("click", function () { popupPonto(p, mk); });
      mk.addTo(grupoRede);
    });
    if (linhaAlvo && !alvoId) { mapa.removeLayer(linhaAlvo); linhaAlvo = null; }
  }
  function popupPonto(p, mk) {
    var r = G.rede(obra), i = r.info[p.id], div = document.createElement("div"), urls = [];
    div.innerHTML = "<b>" + G.rotulo(p) + "</b> " + esc(G.descr(p)) + "<br>" + (i.pai ? "Vão " + metros(i.vao) + " desde " + G.rotulo(i.pai) + " · acumulado " + metros(i.acum) : "Início") +
      (p.obs ? "<br>" + esc(p.obs) : "");
    (fotosCache[p.id] || []).slice(0, 2).forEach(function (f) { var u = URL.createObjectURL(f.blob); urls.push(u); var im = document.createElement("img"); im.src = u; im.alt = "Foto de " + G.rotulo(p); im.onclick = function () { verFoto(f); }; div.appendChild(im); });
    var b1 = document.createElement("button"); b1.textContent = "Detalhes"; b1.onclick = function () { mapa.closePopup(); detalhe(p); }; div.appendChild(b1);
    if (p.id !== ativoId) { var b2 = document.createElement("button"); b2.textContent = "Ligar o próximo a este"; b2.onclick = function () { ativoId = p.id; mapa.closePopup(); desenhar(); atualizaPainel(); }; div.appendChild(b2); }
    mk.bindPopup(div, { maxWidth: 240 }).openPopup();
    mk.once("popupclose", function () { urls.forEach(URL.revokeObjectURL); mk.unbindPopup(); });
  }

  // Painel do mapa
  function atualizaPainel() {
    if (!obra || viewAtual !== "vMapa") return;
    var p = gps.pos, el = $("#gpsLinha"), at = ativoId && ponto(ativoId);
    if (p) {
      var idade = Math.round((Date.now() - p.t) / 1000);
      el.innerHTML = 'GPS <span class="' + classePrec(p.acc) + '">±' + Math.round(p.acc) + " m</span>" + (idade > 8 ? " · sem atualizar há " + idade + " s" : "") +
        (p.alt != null ? " · alt. " + Math.round(p.alt) + " m" : "");
    } else el.textContent = gps.erro ? msgErroGPS(gps.erro) : "GPS: procurando sinal…";
    var ref = modoMira ? pontoMira() : p;
    var live = "";
    if (at && ref) {
      var inv = G.inverse(at.lat, at.lon, ref.lat, ref.lon), tot = G.rede(obra).total;
      live = "Do " + G.rotulo(at) + " até " + (modoMira ? "a mira" : "aqui") + ": " + metros(inv.s) + " " + G.rumo(inv.az1) + " · total ficaria " + metros(tot + inv.s);
    }
    $("#liveLinha").textContent = live;
    $("#origemLinha").textContent = obra.pontos.length ? (at ? "O próximo ponto liga no " + G.rotulo(at) + ". Toque num ponto do mapa para mudar." : "O próximo ponto começa um trecho novo.") : "Marque o primeiro ponto (ex.: poste de derivação).";
  }
  // posição exata do centro da cruz na tela (a cruz fica no meio da parte visível, acima do painel)
  function pontoMira() {
    var r = $("#mira .cruz").getBoundingClientRect(), m = $("#map").getBoundingClientRect();
    var ll = mapa.containerPointToLatLng([r.left + r.width / 2 - m.left, r.top + r.height / 2 - m.top]);
    return { lat: ll.lat, lon: ll.lng };
  }
  function setMira(on, quieto) {
    modoMira = on;
    if (on) document.documentElement.style.setProperty("--painelh", ($(".painel").offsetHeight || 130) + "px");
    $("#mira").hidden = !on; $("#botoesMarcar").hidden = on; $("#botoesMira").hidden = !on;
    if (!quieto) atualizaPainel();
  }
  $("#bMarcarMapa").onclick = function () { setMira(true); toast("Arraste o mapa até a mira ficar em cima do local."); };
  $("#bMiraCancela").onclick = function () { setMira(false); };
  $("#bMiraOk").onclick = function () {
    var c = pontoMira(); setMira(false);
    novoPonto({ lat: c.lat, lon: c.lon, acc: null, alt: null }, "mapa");
  };
  $("#bMarcarGPS").onclick = function () { medir(function (m) { novoPonto(m, "gps"); }); };

  // ---------------- Leitura com média ----------------
  function medir(cb, tituloTxt) {
    var dur = cfg.media * 1000, t0 = Date.now(), am = [], acabou = false, dlg = $("#dMedia");
    $("#dMediaTit").textContent = tituloTxt || "Firmando a posição…";
    function sub(pos) { if (pos.t < t0 - 1000) return; am.push(pos); upd(); }
    gps.subs.push(sub);
    iniciarGPS();
    if (gps.pos && Date.now() - gps.pos.t < 1500) sub(gps.pos);
    var tick = setInterval(upd, 500);
    function limpa() { acabou = true; clearInterval(tick); var k = gps.subs.indexOf(sub); if (k >= 0) gps.subs.splice(k, 1); }
    function upd() {
      if (acabou) return;
      var el = Date.now() - t0, m = G.media(am);
      $("#mBarra").style.width = Math.min(100, el / dur * 100) + "%";
      var h = "";
      if (!am.length) h = "Esperando o sinal do GPS… " + esc(msgErroGPS(gps.erro));
      else {
        var ag = am[am.length - 1], bom = m.acc <= cfg.prec;
        h = "Leituras usadas: <b>" + m.n + "</b> de " + am.length + " em " + Math.round(el / 1000) + " s<br>Precisão agora: <b>±" + prec(ag.acc) + " m</b><br>Precisão da média: <b style=\"color:" + (bom ? "var(--acc2)" : "var(--warn)") + "\">±" + prec(m.acc) + " m</b> (pedida: " + cfg.prec + " m)" +
          (m.disp != null ? "<br>Espalhamento das leituras: " + prec(m.disp) + " m" : "");
        if (!bom) h += '<br><span style="color:var(--warn)">Ainda pior que ' + cfg.prec + " m. Fique parado em céu aberto, longe de árvores e do carro.</span>";
        else if (el < dur) h += "<br>Precisão boa. Continuando a leitura até " + cfg.media + " s para firmar.";
      }
      $("#mInfo").innerHTML = h;
      var ok = m && (!cfg.exigir || m.acc <= cfg.prec);
      $("#bMediaOk").disabled = !m;
      $("#bMediaOk").textContent = !m ? "Usar esta posição" : ok ? "Usar esta posição (±" + prec(m.acc) + " m)" : "Usar assim mesmo (±" + prec(m.acc) + " m)";
      if (el >= dur && m && m.n >= 3 && m.acc <= cfg.prec) fim();
    }
    function fim() { var m = G.media(am); limpa(); dlg.close(); if (m) cb(m); }
    $("#bMediaOk").onclick = function () {
      var m = G.media(am);
      if (m && cfg.exigir && m.acc > cfg.prec && !confirm("A precisão está em ±" + prec(m.acc) + " m, pior que os " + cfg.prec + " m pedidos. Marcar assim mesmo? O ponto fica gravado com essa precisão.")) return;
      fim();
    };
    $("#bMediaCancela").onclick = function () { limpa(); dlg.close(); };
    dlg.onclose = function () { if (!acabou) limpa(); };
    upd();
    dlg.showModal();
  }

  // ---------------- Formulário do ponto ----------------
  var pontoForm = null, pontoNovo = false, fotosForm = [], fotosApagar = [];
  function descendentes(id) {
    var out = {}, mudou = true; out[id] = 1;
    while (mudou) { mudou = false; obra.pontos.forEach(function (p) { if (p.pai && out[p.pai] && !out[p.id]) { out[p.id] = 1; mudou = true; } }); }
    return out;
  }
  function novoPonto(pos, origem) {
    var prev = ativoId ? ponto(ativoId) : null;
    var p = {
      id: uid(), n: proxN(), lat: pos.lat, lon: pos.lon, alt: pos.alt != null ? pos.alt : null, acc: pos.acc != null ? pos.acc : null,
      disp: pos.disp != null ? pos.disp : null, leituras: pos.n || null, t: Date.now(), origem: origem, pai: prev ? prev.id : null,
      tipo: obra.pontos.length ? "Poste novo" : "Derivação na rede existente", poste: prev && prev.poste ? prev.poste : "", estrutura: "",
      cabo: prev && prev.cabo ? prev.cabo : (obra.cabo || ""), obs: "", equip: {}
    };
    formPonto(p, true);
  }
  function opcoesUsadas(campo, lista) {
    var dl = $(lista), tem = {};
    $$(lista + " option").forEach(function (o) { tem[o.value] = 1; });
    obra.pontos.forEach(function (p) { var v = p[campo]; if (v && !tem[v]) { tem[v] = 1; var o = document.createElement("option"); o.value = v; dl.appendChild(o); } });
  }
  function formPonto(p, novo) {
    pontoForm = p; pontoNovo = novo; fotosApagar = [];
    fotosForm = (fotosCache[p.id] || []).slice();
    $("#dPontoTit").textContent = (novo ? "Novo ponto " : "Editar ") + G.rotulo(p);
    $("#pPos").innerHTML = esc(fmtCoord(p)) + "<br>" + (p.acc != null ? "Precisão ±" + Math.round(p.acc) + " m" + (p.leituras ? " · " + p.leituras + " leituras" : "") : origemTxt(p.origem));
    var sel = $("#pPai"), proib = descendentes(p.id);
    sel.innerHTML = '<option value="">Nenhum (início de trecho)</option>';
    obra.pontos.forEach(function (q) { if (!proib[q.id]) { var o = document.createElement("option"); o.value = q.id; o.textContent = G.rotulo(q) + (G.descr(q) ? " · " + G.descr(q) : ""); sel.appendChild(o); } });
    sel.value = p.pai || "";
    $("#pTipo").value = p.tipo || "Poste novo";
    $("#pPoste").value = p.poste || ""; $("#pEstr").value = p.estrutura || ""; $("#pCabo").value = p.cabo || ""; $("#pObs").value = p.obs || "";
    var e = p.equip || {};
    $("#eTrafo").checked = !!e.trafo; $("#eKva").value = e.kva || obra.kva || ""; $("#eKvaBox").hidden = !e.trafo;
    $("#eChave").checked = !!e.chave; $("#ePara").checked = !!e.pararaios; $("#eAterr").checked = !!e.aterramento; $("#eEstai").checked = !!e.estai; $("#eMed").checked = !!e.medicao;
    opcoesUsadas("poste", "#lPoste"); opcoesUsadas("estrutura", "#lEstr"); opcoesUsadas("cabo", "#lCabo");
    mostraVaoForm(); mostraFotosForm();
    $("#dPonto").showModal();
  }
  function origemTxt(o) { return { mapa: "Marcado no mapa (sem GPS)", digitado: "Coordenada digitada", link: "Recebido por link", gps: "GPS" }[o] || ""; }
  function mostraVaoForm() {
    var pai = ponto($("#pPai").value), p = pontoForm;
    if (!pai) { $("#pVao").textContent = "Este ponto começa um trecho."; return; }
    var inv = G.inverse(pai.lat, pai.lon, p.lat, p.lon), acum = G.rede(obra).info[pai.id] ? G.rede(obra).info[pai.id].acum : 0;
    $("#pVao").innerHTML = "Vão desde " + G.rotulo(pai) + ": <b>" + metros(inv.s) + "</b> " + G.rumo(inv.az1) + " · acumulado: <b>" + metros(acum + inv.s) + "</b>";
  }
  $("#pPai").onchange = mostraVaoForm;
  $("#eTrafo").onchange = function () { $("#eKvaBox").hidden = !$("#eTrafo").checked; if ($("#eTrafo").checked && $("#pTipo").value === "Poste novo") { /* mantém o tipo */ } };
  var urlsForm = [];
  function mostraFotosForm() {
    urlsForm.forEach(URL.revokeObjectURL); urlsForm = [];
    var box = $("#pFotos"); box.innerHTML = "";
    fotosForm.forEach(function (f) {
      var im = document.createElement("img"), u = URL.createObjectURL(f.blob); urlsForm.push(u);
      im.src = u; im.alt = "Foto"; im.title = "Tocar para apagar";
      im.onclick = function () { if (confirm("Apagar esta foto?")) { fotosForm.splice(fotosForm.indexOf(f), 1); if (!f.nova) fotosApagar.push(f.id); mostraFotosForm(); } };
      box.appendChild(im);
    });
    if (!fotosForm.length) box.innerHTML = '<span class="hint">Nenhuma foto.</span>';
  }
  $("#bFoto").onclick = function () { $("#fFoto").click(); };
  $("#bGaleria").onclick = function () { $("#fGaleria").click(); };
  async function recebeFotos(files) {
    for (var i = 0; i < files.length; i++) {
      try {
        var b = await reduzFoto(files[i]);
        var g = gps.pos && Date.now() - gps.pos.t < 30000 ? { lat: gps.pos.lat, lon: gps.pos.lon, acc: gps.pos.acc } : null;
        fotosForm.push({ id: uid(), obra: obra.id, ponto: pontoForm.id, blob: b, t: Date.now(), gps: g, nova: true });
      } catch (e) { toast("Não consegui abrir a foto."); }
    }
    mostraFotosForm();
  }
  $("#fFoto").onchange = function () { recebeFotos(this.files).then(function () { $("#fFoto").value = ""; }); };
  $("#fGaleria").onchange = function () { recebeFotos(this.files).then(function () { $("#fGaleria").value = ""; }); };
  async function reduzFoto(file) {
    var bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { bmp = await createImageBitmap(file); }
    var max = 2560, s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (s === 1 && file.type === "image/jpeg" && file.size < 2.5e6) return file;
    var c = document.createElement("canvas"); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(function (res) { c.toBlob(res, "image/jpeg", 0.88); });
  }
  $("#fPonto").addEventListener("submit", async function (e) {
    if (e.submitter && e.submitter.value !== "ok") return;
    var p = pontoForm;
    p.pai = $("#pPai").value || null; p.tipo = $("#pTipo").value; p.poste = $("#pPoste").value.trim(); p.estrutura = $("#pEstr").value.trim();
    p.cabo = $("#pCabo").value.trim(); p.obs = $("#pObs").value.trim();
    p.equip = { trafo: $("#eTrafo").checked, kva: $("#eTrafo").checked ? $("#eKva").value.trim() : "", chave: $("#eChave").checked, pararaios: $("#ePara").checked, aterramento: $("#eAterr").checked, estai: $("#eEstai").checked, medicao: $("#eMed").checked };
    if (pontoNovo) obra.pontos.push(p);
    ativoId = p.id;
    await salvaObra();
    try {
      for (var i = 0; i < fotosApagar.length; i++) await DB.del("fotos", fotosApagar[i]);
      for (var j = 0; j < fotosForm.length; j++) if (fotosForm[j].nova) { var f = Object.assign({}, fotosForm[j]); delete f.nova; await DB.put("fotos", f); }
    } catch (err) { alert("Não consegui guardar a foto: " + (err && err.message || err)); }
    await carregaFotos();
    desenhar(); atualizaPainel();
    var r = G.rede(obra), i2 = r.info[p.id];
    toast(G.rotulo(p) + " salvo" + (i2.pai ? " · vão " + metros(i2.vao) : "") + " · total " + metros(r.total));
    if (viewAtual === "vPontos") renderPontos();
  });
  $("#dPonto").addEventListener("close", function () { urlsForm.forEach(URL.revokeObjectURL); urlsForm = []; });

  // ---------------- Lista de pontos ----------------
  function renderPontos() {
    var r = G.rede(obra), o = obra;
    $("#cardObra").innerHTML = "<h3>" + esc(o.cliente || "Obra") + "</h3>" +
      [o.local, o.municipio].filter(Boolean).map(esc).join(" · ") + "<br>" +
      esc([o.servico, o.kva ? o.kva + " kVA" : "", o.rede, o.tensao, o.cabo].filter(Boolean).join(" · ")) +
      (o.obs ? '<br><span class="hint">' + esc(o.obs) + "</span>" : "") +
      "<br><b>Extensão total: " + metros(r.total) + "</b> · " + r.n + " pontos" + (r.maxVao ? " · maior vão " + metros(r.maxVao) : "") +
      '<div class="row"><button id="bEditObra">Editar dados da obra</button></div>';
    $("#bEditObra").onclick = function () { formObra(obra); };
    var box = $("#tabelaPontos"); box.innerHTML = "";
    if (!o.pontos.length) box.innerHTML = '<p class="hint">Nenhum ponto ainda. Vá ao Mapa e toque em Marcar aqui.</p>';
    o.pontos.forEach(function (p) {
      var i = r.info[p.id], b = document.createElement("button"), nf = (fotosCache[p.id] || []).length;
      b.className = "pt";
      var sub = [i.pai ? "desde " + G.rotulo(i.pai) : "início", i.derivacao ? "derivação" : (i.deflexao != null && i.deflexao >= 1 ? "ângulo " + Math.round(i.deflexao) + "°" : ""),
        p.acc != null ? "±" + prec(p.acc) + " m" : origemTxt(p.origem), nf ? "📷 " + nf : "", p.feito ? "✔ " + p.feito : ""].filter(Boolean).join(" · ");
      b.innerHTML = '<span class="n">' + G.rotulo(p) + '</span><span class="d">' + esc(G.descr(p) || "Ponto") + (p.obs ? " · " + esc(p.obs) : "") + "<small>" + esc(sub) + '</small></span><span class="m"><b>' +
        (i.pai ? metros(i.vao) : "—") + "</b>" + metros(i.acum) + "</span>";
      b.onclick = function () { detalhe(p); };
      box.appendChild(b);
    });
    var rs = G.resumo(o), h = "";
    function bloco(t, obj, un) { var ks = Object.keys(obj); if (!ks.length) return ""; return "<p><b>" + t + "</b><br>" + ks.map(function (k) { return esc(k) + ": " + (un ? metros(obj[k]) : obj[k]); }).join("<br>") + "</p>"; }
    h += bloco("Postes", rs.postes) + bloco("Estruturas", rs.estruturas) + bloco("Equipamentos", rs.equip) + bloco("Cabo (metros de vão, sem sobra)", rs.cabos, true);
    $("#resumo").innerHTML = h || '<p class="hint">Preencha poste, estrutura e equipamentos nos pontos para ver a contagem.</p>';
  }
  $("#bRenumerar").onclick = function () {
    if (!obra.pontos.length) return;
    if (!confirm("Renumerar os pontos na ordem em que foram marcados (P1, P2, P3…)? Se a equipe já recebeu os números antigos, mande de novo.")) return;
    obra.pontos.forEach(function (p, k) { p.n = k + 1; });
    salvaObra(); renderPontos(); toast("Pontos renumerados.");
  };
  $("#bDigitar").onclick = function () { $("#digTxt").value = ""; $("#digInfo").textContent = ""; $("#dDig").showModal(); };
  $("#digTxt").oninput = function () { var c = G.parseCoords(this.value); $("#digInfo").innerHTML = c ? esc(G.fmtDec(c)) + "<br>UTM " + esc(G.fmtUTM(c)) : (this.value ? "Não entendi a coordenada." : ""); };
  $("#fDig").addEventListener("submit", function (e) {
    if (e.submitter && e.submitter.value !== "ok") return;
    var c = G.parseCoords($("#digTxt").value);
    if (!c) { e.preventDefault(); $("#digInfo").textContent = "Não entendi a coordenada. Exemplos: -11.7247, -62.3127 ou 20L 585340 8704458"; return; }
    setTimeout(function () { novoPonto({ lat: c.lat, lon: c.lon }, "digitado"); }, 50);
  });

  // ---------------- Detalhe do ponto ----------------
  var detP = null, urlsDet = [];
  function detalhe(p) {
    detP = p;
    var r = G.rede(obra), i = r.info[p.id];
    $("#detTit").textContent = G.rotulo(p) + (p.tipo ? " · " + p.tipo : "");
    var L2 = [];
    if (G.descr(p)) L2.push(esc(G.descr(p)));
    if (i.pai) L2.push("Vão desde " + G.rotulo(i.pai) + ": <b>" + metros(i.vao) + "</b> (azimute " + Math.round(i.az) + "° " + G.rumo(i.az) + ")" + (p.cabo ? " · cabo " + esc(p.cabo) : ""));
    L2.push("Acumulado desde o início: <b>" + metros(i.acum) + "</b>");
    if (i.derivacao) L2.push("Ponto de derivação (" + i.filhos.length + " saídas)");
    else if (i.deflexao != null) L2.push("Ângulo de deflexão: " + Math.round(i.deflexao) + "°");
    L2.push("<b>" + esc(G.fmtDec(p)) + "</b>");
    L2.push(esc(G.fmtDMS(p)));
    L2.push("UTM " + esc(G.fmtUTM(p)) + " (SIRGAS 2000)");
    L2.push((p.acc != null ? "Precisão ±" + prec(p.acc) + " m" + (p.leituras ? " · " + p.leituras + " leituras" : "") + (p.disp != null ? " · espalhamento " + p.disp.toFixed(1).replace(".", ",") + " m" : "") : origemTxt(p.origem)) +
      (p.alt != null ? " · altitude " + Math.round(p.alt) + " m (GPS)" : ""));
    if (p.t) L2.push("Marcado em " + new Date(p.t).toLocaleString("pt-BR"));
    if (p.obs) L2.push("Obs.: " + esc(p.obs));
    $("#detInfo").innerHTML = L2.join("<br>");
    urlsDet.forEach(URL.revokeObjectURL); urlsDet = [];
    var box = $("#detFotos"); box.innerHTML = "";
    (fotosCache[p.id] || []).forEach(function (f) { var im = document.createElement("img"), u = URL.createObjectURL(f.blob); urlsDet.push(u); im.src = u; im.alt = "Foto"; im.onclick = function () { verFoto(f); }; box.appendChild(im); });
    $("#detOrigem").hidden = p.id === ativoId;
    $("#dDet").showModal();
  }
  $("#detMaps").onclick = function () { window.open(G.gmaps(detP), "_blank"); };
  $("#detCopiar").onclick = function () { copiar(detP.lat.toFixed(7) + ", " + detP.lon.toFixed(7)); };
  $("#detEditar").onclick = function () { $("#dDet").close(); formPonto(detP, false); };
  $("#detOrigem").onclick = function () { ativoId = detP.id; $("#dDet").close(); desenhar(); toast("O próximo ponto vai ligar no " + G.rotulo(detP) + "."); if (viewAtual !== "vMapa") mostra("vMapa"); };
  $("#detSeguir").onclick = function () { alvoId = detP.id; $("#dDet").close(); mostra("vSeguir"); };
  $("#detShare").onclick = function () { compartilharPonto(detP); };
  $("#detRemedir").onclick = function () {
    var p = detP; $("#dDet").close();
    medir(function (m) {
      var d = G.dist(p, m);
      if (!confirm("A nova posição fica a " + metros(d) + " da antiga (precisão ±" + Math.round(m.acc) + " m). Trocar a posição do " + G.rotulo(p) + "?")) return;
      Object.assign(p, { lat: m.lat, lon: m.lon, alt: m.alt, acc: m.acc, disp: m.disp, leituras: m.n, origem: "gps", t: Date.now() });
      salvaObra(); desenhar(); if (viewAtual === "vPontos") renderPontos(); toast(G.rotulo(p) + " atualizado.");
    }, "Medindo de novo o " + G.rotulo(p));
  };
  $("#detMover").onclick = function () {
    moverId = detP.id; $("#dDet").close();
    if (viewAtual !== "vMapa") mostra("vMapa");
    mapa.setView([detP.lat, detP.lon], Math.max(mapa.getZoom(), 18)); desenhar();
    toast("Segure e arraste o " + G.rotulo(detP) + " até o lugar certo.", 4000);
  };
  $("#detExcluir").onclick = async function () {
    var p = detP, pai = p.pai, nf = (fotosCache[p.id] || []).length;
    var filhos = obra.pontos.filter(function (q) { return q.pai === p.id; });
    if (!confirm("Excluir o " + G.rotulo(p) + (nf ? " e " + nf + " foto(s)" : "") + "?" + (filhos.length ? " Os pontos ligados a ele passam a ligar no " + (pai ? G.rotulo(ponto(pai)) : "início") + "." : ""))) return;
    filhos.forEach(function (q) { q.pai = pai || null; });
    obra.pontos.splice(obra.pontos.indexOf(p), 1);
    if (ativoId === p.id) ativoId = pai || (obra.pontos.length ? obra.pontos[obra.pontos.length - 1].id : null);
    if (alvoId === p.id) alvoId = null;
    var fs = fotosCache[p.id] || [];
    for (var i = 0; i < fs.length; i++) await DB.del("fotos", fs[i].id);
    await salvaObra(); await carregaFotos();
    $("#dDet").close(); desenhar(); atualizaPainel(); if (viewAtual === "vPontos") renderPontos();
    toast(G.rotulo(p) + " excluído.");
  };
  $("#dDet").addEventListener("close", function () { urlsDet.forEach(URL.revokeObjectURL); urlsDet = []; });

  // Foto ampliada
  var fotoAberta = null, urlFoto = null;
  function verFoto(f) {
    fotoAberta = f; if (urlFoto) URL.revokeObjectURL(urlFoto);
    urlFoto = URL.createObjectURL(f.blob); $("#fotoGrande").src = urlFoto;
    $("#dFoto").showModal();
  }
  $("#bFotoShare").onclick = async function () {
    var p = ponto(fotoAberta.ponto); if (!p) return;
    var b = await carimbar(fotoAberta, p);
    compartilharArquivos([new File([b], nomeFoto(p, fotoAberta), { type: "image/jpeg" })], G.rotulo(p) + " · " + (obra.cliente || ""));
  };
  $("#bFotoDel").onclick = async function () {
    if (!confirm("Apagar esta foto?")) return;
    await DB.del("fotos", fotoAberta.id); await carregaFotos();
    $("#dFoto").close(); if ($("#dDet").open && detP) detalhe(detP); desenhar(); toast("Foto apagada.");
  };

  // ---------------- Carimbo nas fotos ----------------
  function nomeFoto(p, f) { var l = fotosCache[p.id] || [], k = l.indexOf(f) + 1 || 1; return nomeArq(obra.cliente) + "_" + G.rotulo(p) + "_" + k + ".jpg"; }
  async function carimbar(f, p) {
    var bmp = await createImageBitmap(f.blob), w = bmp.width, h = bmp.height;
    var r = G.rede(obra), i = r.info[p.id];
    var linhas = [
      G.rotulo(p) + " · " + (obra.cliente || "") + (obra.local ? " · " + obra.local : ""),
      G.descr(p) || "",
      (i.pai ? "Vão " + metros(i.vao) + " desde " + G.rotulo(i.pai) + " · acumulado " + metros(i.acum) : "Início da rede") + (p.obs ? " · " + p.obs : ""),
      G.fmtDec(p) + "  ·  " + G.fmtDMS(p),
      "UTM " + G.fmtUTM(p) + " (SIRGAS 2000)" + (p.acc != null ? " · GPS ±" + Math.round(p.acc) + " m" : ""),
      "Foto: " + new Date(f.t).toLocaleString("pt-BR") + (f.gps ? " · a " + metros(G.dist(p, f.gps)) + " do ponto" : "")
    ].filter(Boolean);
    var fs = Math.max(16, Math.round(Math.min(w, h * 1.4) / 40)), lh = Math.round(fs * 1.3), pad = Math.round(fs * 0.6);
    // a faixa vai embaixo da foto, sem cobrir a estaca ou marca do local
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var g = c.getContext("2d");
    g.font = "600 " + fs + "px system-ui, Roboto, sans-serif";
    var quebradas = [];
    linhas.forEach(function (t) {
      var pal = t.split(" "), cur = "";
      pal.forEach(function (x) { var tt = cur ? cur + " " + x : x; if (g.measureText(tt).width > w - 2 * pad && cur) { quebradas.push(cur); cur = x; } else cur = tt; });
      if (cur) quebradas.push(cur);
    });
    var bh = quebradas.length * lh + 2 * pad;
    c.height = h + bh; // mudar a altura limpa o canvas: desenha tudo depois
    g = c.getContext("2d"); g.font = "600 " + fs + "px system-ui, Roboto, sans-serif";
    g.drawImage(bmp, 0, 0);
    g.fillStyle = "#1b2a22"; g.fillRect(0, h, w, bh);
    g.textBaseline = "top";
    quebradas.forEach(function (t, k) { g.fillStyle = k === 0 ? "#ffeb3b" : "#fff"; g.fillText(t, pad, h + pad + k * lh); });
    return await new Promise(function (res) { c.toBlob(res, "image/jpeg", 0.9); });
  }

  // ---------------- Compartilhar ----------------
  function copiar(t) {
    var ok = function () { toast("Copiado."); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, fallback); else fallback();
    function fallback() { var ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); ok(); } catch (e) { toast("Não consegui copiar."); } ta.remove(); }
  }
  async function compartilharTexto(t, titulo) {
    if (navigator.share) { try { await navigator.share({ title: titulo, text: t }); return; } catch (e) { if (e.name === "AbortError") return; } }
    copiar(t);
  }
  function baixar(blob, nome) {
    var a = document.createElement("a"), u = URL.createObjectURL(blob);
    a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 30000);
  }
  async function compartilharArquivos(files, titulo, texto) {
    if (navigator.canShare && navigator.canShare({ files: files })) {
      try { await navigator.share({ files: files, title: titulo, text: texto }); return true; } catch (e) { if (e.name === "AbortError") return false; }
    }
    files.forEach(function (f) { baixar(f, f.name); });
    toast(files.length > 1 ? "Arquivos salvos em Downloads." : "Arquivo salvo em Downloads.");
    return true;
  }
  function textoPonto(p) {
    var r = G.rede(obra), i = r.info[p.id];
    return [G.rotulo(p) + " · " + (obra.cliente || ""), G.descr(p), i.pai ? "Vão " + metros(i.vao) + " desde " + G.rotulo(i.pai) : "", p.obs || "",
      G.fmtDec(p), "UTM " + G.fmtUTM(p), G.gmaps(p)].filter(Boolean).join("\n");
  }
  async function compartilharPonto(p) {
    var fs = fotosCache[p.id] || [], txt = textoPonto(p);
    if (!fs.length) return compartilharTexto(txt, G.rotulo(p));
    toast("Preparando as fotos…");
    var files = [];
    for (var i = 0; i < fs.length; i++) files.push(new File([await carimbar(fs[i], p)], nomeFoto(p, fs[i]), { type: "image/jpeg" }));
    copiar(txt);
    await compartilharArquivos(files, G.rotulo(p), txt);
  }

  // ---------------- Enviar ----------------
  function renderEnviar() {
    $("#txtWhats").value = G.textoWhats(obra, { utm: $("#chkUTM").checked });
    var nf = totalFotos();
    $("#fotosInfo").textContent = nf ? nf + " foto(s) nesta obra." : "Esta obra ainda não tem fotos. Tire as fotos ao marcar cada ponto.";
    $("#bShareFotos").disabled = !nf;
  }
  $("#chkUTM").onchange = renderEnviar;
  $("#bShareTxt").onclick = function () { compartilharTexto($("#txtWhats").value, obra.cliente); };
  $("#bCopyTxt").onclick = function () { copiar($("#txtWhats").value); };
  async function linkEquipe() { return location.href.split("#")[0] + "#o=" + await G.codificaLink(obra); }
  $("#bShareLink").onclick = async function () {
    if (!obra.pontos.length) return toast("A obra ainda não tem pontos.");
    var u = await linkEquipe();
    compartilharTexto("Obra " + (obra.cliente || "") + " (" + obra.pontos.length + " pontos). Abra no celular para seguir os pontos:\n" + u, obra.cliente);
  };
  $("#bCopyLink").onclick = async function () { if (!obra.pontos.length) return toast("A obra ainda não tem pontos."); copiar(await linkEquipe()); };
  $("#bShareFotos").onclick = async function () {
    var files = [];
    toast("Preparando as fotos com carimbo…", 5000);
    for (var k = 0; k < obra.pontos.length; k++) {
      var p = obra.pontos[k], fs = fotosCache[p.id] || [];
      for (var i = 0; i < fs.length; i++) files.push(new File([await carimbar(fs[i], p)], nomeFoto(p, fs[i]), { type: "image/jpeg" }));
    }
    if (files.length) compartilharArquivos(files, obra.cliente);
  };
  $$("[data-arq]").forEach(function (b) {
    b.onclick = async function () {
      var tipo = b.dataset.arq, nome = nomeArq(obra.cliente) + "_" + hoje(), blob;
      if (!obra.pontos.length && tipo !== "json") return toast("A obra ainda não tem pontos.");
      if (tipo === "kml") blob = new Blob([G.kml(obra)], { type: "application/vnd.google-earth.kml+xml" });
      else if (tipo === "gpx") blob = new Blob([G.gpx(obra)], { type: "application/gpx+xml" });
      else if (tipo === "csv") blob = new Blob([G.csv(obra)], { type: "text/csv" });
      else if (tipo === "json") blob = await backupBlob([obra], cfg.fotosBackup);
      else if (tipo === "kmz") {
        toast("Montando o KMZ com as fotos…", 5000);
        var arqs = [], mapaF = {};
        for (var k = 0; k < obra.pontos.length; k++) {
          var p = obra.pontos[k], fs = fotosCache[p.id] || [];
          for (var i = 0; i < fs.length; i++) {
            var nm = "files/" + G.rotulo(p) + "_" + (i + 1) + ".jpg";
            arqs.push({ name: nm, data: new Uint8Array(await (await carimbar(fs[i], p)).arrayBuffer()) });
            (mapaF[p.id] = mapaF[p.id] || []).push(nm);
          }
        }
        arqs.unshift({ name: "doc.kml", data: new TextEncoder().encode(G.kml(obra, mapaF)) });
        blob = new Blob([G.zip(arqs)], { type: "application/vnd.google-earth.kmz" });
      }
      var ext = tipo === "json" ? "postes.json" : tipo;
      var file = new File([blob], nome + "." + ext, { type: blob.type });
      compartilharArquivos([file], obra.cliente);
    };
  });

  // ---------------- Seguir ----------------
  function renderSeguir() {
    var sel = $("#selAlvo"); sel.innerHTML = "";
    if (!obra.pontos.length) { sel.innerHTML = "<option>Sem pontos</option>"; $("#segDist").textContent = "—"; $("#segRumo").textContent = ""; $("#segInfo").textContent = "A obra ainda não tem pontos."; $("#segDesc").innerHTML = ""; return; }
    if (!alvoId || !ponto(alvoId)) alvoId = obra.pontos[0].id;
    obra.pontos.forEach(function (p) { var o = document.createElement("option"); o.value = p.id; o.textContent = G.rotulo(p) + (G.descr(p) ? " · " + G.descr(p) : ""); sel.appendChild(o); });
    sel.value = alvoId;
    var p = ponto(alvoId), r = G.rede(obra), i = r.info[p.id];
    $("#segDesc").innerHTML = "<b>" + G.rotulo(p) + "</b> " + esc(G.descr(p)) + "<br>" + (i.pai ? "Vão " + metros(i.vao) + " desde " + G.rotulo(i.pai) + (p.cabo ? " · cabo " + esc(p.cabo) : "") : "Início da rede") +
      (p.obs ? "<br>Obs.: " + esc(p.obs) : "") +
      "<br>" + (p.feito ? '<span class="selo">✔ ' + esc(p.feito) + (p.feitoT ? " em " + new Date(p.feitoT).toLocaleString("pt-BR") : "") + "</span>" : '<span class="selo pend">Pendente</span>') +
      '<div class="fotos" id="segFotos"></div>';
    var nInst = obra.pontos.filter(function (q) { return q.feito === "instalado"; }).length, nPiq = obra.pontos.filter(function (q) { return q.feito === "piquetado"; }).length;
    var k = obra.pontos.indexOf(p);
    $("#segProgresso").textContent = "Ponto " + (k + 1) + " de " + obra.pontos.length + " · " + nPiq + " piquetado(s) · " + nInst + " instalado(s)";
    $("#bPiquete").hidden = !!p.feito; $("#bInstalado").hidden = p.feito === "instalado";
    $("#bDesfazFeito").hidden = !p.feito;
    var prox = obra.pontos[k + 1];
    $("#bProxPonto").hidden = !prox; if (prox) $("#bProxPonto").textContent = "Ir para o próximo: " + G.rotulo(prox) + " ▶";
    (fotosCache[p.id] || []).forEach(function (f) { var im = document.createElement("img"), u = URL.createObjectURL(f.blob); im.src = u; im.alt = "Foto"; im.onload = function () { URL.revokeObjectURL(u); }; im.onclick = function () { verFoto(f); }; $("#segFotos").appendChild(im); });
    chegouVibrou = false;
    atualizaSeguir();
    if (mapa) desenhar();
  }
  $("#selAlvo").onchange = function () { alvoId = this.value; renderSeguir(); };
  function passo(d) { if (!obra.pontos.length) return; var k = obra.pontos.findIndex(function (p) { return p.id === alvoId; }); k = Math.max(0, Math.min(obra.pontos.length - 1, k + d)); alvoId = obra.pontos[k].id; renderSeguir(); }
  $("#bAnt").onclick = function () { passo(-1); };
  // Equipe: marca o ponto como piquetado ou instalado e já mostra o próximo
  function marcaFeito(tipo) {
    var p = ponto(alvoId); if (!p) return;
    var g = gps.pos;
    if (g && Date.now() - g.t < 30000) {
      var d = G.dist(p, g);
      if (d > Math.max(5, g.acc * 1.5) && !confirm("Você está a " + metros(d) + " do " + G.rotulo(p) + " (GPS ±" + prec(g.acc) + " m). Marcar como " + tipo + " mesmo assim?")) return;
    }
    p.feito = tipo; p.feitoT = Date.now();
    if (gps.pos && Date.now() - gps.pos.t < 30000) p.feitoGps = { lat: gps.pos.lat, lon: gps.pos.lon, acc: gps.pos.acc, dist: Math.round(G.dist(p, gps.pos) * 10) / 10 };
    salvaObra();
    var k = obra.pontos.indexOf(p), prox = obra.pontos.slice(k + 1).find(function (q) { return q.feito !== tipo && q.feito !== "instalado"; });
    toast(G.rotulo(p) + " " + tipo + "." + (prox ? " Próximo: " + G.rotulo(prox) + "." : " Todos os pontos marcados."), 3500);
    if (prox) alvoId = prox.id;
    renderSeguir();
  }
  $("#bPiquete").onclick = function () { marcaFeito("piquetado"); };
  $("#bInstalado").onclick = function () { marcaFeito("instalado"); };
  $("#bDesfazFeito").onclick = function () { var p = ponto(alvoId); if (!p) return; p.feito = null; p.feitoT = null; p.feitoGps = null; salvaObra(); renderSeguir(); toast("Marcação desfeita."); };
  $("#bProxPonto").onclick = function () { passo(1); };
  $("#bFotoSeg").onclick = function () { $("#fFotoSeg").click(); };
  $("#fFotoSeg").onchange = async function () {
    var files = this.files, p = ponto(alvoId); if (!p || !files.length) return;
    for (var i = 0; i < files.length; i++) {
      try {
        var b = await reduzFoto(files[i]);
        var g = gps.pos && Date.now() - gps.pos.t < 30000 ? { lat: gps.pos.lat, lon: gps.pos.lon, acc: gps.pos.acc } : null;
        await DB.put("fotos", { id: uid(), obra: obra.id, ponto: p.id, blob: b, t: Date.now(), gps: g });
      } catch (e) { toast("Não consegui guardar a foto."); }
    }
    this.value = ""; await carregaFotos(); renderSeguir(); toast("Foto guardada no " + G.rotulo(p) + ".");
  };
  $("#bSituacao").onclick = function () { compartilharTexto(G.situacao(obra), obra.cliente); };
  $("#bProx").onclick = function () { passo(1); };
  $("#bSegMaps").onclick = function () { var p = ponto(alvoId); if (p) window.open("https://www.google.com/maps/dir/?api=1&destination=" + p.lat.toFixed(7) + "," + p.lon.toFixed(7), "_blank"); };
  var azAlvo = null, chegouVibrou = false;
  function atualizaSeguir() {
    var p = alvoId && ponto(alvoId), g = gps.pos;
    if (!p) return;
    if (!g) { $("#segDist").textContent = "—"; $("#segRumo").textContent = ""; $("#segInfo").textContent = msgErroGPS(gps.erro) || "Esperando o GPS…"; azAlvo = null; atualizaSeta(); return; }
    var inv = G.inverse(g.lat, g.lon, p.lat, p.lon), lim = Math.max(4, Math.min(g.acc, 15));
    azAlvo = inv.az1;
    var chegou = inv.s <= lim;
    $("#segDist").textContent = chegou ? "Chegou" : metros(inv.s);
    $("#segRumo").textContent = chegou ? "Você está no " + G.rotulo(p) + " (±" + Math.round(g.acc) + " m)" : G.rumo(inv.az1) + " · " + Math.round(inv.az1) + "°";
    $("#seta").classList.toggle("chegou", chegou);
    if (chegou && !chegouVibrou) { chegouVibrou = true; if (navigator.vibrate) navigator.vibrate([200, 100, 200]); }
    if (!chegou && inv.s > lim * 2) chegouVibrou = false;
    var ruim = g.acc > cfg.prec * 2;
    $("#segInfo").innerHTML = (ruim ? '<span style="color:var(--bad);font-weight:700">Precisão ruim agora: ±' + prec(g.acc) + " m. Espere em céu aberto antes de piquetar.</span>" : "Precisão do GPS ±" + prec(g.acc) + " m") +
      (p.acc != null ? " · ponto marcado com ±" + prec(p.acc) + " m" : "");
    atualizaSeta();
  }
  function atualizaSeta() {
    var h = heading != null && Date.now() - headingT < 3000 ? heading : (gps.pos && gps.pos.head != null && gps.pos.vel > 1 ? gps.pos.head : null);
    var rot = azAlvo == null ? 0 : (h == null ? azAlvo : azAlvo - h);
    $("#setaG").setAttribute("transform", "rotate(" + rot.toFixed(1) + " 50 50)");
    $("#segHint").textContent = h == null ? "Sem bússola agora: a seta aponta com o norte para cima. Ande alguns metros para o celular achar a direção." : "A seta usa a bússola do celular. Segure o celular deitado e longe de ferro e de motor.";
  }

  // ---------------- Backup e importação ----------------
  function blobParaB64(b) { return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result).split(",")[1]); }; fr.onerror = rej; fr.readAsDataURL(b); }); }
  async function backupBlob(lista, comFotos) {
    var out = { app: "postes-no-mapa", formato: 1, criado: new Date().toISOString(), obras: lista, fotos: [] };
    if (comFotos) for (var k = 0; k < lista.length; k++) {
      var fs = await DB.porObra(lista[k].id);
      for (var i = 0; i < fs.length; i++) out.fotos.push({ id: fs[i].id, obra: fs[i].obra, ponto: fs[i].ponto, t: fs[i].t, gps: fs[i].gps || null, tipo: fs[i].blob.type || "image/jpeg", dados: await blobParaB64(fs[i].blob) });
    }
    return new Blob([JSON.stringify(out)], { type: "application/json" });
  }
  $("#bBackupTudo").onclick = async function () {
    var l = await DB.all("obras");
    if (!l.length) return toast("Nenhuma obra para salvar.");
    toast("Montando o backup…");
    var b = await backupBlob(l, cfg.fotosBackup);
    compartilharArquivos([new File([b], "postes-backup-" + hoje() + ".postes.json", { type: "application/json" })], "Backup Postes no Mapa");
  };
  $("#bImportar").onclick = function () { $("#fImport").click(); };
  $("#fImport").onchange = async function () {
    var f = this.files[0]; this.value = "";
    if (!f) return;
    try {
      var txt = await f.text();
      if (/^\s*[{[]/.test(txt)) await importaBackup(JSON.parse(txt));
      else await importaXML(txt, f.name);
    } catch (e) { alert("Não consegui abrir o arquivo: " + (e && e.message || e)); }
  };
  async function importaBackup(d) {
    if (!d || d.app !== "postes-no-mapa" || !Array.isArray(d.obras)) throw new Error("não é um backup do Postes no Mapa");
    var novas = 0, atual = 0, iguais = 0;
    for (var k = 0; k < d.obras.length; k++) {
      var o = d.obras[k];
      if (!o || !o.id || !Array.isArray(o.pontos) || !o.pontos.every(G.valid)) continue;
      var ex = await DB.get("obras", o.id);
      if (!ex) { await DB.put("obras", o); novas++; }
      else if ((o.alterado || 0) > (ex.alterado || 0)) { await DB.put("obras", o); atual++; }
      else iguais++;
    }
    var nf = 0;
    for (var i = 0; i < (d.fotos || []).length; i++) {
      var ft = d.fotos[i];
      if (await DB.get("fotos", ft.id)) continue;
      var bin = atob(ft.dados), u8 = new Uint8Array(bin.length);
      for (var j = 0; j < bin.length; j++) u8[j] = bin.charCodeAt(j);
      await DB.put("fotos", { id: ft.id, obra: ft.obra, ponto: ft.ponto, t: ft.t, gps: ft.gps, blob: new Blob([u8], { type: ft.tipo || "image/jpeg" }) }); nf++;
    }
    alert("Backup aberto: " + novas + " obra(s) nova(s), " + atual + " atualizada(s), " + iguais + " já estavam iguais ou mais novas no celular; " + nf + " foto(s).");
    renderObras();
  }
  async function importaXML(txt, nome) {
    var doc = new DOMParser().parseFromString(txt, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("arquivo KML/GPX com erro");
    var pts = [];
    function addCoord(lon, lat, nm, desc) { lat = +lat; lon = +lon; if (G.valid({ lat: lat, lon: lon })) pts.push({ lat: lat, lon: lon, nome: nm || "", desc: desc || "" }); }
    Array.prototype.forEach.call(doc.getElementsByTagName("Placemark"), function (pm) {
      var nm = (pm.getElementsByTagName("name")[0] || {}).textContent || "";
      var pt = pm.getElementsByTagName("Point")[0], ls = pm.getElementsByTagName("LineString")[0];
      if (pt) { var c = ((pt.getElementsByTagName("coordinates")[0] || {}).textContent || "").trim().split(","); addCoord(c[0], c[1], nm); }
      else if (ls && !pts.length) ((ls.getElementsByTagName("coordinates")[0] || {}).textContent || "").trim().split(/\s+/).forEach(function (s, k) { var c = s.split(","); addCoord(c[0], c[1], nm + " " + (k + 1)); });
    });
    if (!pts.length) Array.prototype.forEach.call(doc.querySelectorAll("wpt, rtept, trkpt"), function (w, k) {
      if (w.tagName === "trkpt" && k % 1 !== 0) return;
      addCoord(w.getAttribute("lon"), w.getAttribute("lat"), (w.getElementsByTagName("name")[0] || {}).textContent || "");
    });
    if (!pts.length) throw new Error("nenhum ponto encontrado");
    if (pts.length > 500 && !confirm("O arquivo tem " + pts.length + " pontos. Abrir todos?")) return;
    var o = { id: uid(), criado: Date.now(), alterado: Date.now(), cliente: nome.replace(/\.(kml|gpx)$/i, ""), pontos: [] }, prev = null;
    pts.forEach(function (q, k) {
      var p = { id: uid(), n: k + 1, lat: q.lat, lon: q.lon, acc: null, origem: "digitado", pai: prev, tipo: "Poste novo", poste: "", estrutura: "", cabo: "", obs: /^P\d+$/.test(q.nome.trim()) ? "" : q.nome.trim(), equip: {} };
      prev = p.id; o.pontos.push(p);
    });
    await DB.put("obras", o);
    toast("Obra criada com " + pts.length + " pontos do arquivo.");
    abrirObra(o, "vPontos");
  }

  // Obra recebida por link
  var recebida = null, existente = null;
  async function verificaLink() {
    var m = /^#o=([A-Za-z0-9_-]+)$/.exec(location.hash);
    if (!m) return;
    history.replaceState(null, "", location.pathname + location.search);
    try {
      recebida = await G.decodificaLink(m[1], uid);
      var r = G.rede(recebida);
      existente = null;
      if (recebida.origem) existente = (await DB.all("obras")).find(function (x) { return (x.origem || x.id) === recebida.origem; }) || null;
      $("#bRecOk").textContent = existente ? "Atualizar a obra e seguir" : "Guardar e seguir os pontos";
      $("#recInfo").innerHTML = "<b>" + esc(recebida.cliente || "Obra") + "</b><br>" + esc([recebida.local, recebida.municipio].filter(Boolean).join(" · ")) + "<br>" +
        esc([recebida.servico, recebida.kva ? recebida.kva + " kVA" : ""].filter(Boolean).join(" ")) + "<br>" + r.n + " pontos · extensão " + metros(r.total) +
        (existente ? "<br><br><b>Esta obra já está neste celular.</b><br>" + esc(G.textoMescla(G.mesclaObra(existente, recebida).resumo)).replace(/\n/g, "<br>") : "");
      $("#dRecebida").showModal();
    } catch (e) { alert("O link da obra está incompleto ou com erro. Peça para mandarem de novo."); }
  }
  $("#bRecOk").onclick = async function () {
    var o, msg = "";
    if (existente) {
      var atual = await DB.get("obras", existente.id) || existente;
      var m = G.mesclaObra(atual, recebida);
      o = m.obra; o.alterado = Date.now(); msg = G.textoMescla(m.resumo);
    } else o = Object.assign({ id: uid(), criado: Date.now(), alterado: Date.now(), recebida: true }, recebida);
    await DB.put("obras", o); $("#dRecebida").close();
    alvoId = null; await abrirObra(o, "vSeguir");
    var pend = o.pontos.find(function (p) { return !p.feito; });
    if (pend) { alvoId = pend.id; renderSeguir(); }
    if (msg) alert("Obra atualizada.\n\n" + msg);
  };

  // ---------------- Configurações ----------------
  async function renderConfig() {
    $("#cfgMedia").value = String(cfg.media); $("#cfgPrec").value = String(cfg.prec); $("#cfgFmt").value = cfg.fmt; $("#cfgTela").checked = cfg.tela; $("#cfgExigir").checked = cfg.exigir !== false;
    $("#cfgCamada").value = cfg.camada; $("#cfgUrl").value = cfg.url; $("#cfgLimite").value = String(cfg.limite); $("#cfgFotos").checked = cfg.fotosBackup;
    $("#versao").textContent = VERSAO;
    DB.count("tiles").then(function (n) { $("#tilesInfo").textContent = "Mapa guardado: " + n.toLocaleString("pt-BR") + " quadros."; });
    if (navigator.storage && navigator.storage.estimate) {
      var e = await navigator.storage.estimate(), per = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      $("#armInfo").textContent = "Espaço usado pelo app: " + (e.usage / 1048576).toFixed(0) + " MB de " + (e.quota / 1073741824).toFixed(1) + " GB disponíveis. " +
        (per ? "Os dados estão protegidos contra limpeza automática do navegador." : "Instale o app na tela inicial para o Android não apagar os dados sozinho.");
    }
  }
  function ligaCfg(id, chave, conv) { $(id).onchange = function () { cfg[chave] = conv(this); salvaCfg(); if (chave === "url" && mapa) { criaCamadas(); } if (chave === "camada" && mapa) usaCamada(cfg.camada); }; }
  ligaCfg("#cfgMedia", "media", function (e) { return +e.value; });
  ligaCfg("#cfgPrec", "prec", function (e) { return +e.value; });
  ligaCfg("#cfgFmt", "fmt", function (e) { return e.value; });
  ligaCfg("#cfgTela", "tela", function (e) { return e.checked; });
  ligaCfg("#cfgExigir", "exigir", function (e) { return e.checked; });
  ligaCfg("#cfgCamada", "camada", function (e) { return e.value; });
  ligaCfg("#cfgUrl", "url", function (e) { return e.value.trim(); });
  ligaCfg("#cfgLimite", "limite", function (e) { return +e.value; });
  ligaCfg("#cfgFotos", "fotosBackup", function (e) { return e.checked; });
  $("#bLimpaTiles").onclick = async function () { if (!confirm("Apagar o mapa guardado? Os pontos e as fotos não são apagados.")) return; await DB.clear("tiles"); renderConfig(); toast("Mapa guardado apagado."); };

  // ---------------- Instalar no celular ----------------
  var pedidoInstalar = null;
  function instalado() { return (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true; }
  function mostraInstalar() {
    var box = $("#instalarBox");
    if (instalado()) { box.hidden = true; return; }
    box.hidden = false;
    var android = /Android/i.test(navigator.userAgent), dentroDeApp = /; wv\)|FBAN|FBAV|Instagram|WhatsApp/i.test(navigator.userAgent);
    $("#bInstalar").hidden = !pedidoInstalar;
    $("#bAbrirChrome").hidden = !!pedidoInstalar || !android;
    $("#bCopiarEnd").hidden = !!pedidoInstalar;
    if (pedidoInstalar) $("#instalarTxt").textContent = "Toque no botão para pôr o ícone na tela inicial. Depois abra sempre pelo ícone, com ou sem internet.";
    else if (android) $("#instalarTxt").textContent = (dentroDeApp ? "Você abriu o link dentro de outro app, que não deixa instalar. " : "Se o botão de instalar não aparecer, ") +
      "toque em Abrir no Chrome e, lá, no menu ⋮, escolha Adicionar à tela inicial ou Instalar app.";
    else $("#instalarTxt").textContent = "Abra este endereço no Chrome do celular e use o menu ⋮ > Adicionar à tela inicial.";
  }
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); pedidoInstalar = e; mostraInstalar(); });
  window.addEventListener("appinstalled", function () { pedidoInstalar = null; $("#instalarBox").hidden = true; toast("App instalado. Abra pelo ícone Postes na tela inicial.", 4000); });
  $("#bInstalar").onclick = async function () {
    if (!pedidoInstalar) return mostraInstalar();
    var p = pedidoInstalar; pedidoInstalar = null;
    p.prompt();
    try { var r = await p.userChoice; if (r && r.outcome === "accepted") $("#instalarBox").hidden = true; else mostraInstalar(); } catch (e) { mostraInstalar(); }
  };
  function enderecoApp() { return location.href.split("#")[0].split("?")[0]; }
  $("#bAbrirChrome").onclick = function () {
    var u = enderecoApp();
    location.href = "intent://" + u.replace(/^https:\/\//, "") + "#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=" + encodeURIComponent(u) + ";end";
  };
  $("#bCopiarEnd").onclick = function () { copiar(enderecoApp()); };

  // ---------------- Início ----------------
  if (!window.isSecureContext) { var av = $("#aviso"); av.hidden = false; av.textContent = "Abra este app pelo endereço https para o GPS funcionar. Aberto como arquivo, o Chrome bloqueia a localização."; }
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(function () {});
  window.addEventListener("hashchange", verificaLink);
  renderObras();
  verificaLink();
  mostraInstalar();
  window.__postes = { G: G, DB: DB, get obra() { return obra; }, abrirObra: abrirObra, novoPonto: novoPonto, mostra: mostra, gps: gps, carimbar: carimbar, fotosCache: function () { return fotosCache; } };
})();
