// Maqueta local. El rendimiento se deriva de las mismas fechas que el ranking.
let playerTab = 0;
let hideAbsences = false;
let adminView = true;
let settled = true;
let loginReady = false;
const playerTabs = ["Partidos", "Pagos", "Cuenta"];

function switchTab(i) {
  playerTab = i;
  document.querySelector("#playerContent").innerHTML = sectionContent();
  document.querySelectorAll(".ptabs button").forEach((el, j) => {
    el.classList.toggle("chosen", i === j);
    el.setAttribute("aria-pressed", String(i === j));
  });
}
function playerPage() {
  const marcio = league.find(row => row.n === current.name) ?? { f: fixtures.map(() => "N"), pts: 0, pj: 0 };
  const full = current.id === 5;
  const counts = (key) => marcio.f.filter((x) => x === key).length;
  const rank = league.indexOf(marcio) + 1;
  return `<div class="playerdemo">
    <div class="row trail"><small><button class="flat" onclick="go(4)">‹ Jugadores</button> / Ficha</small>
      ${btn(adminView ? "Vista de jugador" : "Vista de administrador", "adminView=!adminView;sortKey='name';playerTab=0;render()", "flat")}
    </div>
    <div class="row identity">
      <div class="right"><span class="avatar">${current.name[0]}</span><div><div class="playername"><h1>${current.name}</h1><span class="tag">${current.type}</span></div>
      <div class="fieldrole">Posición: <b>${current.role}</b></div></div></div>
      ${adminView ? btn("Editar", "editDemo()") : ""}
    </div>
    <div class="pgrid ${full ? "" : "sportonly"}">
      <article class="performance">
        <div class="row"><h2>Últimos 5 partidos</h2>${btn("Ranking ›", "go(3)", "flat lime")}</div>
        <div class="metrics">
          <div><small>Ranking</small><strong class="gold">${rank ? "#"+rank : "—"}</strong></div>
          <div><small>Puntos</small><strong>${marcio.pts}</strong></div>
          <div><small>Jugados</small><strong>${marcio.pj}</strong></div>
          <div><small>Racha</small><div class="dots">${marcio.f.map(dot).reverse().join("")}</div></div>
        </div>
        <small>${counts("G")} G · ${counts("E")} E · ${counts("P")} P　/　Más reciente a la izquierda</small>
      </article>
      ${full ? `<article class="balance">
        <div class="row"><h2>Mensualidad</h2><span class="tag ${settled ? "" : "late"}">${settled ? "Al día" : "Pendiente"}</span></div>
        <div class="row amount"><small>Deuda vencida</small><strong class="big ${settled ? "" : "rojo"}">${settled ? "$0" : "$18.000"}</strong></div>
        <div class="row future"><small>Próxima cuota · Enero</small><span>$18.000</span></div>
      </article>` : ""}
    </div>
    ${careerStrip(current.id)}
    <div class="ptabs" aria-label="Secciones de la ficha">${playerTabs
      .slice(0, full ? (adminView ? 3 : 2) : 1)
      .map(
        (t, i) =>
          `<button class="${i === playerTab ? "chosen" : ""}" aria-pressed="${i === playerTab}" onclick="switchTab(${i})">${t}</button>`,
      )
      .join("")}</div>
    <article id="playerContent">${sectionContent()}</article>
  </div>`;
}
function sectionContent() {
  if (playerTab === 1) return paymentsDemo();
  if (playerTab === 2 && adminView)
    return `<div class="row account"><div><h2>Acceso a SIFUP</h2><p>${loginReady ? "Acceso simulado · Jugador" : "Sin acceso creado. La ficha ya está disponible para administración."}</p></div>${btn(loginReady ? "Quitar acceso de prueba" : "Crear acceso", "accessDemo()")}</div>`;
  return `<div class="row nextgame"><div><small>Próximo partido</small><b>Martes 22 dic · 21:00</b></div>${btn("Ver partido ›", "go(1)", "flat lime")}</div>
    <div class="row historytitle">
      <h2>Partidos de 2026</h2>
      <label><input type="checkbox" ${hideAbsences ? "checked" : ""} onchange="filterHistory(this.checked)"> Ocultar ausencias</label>
    </div>
    <div id="gameList">${historyRows()}</div>`;
}

function filterHistory(checked) {
  hideAbsences = checked;
  document.querySelector("#gameList").innerHTML = historyRows();
}

function historyRows() {
  const id = current.id;
  const games = historyFixtures.map((m, i) => {
    const result = outcome(m, id);
    const missed = result === "N";
    if (hideAbsences && missed) return "";
    const team = missed ? "—" : m.a.includes(id) ? "Amarillo" : "Rojo";
    const historical = !fixtures.includes(m);
    return `<a class="past game ${missed ? "missed" : ""} ${historical ? "historical" : ""}" href="#historial-${i}">
      <b>${m.date}</b><span>${dot(result)} ${missed ? "No asistió" : labels[result]}</span>
      <span>${team}</span><b class="gold">${missed ? "0" : "+" + points[result]} ${points[result] === 1 ? "pto" : "pts"}</b><span>›</span>
    </a>`;
  });
  return games.reverse().join("") || "<p>No hay partidos con asistencia.</p>";
}

function paymentsDemo() {
  const months = ["Diciembre", "Noviembre", "Octubre", "Septiembre"];
  return `<h2>Pagos de 2026</h2>
    ${months.map((month, i) => {
      const paidMonth = i > 0 || settled;
      return `<div class="installment">
        <div><b>${month}</b><small>${paidMonth ? "2 " + month.slice(0, 3).toLowerCase() + " · Oficial" : "Cuota vencida"}</small></div>
        <span class="${paidMonth ? "paid" : "rojo"}">${paidMonth ? "✓ Pagada" : "Pendiente"}</span>
        <b>$18.000</b>
      </div>`;
    }).join("")}
    ${adminView ? btn(settled ? "Corregir pago de diciembre" : "Registrar pago de diciembre", "paymentDemo()", "flat lime") : ""}`;
}
function paymentDemo() {
  modal.innerHTML = `<h2 id=ask>${settled ? "Marcar como pendiente" : "Registrar pago"}</h2><p>Marcio · Diciembre 2026 · $18.000</p><p>Solo cambia la maqueta.</p>${cta("Confirmar en la demo", "settled=!settled;modal.close();render()")}${btn("Cancelar", "modal.close()", "flat")}`;
  modal.showModal();
}
function accessDemo() {
  modal.innerHTML = `<h2 id=ask>Acceso de jugador</h2><p>Esta simulación no crea cuentas reales ni envía correos.</p>${cta(loginReady ? "Quitar en la demo" : "Crear en la demo", "loginReady=!loginReady;modal.close();render()")}${btn("Cancelar", "modal.close()", "flat")}`;
  modal.showModal();
}
function editDemo() {
  modal.innerHTML = `<h2 id=ask>Editar posición · ${current.name}</h2><p>Solo para esta maqueta.</p><select aria-label="Posición" id="positionDemo">${["Arquero", "Defensa", "Mediocampista", "Delantero"].map((r) => `<option ${current.role === r ? "selected" : ""}>${r}</option>`).join("")}</select>${cta("Guardar", "current.role=positionDemo.value;modal.close();render()")}${btn("Cancelar", "modal.close()", "flat")}`;
  modal.showModal();
}
// Acciones de esta pantalla invocadas por los controles del HTML.
Object.assign(window, { playerPage, filterHistory, switchTab, paymentDemo, accessDemo, editDemo });
go(4);
