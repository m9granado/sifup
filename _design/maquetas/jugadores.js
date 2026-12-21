// Datos de ejemplo: no se consulta ni modifica el club real.
const positions = ["Arquero", "Defensa", "Mediocampista", "Delantero"];
const directory = pool.map((name, id) => ({
  id, name, role: positions[[0,1,2,3,1,2,3,1,2,0,1,2,3,2,1,3][id]],
  alias: ["Nico", "Tomi", "Diego", "Beto", "Luki", "M9"][id] || "",
  type: id < 3 || id > 11 ? "Galleta" : "Oficial",
}));
let current = directory[5];
let searchName = "", positionFilter = "", groupFilter = "", sortKey = "name";
const normalizeName = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
function career(id) {
  const games = historyFixtures.map(m => ({ date: m.date, result: outcome(m, id) })).filter(g => g.result !== "N");
  const count = (r) => games.filter(g => g.result === r).length;
  const won = count("G"), tied = count("E"), lost = count("P");
  const score = games.length ? (5 * won + 3 * tied + lost) / games.length : 0;
  return { since: games[0]?.date, played: games.length, won, tied, lost, score,
    grade: score ? score.toFixed(1).replace(".", ",") : "—" };
}
function careerStrip(id) {
  const x = career(id);
  if (!x.played) return `<div class="career">Sin partidos registrados</div>`;
  return `<section class="career"><div><h2>Trayectoria</h2><small>Jugador desde el ${x.since} 2026</small></div>
    <div><b>${x.played}</b><small>Partidos</small></div><div><b>${x.won}</b><small>Victorias</small></div>
    <div><b>${x.tied}</b><small>Empates</small></div><div><b>${x.lost}</b><small>Derrotas</small></div>
    <button class="flat" onclick="explainGrade()"><b>${x.grade} / 5</b><small>Nota histórica ⓘ</small></button></section>`;
}
function explainGrade() {
  modal.innerHTML = `<h2 id="ask">Nota histórica</h2><p>Promedio de todos los partidos jugados con resultado: victoria 5, empate 3, derrota 1. Las ausencias no cuentan.</p><p>Es distinta del ranking, que usa solo las últimas cinco fechas del grupo.</p>${btn("Cerrar", "modal.close()")}`;
  modal.showModal();
}
function openPlayer(id) {
  if (!directory[id]) return;
  current = directory[id];
  playerTab = 0;
  hideAbsences = false;
  go(5);
  document.title = current.name + " · SIFUP · Maquetas";
}
function balanceFor(id) {
  if (id === 5) return settled ? 0 : 18000;
  return id < 3 && !paid.has(id) ? 5000 : 0;
}
function directoryPage() {
  const options = (values, chosen) => values.map(v => `<option ${v === chosen ? "selected" : ""}>${v}</option>`).join("");
  return `<section class="directory"><div class="row"><h1>Jugadores</h1>${adminView ? cta("+ Agregar", "addDemoPlayer()") : ""}</div>
    <div class="dirfilters"><input type="search" aria-label="Buscar por nombre o apodo" placeholder="Buscar por nombre o apodo" oninput="searchName=this.value;updateList()">
    <select aria-label="Posición" onchange="positionFilter=this.value;updateList()"><option value="">Toda posición</option>${options(positions,positionFilter)}</select>
    <select aria-label="Tipo de jugador" onchange="groupFilter=this.value;updateList()"><option value="">Todos los tipos</option>${options(["Oficial","Galleta"],groupFilter)}</select></div>
    <div class="row dirinfo"><span id="dirCount" aria-live="polite"></span><select aria-label="Ordenar por" onchange="sortKey=this.value;updateList()">${[["name","Nombre A–Z"],["played","Más partidos"],["score","Mejor nota"],...(adminView ? [["debt","Mayor deuda"]] : [])].map(([k,v]) => `<option value="${k}" ${sortKey===k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
    <article id="dirRows"></article></section>`;
}
function updateList() {
  document.querySelector(".dirfilters input").value = searchName;
  const rows = directory.filter(p => normalizeName(p.name+" "+p.alias).includes(normalizeName(searchName)) && (!positionFilter || p.role===positionFilter) && (!groupFilter || p.type===groupFilter))
    .map(p => ({...p, ...career(p.id), debt:balanceFor(p.id)}))
    .sort((a,b) => (sortKey === "name" ? 0 : b[sortKey]-a[sortKey]) || a.name.localeCompare(b.name,"es"));
  document.querySelector("#dirCount").textContent = `${rows.length} de ${directory.length} jugadores`;
  document.querySelector("#dirRows").innerHTML = rows.length ? `<div class="dirline dirhead"><span>Jugador</span><span>Posición</span><span>Partidos</span><span>Nota histórica</span>${adminView ? "<span>Saldo pendiente</span>" : ""}</div>` + rows.map(p => `<button class="dirline" onclick="openPlayer(${p.id})">
    <span class="dirperson"><span class="num">${p.name[0]}</span><span>${p.name}<small>${p.type}${p.alias ? " · "+p.alias : ""}<span class="mobrole"> · ${p.role}</span></small></span></span>
    <span class="dirrole">${p.role}</span><span class="dirpj">${p.played}</span><span class="dirgrade">${p.grade}</span>
    ${adminView ? `<span class="dirdebt ${p.debt ? "late" : ""}">${p.debt ? fmt(p.debt) : "Al día"}</span>` : "<span></span>"}<span class="dirarrow">›</span></button>`).join("") : `<p>No encontramos jugadores con esos filtros.</p>${btn("Limpiar filtros", "searchName=positionFilter=groupFilter='';render()")}`;
}
function addDemoPlayer() {
  modal.innerHTML = `<h2 id="ask">Nuevo jugador</h2><p>Solo para la maqueta. Usa un nombre ficticio.</p><form id="newDemo"><input placeholder="Nombre" aria-label="Nombre" maxlength="32" required><select aria-label="Posición">${positions.map(x=>`<option>${x}</option>`).join("")}</select><button class="primary">Agregar</button><button type="button" onclick="modal.close()">Cancelar</button></form>`;
  const form = modal.querySelector("form");
  form.onsubmit = (event) => {
    event.preventDefault();
    const name = form.elements[0].value.trim();
    if (!/^[\p{L} .'-]+$/u.test(name) || directory.some(p=>normalizeName(p.name)===normalizeName(name))) {
      modal.querySelector("p").textContent = "Usa un nombre distinto, solo con letras y espacios.";
      return;
    }
    directory.push({id:directory.length,name,role:form.elements[1].value,alias:"",type:"Galleta"});
    searchName=name; positionFilter=groupFilter="";
    modal.close();render();
  };
  modal.showModal();
}

Object.assign(window, { careerStrip, explainGrade, openPlayer, directoryPage, updateList, addDemoPlayer });
