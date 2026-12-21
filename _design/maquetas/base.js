let page = 0,
  empty = false,
  team = false,
  filter = 0,
  query = "",
  paid = new Set();
const names = [
  "Nico Ríos",
  "Tomás Vera",
  "Diego Lara",
  "Beto Silva",
  "Lucas Díaz",
  "Marcio",
  "Iván Mora",
  "Juan Paz",
  "Pablo Rey",
  "Luis Soto",
  "Max Vidal",
  "Alex León",
  "Alan Cruz",
  "Javi Rojas",
];
const fmt = (n) => "$" + n.toLocaleString("es-CL"),
  due = () => 3 - paid.size,
  amt = () => fmt(due() * 5000);
const btn = (t, a, c = "") =>
    `<button class="${c}" onclick="${a}">${t}</button>`,
  cta = (t, a) => btn(t, a, "primary"),
  line = (a, b) => `<div class="row line"><div>${a}</div>${b}</div>`,
  person = (i) =>
    `<div class=right><span class=num>${names[i]
      .split(" ")
      .map((x) => x[0])
      .join("")}</span><b>${names[i]}</b></div>`,
  field = `<svg viewBox="0 0 280 280" fill="none" stroke="#abedbb" stroke-width="2"><rect x="6" y="28" width="350" height="220"/><circle cx="181" cy="138" r="48"/><path d="M181 28V248M6 80H65V196H6M6 106H28V170H6"/></svg>`;
function size(m) {
  app.classList.toggle("phone", m);
  desk.classList.toggle("active", !m);
  mob.classList.toggle("active", m);
}
function go(n) {
  page = n;
  render();
  window.scrollTo(0, 0);
}
function render() {
  document.querySelectorAll("nav button").forEach((b, i) => {
    b.classList.toggle("active", [0, 1, 4, 2, 3][i] === (page === 5 ? 4 : page));
    b.setAttribute(
      "aria-current",
      [0, 1, 4, 2, 3][i] === (page === 5 ? 4 : page) ? "page" : "false",
    );
  });
  view.innerHTML =
    [home, match, pay, ranking, directoryPage, playerPage][page]() +
    `<footer>Maqueta local · Ninguna acción modifica SIFUP. ${btn("Reiniciar demo", "location.reload()", "flat")}</footer>`;
  if (page === 4) updateList();
  if (page === 2) rows();
}
function home() {
  return `<div class="row title"><h1>Esta semana</h1>${btn(empty ? "Ver con partido" : "Ver sin partido", "empty=!empty;render()", "flat")}</div><div class=grid><div class=stack><article class=hero>${field}<div class=k>Próximo partido</div>${empty ? `<h2>Sin fecha programada</h2><p>Programa la próxima fecha para abrir la convocatoria.</p>${cta("+ Programar partido", `schedule()`)}` : `<h2>Martes 22 · 21:00</h2><p>Club Sordos　 /　 Fútbol 7</p><div class=row><b>14 de 14 confirmados</b><span class=tag>Completo</span></div><div class=bar><div style="width:100%"></div></div>${cta(team ? "Ver equipos →" : "Armar equipos →", "go(1)")}`}</article><article><h2>Pendientes</h2>${line(`<b>${due() ? due() + " cobros pendientes" : "Todos al día"}</b><small>Partido del 15 de diciembre</small>`, btn(amt() + "　→", "go(2)", "flat gold"))}${line("<b>Próxima fecha</b><small>" + (empty ? "Sin programar" : team ? "Equipos preparados" : "Falta distribuir el plantel") + "</small>", btn(empty ? "Programar" : "Ver partido →", empty ? "schedule()" : "go(1)", "flat lime"))}</article></div><div class=stack><article><div class=k style="color:#facc15">Último resultado</div>${past(fixtures[4], 4)}</article><article><h2>Top 5 <small>Últimos 5 partidos</small></h2>${league
    .slice(0, 5)
    .map((r, i) =>
      line(
        `<div class=right><b class=gold>0${i + 1}</b>${r.n}</div>`,
        `<b>${r.pts} pts</b>`,
      ),
    )
    .join(
      "",
    )}${btn("Ver ranking →", "go(3)", "flat lime")}</article></div></div>`;
}
function schedule() {
  modal.innerHTML =
    "<h2 id=ask>Programar partido</h2><p>Martes 22 de diciembre · 21:00<br>Club Sordos · 7 contra 7</p><p>La demo mostrará una convocatoria completa. No se reserva ninguna cancha.</p>" +
    cta("Usar fecha de ejemplo", "empty=false;modal.close();render()") +
    btn("Cancelar", "modal.close()", "flat");
  modal.showModal();
}
function match() {
  if (empty)
    return `<article><h1>Sin partido programado</h1><p>Elige una fecha para comenzar.</p>${cta("Programar partido", "schedule()")}</article>`;
  return `<div class="row title"><div><div class=k>Partido　 /　 7 contra 7</div><h1>Martes 22 de diciembre</h1><p style="margin-bottom:0">21:00 · Club Sordos</p></div><span class=tag>Convocatoria completa</span></div><div class=grid><div class=stack><article class=hero>${field}<div class=k>${team ? "Equipos preparados" : "Siguiente paso"}</div><h2>${team ? "Verdes vs. Blancos" : "Armar los equipos"}</h2><p>${team ? "Dos equipos de siete. Revisa antes de compartir." : "Los 14 jugadores confirmaron. Ya puedes distribuirlos."}</p>${cta(team ? "Vista previa para WhatsApp" : "Proponer equipos →", team ? "preview()" : "team=true;render()")}${team ? btn("Volver al plantel", "team=false;render()", "flat") : ""}</article><article><h2>${team ? "Distribución en cancha" : "Plantel · 14 de 14"}</h2>${
    team
      ? `<div class=pitch>${[
          [0, 1, 2],
          [3, 4, 5, 6],
          [7, 8, 9, 10],
          [11, 12, 13],
        ]
          .map(
            (r, j) =>
              `<div class=row>${r.map((i) => `<div class="shirt ${j > 1 ? "away" : ""}"><b>${i + 1}</b>${names[i].split(" ")[0]}</div>`).join("")}</div>`,
          )
          .join("")}</div>`
      : names
          .map((n, i) =>
            line(person(i), "<small class=lime>✓ Confirmado</small>"),
          )
          .join("")
  }</article></div><article><h2>Estado del partido</h2>${line("Convocatoria", "<b class=lime>14 / 14</b>")}${line("Equipos", team ? "<b class=lime>Listos</b>" : "<b class=gold>Pendientes</b>")}${line("Resultado", "<small>Por jugar</small>")}${line("Costo de cancha", "<b>$70.000</b>")}${line("Por jugador", "<b>$5.000</b>")}</article></div>`;
}
function preview() {
  modal.innerHTML = `<h2 id=ask>Resumen para el grupo</h2><p>Martes 22 · 21:00 · Club Sordos</p>${["Verdes", "Blancos"].map((t, i) => `<b>${t}</b><p>${names.slice(i * 7, i * 7 + 7).join(", ")}</p>`).join("")}<small>Solo vista previa. No se envía nada.</small>${btn("Cerrar", "modal.close()", "flat")}`;
  modal.showModal();
}
function pay() {
  return `<div class=title><div class=k>Pagos　 /　 Por partido</div><h1>Cobranza</h1><p>Martes 15 de diciembre · 14 jugadores</p></div><div class=stats>${[
    ["Por cobrar", amt(), "gold"],
    ["Registrado", fmt(70000 - due() * 5000), "lime"],
    ["Costo de cancha", "$70.000", ""],
  ]
    .map(
      ([t, n, c]) =>
        `<article><small>${t}</small><div class="big ${c}">${n}</div></article>`,
    )
    .join(
      "",
    )}</div><p class=notice>Importes registrados para este partido. No representan el saldo bancario conciliado.</p><article><div class=tools><h2>Jugadores</h2><input placeholder="Buscar jugador" aria-label="Buscar jugador" id=search oninput="query=this.value;rows()"></div><div class=tabs>${["Pendientes · " + due(), "Pagados · " + (14 - due()), "Todos"].map((t, i) => btn(t, "filter=" + i + ";render()", filter === i ? "active" : "flat")).join("")}</div><div id=list aria-live=polite></div></article>`;
}
function rows() {
  search.value = query;
  list.innerHTML =
    names
      .map((n, i) => {
        let ok = i >= 3 || paid.has(i);
        if (
          !n.toLowerCase().includes(query.toLowerCase()) ||
          (filter !== 2 && ok !== Boolean(filter))
        )
          return "";
        return `<div class="money line">${person(i)}<small class=state>${ok ? "Pagado" : "Pendiente"}</small><b class="${ok ? "lime" : "gold"}">${ok ? "✓ Pagado · " : ""}$5.000</b>${btn(ok ? "Detalle" : "Registrar", "review(" + i + ")")}</div>`;
      })
      .join("") || "<p>No hay jugadores para este filtro.</p>";
}
function review(i) {
  let ok = i >= 3 || paid.has(i);
  modal.innerHTML = `<div class=k>${ok ? "Pago registrado" : "Confirmar pago"}</div><h2 id=ask>${names[i]}</h2><p>Partido del 15 de diciembre</p><div class=big>$5.000</div><p>Simulación local. No mueve dinero ni actualiza producción.</p>${ok ? "" : cta("Confirmar en la demo", "paid.add(" + i + ");modal.close();render()")}${btn(ok ? "Cerrar" : "Cancelar", "modal.close()", "flat")}`;
  modal.showModal();
}

const pool = [...names, "Dani Gil", "Fer Vidal"];
const historyFixtures = [
  ["20 oct", 3, 2, [0, 2, 4, 5, 8, 10, 12], [1, 3, 6, 7, 9, 14, 15]],
  ["27 oct", 4, 5, [0, 2, 4, 6, 8, 10, 12], [1, 3, 5, 7, 9, 14, 15]],
  ["3 nov", 3, 1, [0, 2, 4, 6, 8, 10, 12], [1, 3, 11, 7, 9, 14, 15]],
  ["10 nov", 2, 2, [0, 2, 4, 6, 8, 10, 12], [1, 3, 5, 7, 9, 14, 15]],
  ["17 nov", 4, 2, [0, 2, 4, 6, 8, 10, 12], [1, 3, 5, 7, 9, 14, 15]],
  ["24 nov", 2, 5, [3, 4, 5, 7, 9, 11, 13], [0, 1, 2, 6, 8, 10, 12]],
  ["1 dic", 3, 3, [0, 3, 5, 6, 8, 9, 14], [1, 2, 4, 7, 10, 11, 15]],
  ["8 dic", 2, 4, [1, 4, 14, 7, 9, 11, 12], [0, 2, 3, 6, 8, 10, 13]],
  ["15 dic", 5, 3, [0, 1, 3, 5, 7, 9, 11], [2, 4, 6, 8, 10, 12, 13]],
].map(([date, y, r, a, b]) => ({
  date,
  y,
  r,
  a,
  b,
  label: y === r ? "Empate" : y > r ? "Ganó Amarillo" : "Ganó Rojo",
  color: y === r ? "" : y > r ? "gold" : "rojo",
}));
const points = { G: 4, P: 1, E: 2, N: 0 },
  labels = { G: "Ganó", P: "Perdió", E: "Empató", N: "No jugó" };
// El filtro de asistencia de la ficha nunca modifica la ventana del ranking.
const fixtures = historyFixtures.slice(-5);
function outcome({ y, r, a, b }, id) {
  if (!a.includes(id) && !b.includes(id)) return "N";
  if (y === r) return "E";
  return a.includes(id) === (y > r) ? "G" : "P";
}
const league = pool
  .map((n, i) => {
    const f = fixtures.map((m) => outcome(m, i)),
      pj = f.filter((x) => x !== "N").length;
    return {
      n,
      f,
      pj,
      wr: f.filter((x) => x === "G").length / pj,
      pts: f.reduce((sum, x) => sum + points[x], 0),
    };
  })
  .sort(
    (a, b) =>
      b.pts - a.pts ||
      b.wr - a.wr ||
      b.pj - a.pj ||
      a.n.localeCompare(b.n, "es"),
  );
function past(m, i) {
  return `<a class=past href="#partido-${i}"><span>${m.date}</span><b class="${m.color}">${m.label}</b><span>Ver partido ›</span></a>`;
}
function dot(x, j) {
  let t = (j === undefined ? "" : fixtures[j].date + " · ") + labels[x];
  return `<span class="dot ${x}" role=img aria-label="${t}" title="${t}">${{ G: "✓", P: "×", E: "−", N: "" }[x]}</span>`;
}
function ranking() {
  return `<section class=rankpage><div class="row title rtitle"><div><h1>Ranking</h1><small>Últimos 5 partidos · Al 15 dic</small></div>${btn('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="19" cy="19" r="3"/><path d="M8 11L16 6M8 13L16 18"/></svg>Compartir', "shareRank()")}</div><div class=pod>${league
    .slice(0, 3)
    .map(
      (r, i) =>
        `<button onclick="profile(${i})"><span><small>${i + 1}.º · ${["Oro", "Plata", "Bronce"][i]}</small><b>${r.n}</b></span><strong class="${i ? "" : "gold"}">${r.pts} <small style="display:inline">pts</small></strong></button>`,
    )
    .join(
      "",
    )}</div><div class="row rtools"><h2>Clasificación</h2><input type=search aria-label="Buscar jugador" placeholder="Buscar jugador" oninput="rankRows(this.value)"></div><div class="race h"><span>#</span><span>Jugador</span><span>Pts</span><span>PJ</span><span>G</span><span>E</span><span>P</span><span>Racha</span><span></span></div><div id=board>${rankHTML("")}</div><details class=rules><summary>Cómo leer la racha y los puntos</summary>El resultado más reciente está a la izquierda.<div class=legend>${Object.keys(
    points,
  )
    .map(
      (x) =>
        `<span>${dot(x)} ${labels[x]} · ${points[x]} ${x === "P" ? "pto" : "pts"}</span>`,
    )
    .join("")}</div></details></section>`;
}
function rankHTML(q) {
  let norm = (x) =>
    x
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  return (
    league
      .map((r, i) =>
        norm(r.n).includes(norm(q.trim()))
          ? `<button class=race onclick="profile(${i})"><i>${i + 1}</i><span class=right><span class=num aria-hidden=true>${r.n
              .split(" ")
              .map((w) => w[0])
              .join(
                "",
              )}</span><b>${r.n}</b></span><strong class=gold>${r.pts}</strong><span>${r.pj}</span>${["G", "E", "P"].map((x) => `<span>${r.f.filter((t) => t === x).length}</span>`).join("")}<span class=dots>${r.f.map(dot).reverse().join("")}</span><i>›</i></button>`
          : "",
      )
      .join("") || "<p>Sin coincidencias. Prueba con otro nombre.</p>"
  );
}
function rankRows(q) {
  board.innerHTML = rankHTML(q);
}
function profile(i) {
  let r = league[i];
  modal.innerHTML = `<div class=k>Últimos 5 partidos · ${r.pj} jugados</div><h2 id=ask>${i + 1}.º　${r.n}</h2><p>${r.pts} puntos</p>${r.f
    .map(
      (x, j) =>
        `<a class=past href="#partido-${j}"><span>${fixtures[j].date}</span><span class=right>${dot(x, j)} ${labels[x]}</span><span>+${points[x]}　›</span></a>`,
    )
    .reverse()
    .join(
      "",
    )}${btn("Ver ficha", `modal.close();openPlayer(${pool.indexOf(r.n)})`, "primary")}${btn("Cerrar", "modal.close()", "flat")}`;
  modal.showModal();
}
function showFixture(hash = location.hash) {
  const source = hash.startsWith("#historial-") ? historyFixtures : fixtures;
  const m = source[Number(hash.split("-")[1])];
  if (!m) {
    if (modal.open) modal.close();
    return;
  }
  modal.classList.add("fixture");
  modal.innerHTML = `<div class=k>Partido finalizado · ${m.date} 2026</div><h2 id=ask>${m.label}</h2><div class="row score"><span class=gold>Amarillo</span><b>${m.y} : ${m.r}</b><span class=rojo>Rojo</span></div><div class=pair>${[m.a, m.b].map((ids, j) => `<div><h3 class="${j ? "rojo" : "gold"}">${j ? "Rojo" : "Amarillo"}</h3><ol>${ids.map((i) => `<li>${pool[i]}</li>`).join("")}</ol></div>`).join("")}</div>${btn("Cerrar partido", "modal.close()")}`;
  if (!modal.open) modal.showModal();
  modal.querySelector("button").focus();
}
document.addEventListener("click", (e) => {
  let link = e.target.closest("a.past");
  if (link) {
    e.preventDefault();
    showFixture(link.hash);
  }
});
modal.addEventListener("close", () => modal.classList.remove("fixture"));
const metals = ["#ffda61", "#dae3ef", "#f1a875"],
  tones = ["#362f18", "#25313c", "#38261f"];
function drawRank(cv) {
  cv.width = 1080;
  cv.height = 310 + 84 * league.length;
  const ctx = cv.getContext("2d"),
    muted = "#bbcec8",
    white = "#f8faf9";
  function rect(x, y, w, h, col, r = 0) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  }
  function txt(
    str,
    x,
    y,
    size,
    col = white,
    align = "left",
    bold = 700,
    max = 1050,
  ) {
    ctx.font = `${bold} ${size}px Arial,sans-serif`;
    ctx.fillStyle = col;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(str, x, y, max);
  }
  function mark(x, y, t) {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 19, 0, Math.PI * 2);
    ctx.fillStyle = { G: "#10b981", P: "#cc404a", E: "#40534e", N: "#0d1b18" }[
      t
    ];
    ctx.fill();
    if (t === "N") {
      ctx.strokeStyle = "#8a9b94";
      ctx.stroke();
      return;
    }
    ctx.strokeStyle = t === "G" ? "#06281c" : "white";
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (t === "G") {
      ctx.moveTo(x - 9, y);
      ctx.lineTo(x - 3, y + 6);
      ctx.lineTo(x + 9, y - 7);
    } else if (t === "P") {
      ctx.moveTo(x - 6, y - 6);
      ctx.lineTo(x + 6, y + 6);
      ctx.moveTo(x - 6, y + 6);
      ctx.lineTo(x + 6, y - 6);
    } else {
      ctx.moveTo(x - 7, y);
      ctx.lineTo(x + 7, y);
    }
    ctx.stroke();
  }
  rect(0, 0, 1080, cv.height, "#07100d");
  ctx.drawImage(document.querySelector("nav img"), 36, 25, 176, 104);
  txt("Ranking", 240, 58, 57);
  txt("Últimos 5 partidos", 242, 112, 30, muted, "left", 500);
  txt("15 DIC 2026", 1035, 66, 32, "#a3e635", "right");
  txt("DATOS DE EJEMPLO", 1035, 109, 21, muted, "right");
  for (const [label, x] of [
    ["#", 82],
    ["JUGADOR", 147],
    ["PTS", 548],
    ["PJ", 665],
    ["RACHA", 895],
  ])
    txt(label, x, 180, 27, muted, x === 147 ? "left" : "center");
  league.forEach((r, i) => {
    let y = 244 + i * 84;
    rect(28, y - 38, 1024, 76, tones[i] || "#12221e", 14);
    if (i < 3) rect(28, y - 29, 6, 58, metals[i], 3);
    txt(i + 1, 82, y, 36, metals[i] || muted, "center");
    txt(r.n, 147, y, 39, white, "left", 700, 336);
    txt(r.pts, 548, y, 44, metals[i] || "#ffda61", "center");
    txt(r.pj, 665, y, 34, muted, "center", 500);
    [...r.f].reverse().forEach((t, k) => mark(783 + k * 56, y, t));
  });
  let y = cv.height - 62;
  ["G", "E", "P", "N"].forEach((t, i) => {
    mark(60 + 250 * i, y, t);
    txt(labels[t] + " · " + points[t], 94 + 250 * i, y, 28, muted, "left", 600);
  });
}
let picture,
  canSend = false;
async function shareRank() {
  modal.classList.add("export");
  modal.innerHTML = `<div class=row><h2 id=ask>Imagen del ranking</h2>${btn("Cerrar", "modal.close()", "flat")}</div><canvas aria-label="Clasificación completa de ejemplo con puntos y racha"></canvas><div class=actions></div><small role=status>Preparando imagen…</small>`;
  modal.showModal();
  modal.addEventListener("close", () => modal.classList.remove("export"), {
    once: true,
  });
  let cv = modal.querySelector("canvas"),
    status = modal.querySelector("[role=status]");
  try {
    await document.querySelector("nav img").decode();
    drawRank(cv);
    const blob = await new Promise((resolve) =>
      cv.toBlob(resolve, "image/png"),
    );
    if (!blob) throw Error();
    picture = new File([blob], "SIFUP-ranking-demo.png", { type: "image/png" });
    canSend = !!(navigator.share && navigator.canShare?.({ files: [picture] }));
    modal.querySelector(".actions").innerHTML =
      (canSend ? cta("Compartir imagen", "sendPicture()") : "") +
      btn("Descargar PNG", "downloadPicture()", canSend ? "" : "primary");
    status.textContent = canSend
      ? "Elige WhatsApp en el menú para compartir."
      : "Descarga la imagen y adjúntala en WhatsApp.";
  } catch {
    status.textContent =
      "No se pudo crear la imagen. Cierra y vuelve a intentarlo.";
  }
}
function downloadPicture() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(picture);
  a.download = picture.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function sendPicture() {
  try {
    await navigator.share({ files: [picture] });
  } catch (e) {
    if (e.name !== "AbortError")
      modal.querySelector("[role=status]").textContent =
        "Usa Descargar PNG y adjunta la imagen en WhatsApp.";
  }
}
// Acciones compartidas por la navegación y las plantillas HTML locales.
Object.assign(window, {
  size, go, schedule, preview, review, rankRows, profile, shareRank,
  downloadPicture, sendPicture,
});
