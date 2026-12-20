// Funções puras do app Postes no Mapa: geodésia, coordenadas, cálculo da rede e exportações.
// Sem acesso a tela; testadas em codigo/test/test.js.
(function (root) {
  "use strict";
  var A = 6378137, F = 1 / 298.257223563, B = A * (1 - F); // WGS84 (SIRGAS 2000 difere < 1 mm)
  var RAD = Math.PI / 180;

  // ---------- Distância geodésica (Vincenty, elipsoide WGS84) ----------
  function inverse(lat1, lon1, lat2, lon2) {
    if (lat1 === lat2 && lon1 === lon2) return { s: 0, az1: 0, az2: 0 };
    var L = (lon2 - lon1) * RAD;
    var U1 = Math.atan((1 - F) * Math.tan(lat1 * RAD)), U2 = Math.atan((1 - F) * Math.tan(lat2 * RAD));
    var sU1 = Math.sin(U1), cU1 = Math.cos(U1), sU2 = Math.sin(U2), cU2 = Math.cos(U2);
    var lam = L, lamP, it = 0, sS, cS, sig, sA, c2A, c2Sm, C;
    do {
      var sl = Math.sin(lam), cl = Math.cos(lam);
      sS = Math.sqrt((cU2 * sl) * (cU2 * sl) + (cU1 * sU2 - sU1 * cU2 * cl) * (cU1 * sU2 - sU1 * cU2 * cl));
      if (sS === 0) return { s: 0, az1: 0, az2: 0 };
      cS = sU1 * sU2 + cU1 * cU2 * cl;
      sig = Math.atan2(sS, cS);
      sA = cU1 * cU2 * sl / sS;
      c2A = 1 - sA * sA;
      c2Sm = c2A ? cS - 2 * sU1 * sU2 / c2A : 0;
      C = F / 16 * c2A * (4 + F * (4 - 3 * c2A));
      lamP = lam;
      lam = L + (1 - C) * F * sA * (sig + C * sS * (c2Sm + C * cS * (-1 + 2 * c2Sm * c2Sm)));
    } while (Math.abs(lam - lamP) > 1e-12 && ++it < 200);
    if (it >= 200) { // não convergiu (pontos quase antípodas): esfera
      return { s: haversine(lat1, lon1, lat2, lon2), az1: bearingSphere(lat1, lon1, lat2, lon2), az2: NaN };
    }
    var u2 = c2A * (A * A - B * B) / (B * B);
    var Ak = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
    var Bk = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
    var dS = Bk * sS * (c2Sm + Bk / 4 * (cS * (-1 + 2 * c2Sm * c2Sm) - Bk / 6 * c2Sm * (-3 + 4 * sS * sS) * (-3 + 4 * c2Sm * c2Sm)));
    var s = B * Ak * (sig - dS);
    var sl2 = Math.sin(lam), cl2 = Math.cos(lam);
    var a1 = Math.atan2(cU2 * sl2, cU1 * sU2 - sU1 * cU2 * cl2) / RAD;
    var a2 = Math.atan2(cU1 * sl2, -sU1 * cU2 + cU1 * sU2 * cl2) / RAD;
    return { s: s, az1: (a1 + 360) % 360, az2: (a2 + 360) % 360 };
  }
  function haversine(a, b, c, d) {
    var R = 6371008.8, x = Math.sin((c - a) * RAD / 2), y = Math.sin((d - b) * RAD / 2);
    return 2 * R * Math.asin(Math.sqrt(x * x + Math.cos(a * RAD) * Math.cos(c * RAD) * y * y));
  }
  function bearingSphere(a, b, c, d) {
    var y = Math.sin((d - b) * RAD) * Math.cos(c * RAD);
    var x = Math.cos(a * RAD) * Math.sin(c * RAD) - Math.sin(a * RAD) * Math.cos(c * RAD) * Math.cos((d - b) * RAD);
    return (Math.atan2(y, x) / RAD + 360) % 360;
  }
  function dist(p, q) { return inverse(p.lat, p.lon, q.lat, q.lon).s; }
  function azimuth(p, q) { return inverse(p.lat, p.lon, q.lat, q.lon).az1; }

  var RUMOS = ["N", "NNE", "NE", "ENE", "L", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];
  function rumo(az) { return RUMOS[Math.round(((az % 360) + 360) % 360 / 22.5) % 16]; }

  // ---------- UTM (SIRGAS 2000 / WGS84) ----------
  function toUTM(lat, lon, forceZone) {
    var a = A, f = F, k0 = 0.9996;
    var e2 = f * (2 - f), ep2 = e2 / (1 - e2);
    var zone = forceZone || Math.floor((lon + 180) / 6) + 1;
    if (zone > 60) zone = 60;
    var lon0 = ((zone - 1) * 6 - 180 + 3) * RAD;
    var p = lat * RAD, l = lon * RAD;
    var s = Math.sin(p), c = Math.cos(p), t = Math.tan(p);
    var N = a / Math.sqrt(1 - e2 * s * s), T = t * t, Cc = ep2 * c * c, Aa = c * (l - lon0);
    var e4 = e2 * e2, e6 = e4 * e2;
    var M = a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * p
      - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * p)
      + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * p)
      - (35 * e6 / 3072) * Math.sin(6 * p));
    var E = k0 * N * (Aa + (1 - T + Cc) * Math.pow(Aa, 3) / 6
      + (5 - 18 * T + T * T + 72 * Cc - 58 * ep2) * Math.pow(Aa, 5) / 120) + 500000;
    var Nn = k0 * (M + N * t * (Aa * Aa / 2 + (5 - T + 9 * Cc + 4 * Cc * Cc) * Math.pow(Aa, 4) / 24
      + (61 - 58 * T + T * T + 600 * Cc - 330 * ep2) * Math.pow(Aa, 6) / 720));
    if (lat < 0) Nn += 10000000;
    var band = "CDEFGHJKLMNPQRSTUVWXX".charAt(Math.max(0, Math.min(20, Math.floor((lat + 80) / 8))));
    return { zone: zone, band: band, south: lat < 0, E: E, N: Nn };
  }
  function fromUTM(zone, south, E, N) {
    var k0 = 0.9996, e2 = F * (2 - F), ep2 = e2 / (1 - e2);
    var x = E - 500000, y = south ? N - 10000000 : N;
    var M = y / k0;
    var mu = M / (A * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 * e2 * e2 / 256));
    var e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
    var p1 = mu + (3 * e1 / 2 - 27 * Math.pow(e1, 3) / 32) * Math.sin(2 * mu)
      + (21 * e1 * e1 / 16 - 55 * Math.pow(e1, 4) / 32) * Math.sin(4 * mu)
      + (151 * Math.pow(e1, 3) / 96) * Math.sin(6 * mu) + (1097 * Math.pow(e1, 4) / 512) * Math.sin(8 * mu);
    var s = Math.sin(p1), c = Math.cos(p1), t = Math.tan(p1);
    var N1 = A / Math.sqrt(1 - e2 * s * s), T1 = t * t, C1 = ep2 * c * c;
    var R1 = A * (1 - e2) / Math.pow(1 - e2 * s * s, 1.5), D = x / (N1 * k0);
    var lat = p1 - (N1 * t / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * Math.pow(D, 4) / 24
      + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * Math.pow(D, 6) / 720);
    var lon = (D - (1 + 2 * T1 + C1) * Math.pow(D, 3) / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * Math.pow(D, 5) / 120) / c;
    return { lat: lat / RAD, lon: ((zone - 1) * 6 - 180 + 3) + lon / RAD };
  }

  function dms(v, pos, neg) {
    var h = v < 0 ? neg : pos; v = Math.abs(v);
    var d = Math.floor(v), mf = (v - d) * 60, m = Math.floor(mf), sec = (mf - m) * 60;
    if (sec >= 59.995) { sec = 0; m++; } if (m >= 60) { m = 0; d++; }
    return d + "°" + String(m).padStart(2, "0") + "'" + sec.toFixed(2).padStart(5, "0") + '"' + h;
  }
  function fmtDec(p) { return p.lat.toFixed(7) + ", " + p.lon.toFixed(7); }
  function fmtDMS(p) { return dms(p.lat, "N", "S") + " " + dms(p.lon, "L", "O"); }
  function fmtUTM(p) {
    var u = toUTM(p.lat, p.lon);
    return u.zone + u.band + " E " + u.E.toFixed(1) + " N " + u.N.toFixed(1);
  }

  // Aceita "-11.7247, -62.3127", "-11,7247 ; -62,3127", 11°43'28.9"S 62°18'45.7"W ou UTM "20L 585340 8704458"
  function parseCoords(txt) {
    if (!txt) return null;
    var s = String(txt).trim().replace(/[\u2212\u2013]/g, "-");
    var um = /^(\d{1,2})\s*([C-HJ-NP-X])?\s*[,;\s]\s*(?:E\s*=?\s*)?(\d{6}(?:[.,]\d+)?)\s*(?:m)?\s*[,;\s]\s*(?:N\s*=?\s*)?(\d{7}(?:[.,]\d+)?)\s*(?:m)?$/i.exec(s);
    if (um) {
      var z = +um[1], band = (um[2] || "L").toUpperCase();
      var r = fromUTM(z, band < "N", parseFloat(um[3].replace(",", ".")), parseFloat(um[4].replace(",", ".")));
      return valid(r) ? r : null;
    }
    var d = /(\d+(?:[.,]\d+)?)\s*[°º]\s*(?:(\d+(?:[.,]\d+)?)\s*['’′]\s*)?(?:(\d+(?:[.,]\d+)?)\s*(?:["”″]|'')\s*)?([NSLEWO])/gi;
    var m, parts = [];
    while ((m = d.exec(s))) {
      var num = function (x) { return x ? parseFloat(x.replace(",", ".")) : 0; };
      var val = num(m[1]) + num(m[2]) / 60 + num(m[3]) / 3600;
      var h = m[4].toUpperCase();
      if (h === "S" || h === "W" || h === "O") val = -val;
      parts.push({ v: val, lat: h === "N" || h === "S" });
    }
    var lat, lon;
    if (parts.length === 2) {
      if (parts[0].lat) { lat = parts[0].v; lon = parts[1].v; } else { lat = parts[1].v; lon = parts[0].v; }
    } else {
      var nums;
      if (/;/.test(s)) nums = s.split(";");
      else if ((s.match(/,/g) || []).length === 1 && /\d,\s/.test(s)) nums = s.split(",");
      else if ((s.match(/,/g) || []).length === 3) { var q = s.split(","); nums = [q[0] + "." + q[1], q[2] + "." + q[3]]; }
      else nums = s.replace(/,(\d)/g, ".$1").split(/[\s,]+/);
      nums = nums.map(function (x) { return parseFloat(String(x).trim().replace(",", ".")); }).filter(function (x) { return !isNaN(x); });
      if (nums.length !== 2) return null;
      lat = nums[0]; lon = nums[1];
    }
    var out = { lat: lat, lon: lon };
    return valid(out) ? out : null;
  }
  function valid(p) { return p && isFinite(p.lat) && isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180; }

  // ---------- Média das leituras do GPS ----------
  // amostras: [{lat, lon, acc, alt}] ; descarta as piores quando há leituras bem melhores.
  function media(amostras) {
    var ok = amostras.filter(function (a) { return valid(a) && a.acc > 0; });
    if (!ok.length) return null;
    var best = Math.min.apply(null, ok.map(function (a) { return a.acc; }));
    var lim = Math.max(best * 1.5, best + 2);
    var use = ok.filter(function (a) { return a.acc <= lim; });
    var sw = 0, la = 0, lo = 0, alS = 0, alW = 0;
    use.forEach(function (a) {
      var w = 1 / (a.acc * a.acc); sw += w; la += a.lat * w; lo += a.lon * w;
      if (a.alt != null && isFinite(a.alt)) { alS += a.alt * w; alW += w; }
    });
    var p = { lat: la / sw, lon: lo / sw };
    var d2 = 0; use.forEach(function (a) { var dd = dist(p, a); d2 += dd * dd; });
    var accs = use.map(function (a) { return a.acc; }).sort(function (x, y) { return x - y; });
    var med = accs[Math.floor(accs.length / 2)];
    return {
      lat: p.lat, lon: p.lon, alt: alW ? alS / alW : null,
      acc: med,                                  // precisão informada pelo aparelho (mediana), sem "melhorar" artificialmente
      disp: use.length > 1 ? Math.sqrt(d2 / use.length) : null, // espalhamento das leituras em metros
      n: use.length, total: ok.length
    };
  }

  // ---------- Rede: vãos, acumulado, total, ângulos ----------
  function rede(obra) {
    var pts = (obra && obra.pontos) || [];
    var byId = {}; pts.forEach(function (p) { byId[p.id] = p; });
    var filhos = {}; pts.forEach(function (p) { if (p.pai && byId[p.pai]) (filhos[p.pai] = filhos[p.pai] || []).push(p.id); });
    var info = {}, total = 0;
    pts.forEach(function (p) {
      var pai = p.pai && byId[p.pai];
      var i = { vao: null, az: null, pai: pai || null };
      if (pai) { var r = inverse(pai.lat, pai.lon, p.lat, p.lon); i.vao = r.s; i.az = r.az1; total += r.s; }
      info[p.id] = i;
    });
    // acumulado a partir do início (raiz), com proteção contra ciclos
    pts.forEach(function (p) {
      var acc = 0, cur = p, seen = {}, guard = 0;
      while (cur && info[cur.id].pai && !seen[cur.id] && guard++ < 10000) { seen[cur.id] = 1; acc += info[cur.id].vao; cur = info[cur.id].pai; }
      info[p.id].acum = acc;
      var f = filhos[p.id] || [];
      info[p.id].filhos = f;
      if (info[p.id].pai && f.length === 1) {
        var d = Math.abs(info[f[0]].az - info[p.id].az) % 360; if (d > 180) d = 360 - d;
        info[p.id].deflexao = d;
      } else info[p.id].deflexao = null;
      info[p.id].derivacao = f.length > 1;
    });
    var maxVao = 0; pts.forEach(function (p) { if (info[p.id].vao > maxVao) maxVao = info[p.id].vao; });
    return { info: info, total: total, maxVao: maxVao, n: pts.length };
  }

  // Contagem para orçamento: postes por tipo, estruturas, equipamentos
  function resumo(obra) {
    var c = { postes: {}, estruturas: {}, equip: {}, tipos: {}, cabos: {} };
    var r = rede(obra);
    function inc(o, k, v) { if (!k) return; o[k] = (o[k] || 0) + (v == null ? 1 : v); }
    (obra.pontos || []).forEach(function (p) {
      inc(c.tipos, p.tipo || "Ponto");
      inc(c.postes, p.poste);
      inc(c.estruturas, p.estrutura);
      var e = p.equip || {};
      if (e.trafo) inc(c.equip, "Transformador" + (e.kva ? " " + e.kva + " kVA" : ""));
      if (e.chave) inc(c.equip, "Chave fusível");
      if (e.pararaios) inc(c.equip, "Para-raios");
      if (e.aterramento) inc(c.equip, "Aterramento");
      if (e.estai) inc(c.equip, "Estai");
      if (e.medicao) inc(c.equip, "Padrão de medição");
      if (r.info[p.id].vao) inc(c.cabos, p.cabo || "Cabo não informado", r.info[p.id].vao);
    });
    return c;
  }

  // ---------- Textos e arquivos para a equipe ----------
  function m(v) { return v == null ? "-" : Math.round(v).toLocaleString("pt-BR") + " m"; }
  function gmaps(p) { return "https://www.google.com/maps/search/?api=1&query=" + p.lat.toFixed(7) + "," + p.lon.toFixed(7); }
  function rotulo(p) { return "P" + p.n; }
  function descr(p) {
    var e = p.equip || {}, x = [];
    if (p.tipo) x.push(p.tipo);
    if (p.poste) x.push("poste " + p.poste);
    if (p.estrutura) x.push("estrutura " + p.estrutura);
    if (e.trafo) x.push("TRAFO" + (e.kva ? " " + e.kva + " kVA" : ""));
    if (e.chave) x.push("chave fusível");
    if (e.pararaios) x.push("para-raios");
    if (e.aterramento) x.push("aterramento");
    if (e.estai) x.push("estai");
    if (e.medicao) x.push("padrão de medição");
    return x.join(", ");
  }
  function cabecalho(obra) {
    var L = [];
    L.push("*" + (obra.cliente || "Obra sem nome") + "*");
    if (obra.local) L.push(obra.local + (obra.municipio ? " - " + obra.municipio : ""));
    else if (obra.municipio) L.push(obra.municipio);
    var s = [obra.servico, obra.kva ? obra.kva + " kVA" : "", obra.rede, obra.tensao].filter(Boolean).join(" · ");
    if (s) L.push(s);
    return L;
  }
  function textoWhats(obra, opt) {
    opt = opt || {};
    var r = rede(obra), L = cabecalho(obra);
    L.push("Extensão total: " + m(r.total) + " · " + r.n + " pontos");
    L.push("");
    (obra.pontos || []).forEach(function (p) {
      var i = r.info[p.id];
      var head = "*" + rotulo(p) + "*" + (i.pai ? " (vão de " + m(i.vao) + " desde " + rotulo(i.pai) + ", acumulado " + m(i.acum) + ")" : " (início)");
      L.push(head);
      var d = descr(p); if (d) L.push(d);
      if (p.cabo && i.pai) L.push("Cabo: " + p.cabo);
      if (p.obs) L.push("Obs.: " + p.obs);
      if (p.feito) L.push("Situação: " + p.feito + (p.feitoT ? " em " + new Date(p.feitoT).toLocaleString("pt-BR") : ""));
      if (opt.utm) L.push("UTM " + fmtUTM(p));
      L.push(gmaps(p));
      L.push("");
    });
    L.push("Coordenadas WGS84/SIRGAS 2000. GPS de celular: erro de alguns metros, conferir no local.");
    return L.join("\n");
  }
  function xml(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  // fotos (opcional): { idDoPonto: ["files/P3_1.jpg", ...] } para KMZ
  function kml(obra, fotos) {
    var r = rede(obra), pts = obra.pontos || [];
    fotos = fotos || {};
    var o = ['<?xml version="1.0" encoding="UTF-8"?>', '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>',
      "<name>" + xml(obra.cliente || "Obra") + "</name>",
      "<description>" + xml(cabecalho(obra).join(" | ").replace(/\*/g, "") + " | Extensão " + m(r.total)) + "</description>",
      '<Style id="pt"><IconStyle><scale>0.9</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style>',
      '<Style id="tr"><IconStyle><scale>1.2</scale><color>ff00a5ff</color><Icon><href>http://maps.google.com/mapfiles/kml/shapes/triangle.png</href></Icon></IconStyle></Style>',
      '<Style id="ln"><LineStyle><color>ff0000ff</color><width>3</width></LineStyle></Style>'];
    pts.forEach(function (p) {
      var i = r.info[p.id];
      var desc = [descr(p), i.pai ? "Vão " + m(i.vao) + " desde " + rotulo(i.pai) + ", acumulado " + m(i.acum) : "Início",
        p.cabo ? "Cabo " + p.cabo : "", p.obs || "", "Precisão GPS ±" + (p.acc ? Math.round(p.acc) + " m" : "?"), "UTM " + fmtUTM(p)].filter(Boolean).join("\n");
      var fl = fotos[p.id] || [], descXml;
      if (fl.length) descXml = "<![CDATA[" + xml(desc).replace(/\n/g, "<br>") + fl.map(function (f) { return '<br><img src="' + xml(f) + '" width="480">'; }).join("") + "]]>";
      else descXml = xml(desc);
      o.push("<Placemark><name>" + rotulo(p) + "</name><styleUrl>#" + ((p.equip && p.equip.trafo) ? "tr" : "pt") + "</styleUrl><description>" + descXml +
        "</description><Point><coordinates>" + p.lon.toFixed(8) + "," + p.lat.toFixed(8) + (p.alt != null ? "," + p.alt.toFixed(1) : "") + "</coordinates></Point></Placemark>");
      if (i.pai) o.push("<Placemark><name>" + rotulo(i.pai) + "-" + rotulo(p) + " " + m(i.vao) + "</name><styleUrl>#ln</styleUrl><LineString><tessellate>1</tessellate><coordinates>" +
        i.pai.lon.toFixed(8) + "," + i.pai.lat.toFixed(8) + " " + p.lon.toFixed(8) + "," + p.lat.toFixed(8) + "</coordinates></LineString></Placemark>");
    });
    o.push("</Document></kml>");
    return o.join("\n");
  }
  function gpx(obra) {
    var r = rede(obra), pts = obra.pontos || [];
    var o = ['<?xml version="1.0" encoding="UTF-8"?>', '<gpx version="1.1" creator="Postes no Mapa - PS" xmlns="http://www.topografix.com/GPX/1/1">',
      "<metadata><name>" + xml(obra.cliente || "Obra") + "</name></metadata>"];
    pts.forEach(function (p) {
      o.push('<wpt lat="' + p.lat.toFixed(8) + '" lon="' + p.lon.toFixed(8) + '">' + (p.alt != null ? "<ele>" + p.alt.toFixed(1) + "</ele>" : "") +
        (p.t ? "<time>" + new Date(p.t).toISOString() + "</time>" : "") + "<name>" + rotulo(p) + "</name><desc>" + xml(descr(p) + (p.obs ? " - " + p.obs : "")) + "</desc></wpt>");
    });
    o.push("<rte><name>" + xml(obra.cliente || "Obra") + "</name>");
    pts.forEach(function (p) { o.push('<rtept lat="' + p.lat.toFixed(8) + '" lon="' + p.lon.toFixed(8) + '"><name>' + rotulo(p) + "</name></rtept>"); });
    o.push("</rte></gpx>");
    return o.join("\n");
  }
  function csvCell(v) { v = v == null ? "" : String(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function csv(obra) {
    var r = rede(obra);
    var head = ["Ponto", "Latitude", "Longitude", "UTM zona", "UTM E", "UTM N", "Altitude (m)", "Precisão (m)", "Ligado a", "Vão (m)", "Acumulado (m)", "Azimute (°)", "Deflexão (°)",
      "Tipo", "Poste", "Estrutura", "Cabo", "Trafo kVA", "Chave", "Para-raios", "Aterramento", "Estai", "Medição", "Obs.", "Google Maps", "Data"];
    var rows = [head.join(";")];
    (obra.pontos || []).forEach(function (p) {
      var i = r.info[p.id], u = toUTM(p.lat, p.lon), e = p.equip || {};
      var dec = function (v, n) { return v == null ? "" : v.toFixed(n).replace(".", ","); };
      rows.push([rotulo(p), dec(p.lat, 7), dec(p.lon, 7), u.zone + u.band, dec(u.E, 2), dec(u.N, 2), dec(p.alt, 1), dec(p.acc, 1),
        i.pai ? rotulo(i.pai) : "", dec(i.vao, 1), dec(i.acum, 1), dec(i.az, 1), dec(i.deflexao, 0),
        p.tipo, p.poste, p.estrutura, p.cabo, e.trafo ? (e.kva || "sim") : "", e.chave ? "sim" : "", e.pararaios ? "sim" : "", e.aterramento ? "sim" : "",
        e.estai ? "sim" : "", e.medicao ? "sim" : "", p.obs, gmaps(p), p.t ? new Date(p.t).toLocaleString("pt-BR") : ""].map(csvCell).join(";"));
    });
    rows.push("");
    rows.push(["Total da rede (m)", dec2(r.total)].join(";"));
    return "\ufeff" + rows.join("\r\n");
    function dec2(v) { return v.toFixed(1).replace(".", ","); }
  }

  // ---------- Link para a equipe (obra dentro do endereço, sem fotos) ----------
  var CAMPOS_OBRA = ["cliente", "local", "municipio", "servico", "kva", "rede", "tensao", "cabo", "obs"];
  function compacta(obra) {
    var o = { v: 1 };
    if (obra.origem || obra.id) o.id = String(obra.origem || obra.id);
    CAMPOS_OBRA.forEach(function (k) { if (obra[k]) o[k] = obra[k]; });
    var idx = {}; (obra.pontos || []).forEach(function (p, k) { idx[p.id] = k; });
    o.p = (obra.pontos || []).map(function (p) {
      var e = p.equip || {}, q = [p.n, +p.lat.toFixed(7), +p.lon.toFixed(7), p.acc != null ? Math.round(p.acc * 10) / 10 : null,
        p.pai != null && idx[p.pai] != null ? idx[p.pai] : -1, p.tipo || "", p.poste || "", p.estrutura || "", p.cabo || "", p.obs || "",
        (e.trafo ? 1 : 0) | (e.chave ? 2 : 0) | (e.pararaios ? 4 : 0) | (e.aterramento ? 8 : 0) | (e.estai ? 16 : 0) | (e.medicao ? 32 : 0), e.kva || "",
        p.alt != null ? Math.round(p.alt) : null, p.feito === "instalado" ? 2 : p.feito === "piquetado" ? 1 : null];
      while (q.length && (q[q.length - 1] === "" || q[q.length - 1] === null)) q.pop();
      return q;
    });
    return o;
  }
  function expande(o, novoId) {
    if (!o || o.v !== 1 || !Array.isArray(o.p)) throw new Error("Link inválido");
    var obra = {}; CAMPOS_OBRA.forEach(function (k) { if (o[k]) obra[k] = String(o[k]); });
    if (o.id && /^[\w-]{4,64}$/.test(String(o.id))) obra.origem = String(o.id);
    var ids = o.p.map(function () { return novoId(); });
    obra.pontos = o.p.map(function (q, k) {
      var b = q[10] || 0;
      var p = { id: ids[k], n: q[0], lat: +q[1], lon: +q[2], acc: q[3] == null ? null : +q[3], pai: q[4] >= 0 && q[4] < ids.length ? ids[q[4]] : null,
        tipo: q[5] || "", poste: q[6] || "", estrutura: q[7] || "", cabo: q[8] || "", obs: q[9] || "",
        equip: { trafo: !!(b & 1), chave: !!(b & 2), pararaios: !!(b & 4), aterramento: !!(b & 8), estai: !!(b & 16), medicao: !!(b & 32), kva: q[11] || "" },
        alt: q[12] == null ? null : +q[12], origem: "link", feito: q[13] === 2 ? "instalado" : q[13] === 1 ? "piquetado" : null };
      if (!valid(p)) throw new Error("Coordenada inválida no link");
      return p;
    });
    return obra;
  }
  function b64url(u8) {
    var s = ""; for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function unb64url(t) {
    t = t.replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "=";
    var s = atob(t), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u;
  }
  async function streamBytes(u8, ts) {
    var r = new Response(new Blob([u8]).stream().pipeThrough(ts));
    return new Uint8Array(await r.arrayBuffer());
  }
  async function codificaLink(obra) {
    var json = new TextEncoder().encode(JSON.stringify(compacta(obra)));
    if (typeof CompressionStream !== "undefined") return "z" + b64url(await streamBytes(json, new CompressionStream("deflate-raw")));
    return "j" + b64url(json);
  }
  async function decodificaLink(code, novoId) {
    var kind = code.charAt(0), u = unb64url(code.slice(1));
    if (kind === "z") u = await streamBytes(u, new DecompressionStream("deflate-raw"));
    else if (kind !== "j") throw new Error("Link inválido");
    return expande(JSON.parse(new TextDecoder().decode(u)), novoId);
  }

  // ---------- ZIP simples (sem compressão), para o KMZ ----------
  var CRC = null;
  function crc32(u8) {
    if (!CRC) { CRC = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
    var x = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) x = CRC[(x ^ u8[i]) & 0xFF] ^ (x >>> 8);
    return (x ^ 0xFFFFFFFF) >>> 0;
  }
  // arquivos: [{ name, data: Uint8Array }] -> Uint8Array do .zip
  function zip(arquivos, quando) {
    var d = quando || new Date();
    var dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    var dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    var enc = new TextEncoder(), loc = [], cen = [], off = 0, size = 0;
    arquivos.forEach(function (f) {
      var nm = enc.encode(f.name), crc = crc32(f.data), n = f.data.length;
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dosT, true); h.setUint16(12, dosD, true); h.setUint32(14, crc, true); h.setUint32(18, n, true); h.setUint32(22, n, true);
      h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
      loc.push(new Uint8Array(h.buffer), nm, f.data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, dosT, true); c.setUint16(14, dosD, true); c.setUint32(16, crc, true); c.setUint32(20, n, true); c.setUint32(24, n, true);
      c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      cen.push(new Uint8Array(c.buffer), nm);
      off += 30 + nm.length + n;
    });
    cen.forEach(function (b) { size += b.length; });
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, arquivos.length, true); e.setUint16(10, arquivos.length, true);
    e.setUint32(12, size, true); e.setUint32(16, off, true);
    var all = loc.concat(cen, [new Uint8Array(e.buffer)]), tot = 0;
    all.forEach(function (b) { tot += b.length; });
    var out = new Uint8Array(tot), pos = 0;
    all.forEach(function (b) { out.set(b, pos); pos += b.length; });
    return out;
  }

  // Resumo do andamento da equipe
  function situacao(obra) {
    var pts = obra.pontos || [], pq = 0, inst = 0, L = [];
    pts.forEach(function (p) { if (p.feito === "instalado") inst++; else if (p.feito === "piquetado") pq++; });
    L.push("*" + (obra.cliente || "Obra") + "* - andamento");
    L.push("Instalados: " + inst + " · Piquetados: " + pq + " · Faltam: " + (pts.length - inst - pq) + " de " + pts.length);
    L.push("");
    pts.forEach(function (p) {
      L.push(rotulo(p) + ": " + (p.feito ? p.feito + (p.feitoT ? " em " + new Date(p.feitoT).toLocaleString("pt-BR") : "") : "pendente"));
    });
    return L.join("\n");
  }

  // Junta a obra recebida com a mesma obra que já está no celular (mesma origem).
  // Pontos casam pelo número (P1, P2...). A marcação da equipe nunca anda para trás.
  var RANK = { piquetado: 1, instalado: 2 };
  function mesclaObra(local, rec) {
    var out = JSON.parse(JSON.stringify(local)), res = { novos: [], movidos: [], removidos: [], alterados: [], mantidas: 0 };
    CAMPOS_OBRA.forEach(function (k) { out[k] = rec[k] || ""; });
    var locN = {}; (local.pontos || []).forEach(function (p) { locN[p.n] = p; });
    var mapaId = {}, recN = {};
    var pts = rec.pontos.map(function (r) {
      recN[r.n] = 1;
      var l = locN[r.n], p;
      if (l) {
        p = JSON.parse(JSON.stringify(l));
        var d = dist(l, r);
        if (d > 0.5) res.movidos.push({ n: r.n, d: d });
        if (descr(l) !== descr(r) || (l.obs || "") !== (r.obs || "") || (l.cabo || "") !== (r.cabo || "")) res.alterados.push(r.n);
        ["lat", "lon", "acc", "alt", "tipo", "poste", "estrutura", "cabo", "obs", "equip"].forEach(function (k) { p[k] = r[k]; });
        var rl = RANK[l.feito] || 0, rr = RANK[r.feito] || 0;
        if (rl >= rr) { if (rl) res.mantidas++; }
        else { p.feito = r.feito; p.feitoT = r.feitoT || p.feitoT || null; }
      } else { p = JSON.parse(JSON.stringify(r)); res.novos.push(r.n); }
      mapaId[r.id] = p.id;
      p._pai = r.pai;
      return p;
    });
    pts.forEach(function (p) { p.pai = p._pai ? (mapaId[p._pai] || null) : null; delete p._pai; });
    (local.pontos || []).forEach(function (l) { if (!recN[l.n]) res.removidos.push(l.n); });
    out.pontos = pts;
    return { obra: out, resumo: res };
  }
  function textoMescla(r) {
    var L = [];
    if (r.novos.length) L.push(r.novos.length + " ponto(s) novo(s): " + r.novos.map(function (n) { return "P" + n; }).join(", "));
    if (r.movidos.length) L.push(r.movidos.length + " ponto(s) mudaram de lugar: " + r.movidos.map(function (x) { return "P" + x.n + " (" + (x.d < 10 ? x.d.toFixed(1).replace(".", ",") : Math.round(x.d)) + " m)"; }).join(", "));
    if (r.alterados.length) L.push("Descrição alterada: " + r.alterados.map(function (n) { return "P" + n; }).join(", "));
    if (r.removidos.length) L.push(r.removidos.length + " ponto(s) tirados: " + r.removidos.map(function (n) { return "P" + n; }).join(", "));
    if (!L.length) L.push("Nada mudou nos pontos.");
    if (r.mantidas) L.push("Marcações da equipe mantidas: " + r.mantidas + ".");
    return L.join("\n");
  }

  var api = {
    mesclaObra: mesclaObra, textoMescla: textoMescla,
    situacao: situacao,
    crc32: crc32, zip: zip,
    inverse: inverse, dist: dist, azimuth: azimuth, haversine: haversine, rumo: rumo,
    toUTM: toUTM, fromUTM: fromUTM, dms: dms, fmtDec: fmtDec, fmtDMS: fmtDMS, fmtUTM: fmtUTM, parseCoords: parseCoords, valid: valid,
    media: media, rede: rede, resumo: resumo, descr: descr, rotulo: rotulo, gmaps: gmaps, metros: m,
    textoWhats: textoWhats, kml: kml, gpx: gpx, csv: csv, compacta: compacta, expande: expande,
    codificaLink: codificaLink, decodificaLink: decodificaLink
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.GEO = api;
})(this);
