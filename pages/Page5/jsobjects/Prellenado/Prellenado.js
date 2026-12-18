export default {
  // ============================================================================
  // Prellenado: trae al Formulario PJ lo que Siniestralidad ya sabe de un IPAT.
  //
  // El mismo JSObject va en CINCO paginas (Formulario, Page2, Page3, Page4 y Page5): en Appsmith un
  // JSObject es de su pagina y no se ve desde otra. Lo que tienen que compartir va en el store, que
  // si es de toda la app:
  //   prellenadoSin     lo que respondio Siniestralidad para el IPAT escrito (o null).
  //   prellenadoUsar    el IPAT cuyos datos el usuario pidio traer con el boton.
  //   prellenadoMarcas  {ipat, campos}: el valor que se puso en cada campo («Pagina.widget»), para
  //                     pintarlo en azul mientras siga siendo ese.
  //
  // Formulario  al escribir en «Expediente» un IPAT completo, en un caso nuevo, pregunta a
  //             Siniestralidad (consulta Sin_prellenado, por un datasource de SOLO LECTURA). Si lo
  //             tiene, un aviso y el boton «Traer datos de Siniestralidad»: fecha y hora de los
  //             hechos y coordenadas.
  // Page2       al entrar, la direccion y la comuna (alCargarPagina, al cargar la pagina).
  // Page3       al entrar, el agente que conoce el caso.
  // Page4       al terminar de escribir el numero de documento (alSalirDocumento): si es el de una
  //             persona del IPAT en Siniestralidad, el resto de sus datos MENOS la vinculacion con el
  //             caso, que es un papel juridico y la decide el usuario.
  // Page5       al terminar de escribir la placa (alSalirPlaca): la clase y el conductor.
  //
  // Solo se llenan campos VACIOS: lo que el usuario ya escribio no se toca. Nada se guarda solo:
  // todo pasa por los botones de siempre («Continuar», «Agregar persona», «Agregar vehiculo»). Lo
  // que se llena queda en azul (marca) hasta que el usuario lo cambie, y un aviso breve lo dice.
  //
  // Ademas, una persona no puede estar dos veces en el mismo caso (duplicada): el numero de
  // documento se marca en rojo y «Agregar persona» y «Actualizar» se apagan.
  //
  // TRADUCCION. Siniestralidad y PJ no escriben igual («5-CASTILLA» / «05- Castilla», «SUR» /
  // «Sur», «Lesionado» / «Victima (Lesionado)»…). Cada valor se traduce contra las OPCIONES VIVAS
  // del desplegable de PJ que lo recibe: si no casa, se deja vacio. Nunca se inventa un valor.
  // Las funciones de traduccion son puras y estan probadas (prellenado_pruebas.mjs).
  // ============================================================================

  ultimoIpat: "",

  // El azul de lo prediligenciado: un anillo alrededor del campo y la etiqueta del mismo color.
  ANILLO: "0px 0px 0px 2px #2F80ED",
  ETIQUETA: "#1F5FBF",

  // ---------- traduccion (pura) ----------

  /** Para comparar: mayusculas, sin tildes ni signos, espacios simples. */
  norm(s) {
    return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase()
      .replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  },

  /** Las opciones de un desplegable, como {label, value}, vengan como vengan. */
  lista(opciones) {
    return (Array.isArray(opciones) ? opciones : []).map((o) =>
      o !== null && typeof o === "object" ? { label: String(o.label ?? o.value ?? ""), value: o.value ?? o.label } : { label: String(o), value: o });
  },

  /** La opcion que dice lo mismo que `valor` (sin mirar tildes ni mayusculas), o null. */
  elegir(valor, opciones) {
    const v = this.norm(valor);
    if (!v) return null;
    const o = this.lista(opciones).find((x) => this.norm(x.value) === v || this.norm(x.label) === v);
    return o ? o.value : null;
  },

  /** La comuna se empareja por su NUMERO: «5-CASTILLA» con «05- Castilla». */
  comuna(numero, opciones) {
    const n = Number(numero);
    if (!Number.isInteger(n) || n <= 0) return null;
    const o = this.lista(opciones).find((x) => {
      const m = String(x.label ?? "").match(/^\s*0*(\d+)/) || String(x.value ?? "").match(/^\s*0*(\d+)/);
      return m && Number(m[1]) === n;
    });
    return o ? o.value : null;
  },

  // Los codigos de via de siniestralidad y como puede llamarlos PJ.
  VIAS: {
    CL: ["CL", "CALLE"], CR: ["CR", "KR", "CARRERA"], DG: ["DG", "DIAGONAL"], TRANSV: ["TRANSV", "TV", "TRANSVERSAL"],
    AV: ["AV", "AVENIDA"], KM: ["KM", "KILOMETRO"], CIRCULAR: ["CIRCULAR", "CQ"], OTRO: ["OTRO"],
  },
  tipoVia(t, opciones) {
    for (const nombre of this.VIAS[this.norm(t)] ?? [t]) {
      const o = this.elegir(nombre, opciones);
      if (o !== null) return o;
    }
    return null;
  },

  /** Tipo de documento: el mismo catalogo, salvo N.N, que en PJ es «Por establecer». */
  tipoDocumento(t, opciones) {
    if (!t) return null;
    if (t === "N.N") return this.elegir("Por establecer", opciones);
    const exacto = this.elegir(t, opciones);
    if (exacto !== null) return exacto;
    // Por el codigo de delante («CC», «TI», «PPT»…), que es lo que no cambia de una lista a otra.
    const codigo = this.norm(String(t).split("-")[0]);
    const o = this.lista(opciones).find((x) => this.norm(String(x.label).split("-")[0]) === codigo);
    return o ? o.value : null;
  },

  /**
   * Un nombre completo partido en nombres y apellidos. Es una HEURISTICA —el usuario de PJ la
   * revisa en pantalla—: dos palabras, una y una; tres, un nombre y dos apellidos; cuatro, dos y
   * dos; mas, los dos primeros son nombres. «DE», «DEL», «LA», «LOS», «SAN»… van pegados a la
   * palabra siguiente: «MARIA DE LOS ANGELES PEREZ GOMEZ» → «MARIA DE LOS ANGELES» y «PEREZ GOMEZ».
   */
  PARTICULAS: ["DE", "DEL", "LA", "LAS", "LOS", "SAN", "Y", "DA", "DI"],
  partirNombre(nombre) {
    const crudas = String(nombre ?? "").trim().toUpperCase().split(/\s+/).filter(Boolean);
    const palabras = [];
    let pegar = [];
    for (const w of crudas) {
      if (this.PARTICULAS.includes(this.norm(w))) { pegar.push(w); continue; }
      palabras.push(pegar.concat(w).join(" "));
      pegar = [];
    }
    if (pegar.length) {
      if (palabras.length) palabras[palabras.length - 1] += " " + pegar.join(" ");
      else palabras.push(pegar.join(" "));
    }
    const n = palabras.length;
    const corte = n <= 3 ? 1 : 2;
    return { nombres: palabras.slice(0, corte).join(" "), apellidos: palabras.slice(corte).join(" ") };
  },

  /**
   * Los datos de una persona de siniestralidad en el vocabulario de PJ. SIN la vinculacion con el
   * caso: es un papel juridico (victima, indiciado…) y lo elige el usuario de PJ.
   */
  persona(p, op) {
    const { nombres, apellidos } = this.partirNombre(p.nombre);
    return {
      tipo_documento: this.tipoDocumento(p.tipo_documento, op.tipo_documento),
      nombres, apellidos,
      nacionalidad: this.elegir(p.nacionalidad, op.nacionalidad),
      // A mediodia: una fecha sola se leeria como medianoche de UTC, que en Medellin es el dia anterior.
      fecha_nacimiento: p.fecha_nacimiento ? p.fecha_nacimiento + "T12:00:00" : null,
      edad: p.edad === null || p.edad === undefined ? null : String(p.edad),
      condicion: this.elegir(p.condicion, op.condicion),
    };
  },

  /** Un vehiculo en el vocabulario de PJ: la clase y, si ya esta en el caso, su conductor. */
  vehiculo(v, op) {
    return {
      clase_vehiculo: this.elegir(v.clase, op.clase_vehiculo),
      persona_relacionada: this.elegir(v.documento_conductor, op.persona_relacionada),
    };
  },

  /**
   * La clave de un documento para compararlo: solo letras y cifras, en mayusculas. Lo que no lleva
   * ninguna cifra no identifica a nadie («Por establecer», «CNI», «NN», «No reporta»…): clave vacia.
   */
  claveDocumento(t) {
    const s = String(t ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
    return /[1-9]/.test(s) ? s : "";
  },

  /** La clave de una placa: sin espacios ni guiones, en mayusculas. */
  clavePlaca(t) {
    return String(t ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  },

  /** «13-09-2026 22:24» desde «2026-09-13T22:24:00-05:00». */
  fechaCorta(iso) {
    const s = String(iso ?? "");
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)
      ? s.slice(8, 10) + "-" + s.slice(5, 7) + "-" + s.slice(0, 4) + " " + s.slice(11, 16) : "sin fecha";
  },

  /** Si dos valores de un campo son el mismo: las fechas, como instante; lo demas, como texto. */
  mismoValor(a, b) {
    const fecha = (x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}T/.test(x) ? Date.parse(x) : NaN;
    const fa = fecha(a), fb = fecha(b);
    if (!Number.isNaN(fa) && !Number.isNaN(fb)) return Math.abs(fa - fb) < 60000;
    if (b instanceof Date) return !Number.isNaN(fa) && Math.abs(fa - b.getTime()) < 60000;
    return String(a ?? "").trim() !== "" && String(a ?? "").trim() === String(b ?? "").trim();
  },

  // ---------- estado ----------

  /**
   * El IPAT del caso en curso. En el paso 1, lo escrito en «Expediente» (caso_pg1 ya no se guarda
   * en cada tecla: ver el arreglo de HandleCaso en parchear.mjs); en los demas pasos, lo que se
   * guardo al continuar. En Page4 y Page5 hay otro campo que se llama «expediente» (el
   * Spoa/Expediente): por eso el paso 1 se reconoce por su boton «Continuar».
   */
  ipat() {
    const enPaso1 = typeof btn_continuar_pg1 !== "undefined" && typeof expediente !== "undefined";
    return String((enPaso1 ? expediente.text : appsmith.store.caso_pg1?.expediente) ?? "").trim().toUpperCase();
  },

  /** Lo de Siniestralidad, solo si es del IPAT en curso. */
  datos() {
    const d = appsmith.store.prellenadoSin;
    if (!d || d.ipat !== this.ipat()) return null;
    return d;
  },

  /**
   * Si el caso todavia no se ha creado. El aviso y los pasos 1 a 3 solo llenan un caso nuevo; las
   * personas y los vehiculos, en cambio, se agregan DESPUES de crearlo, cuando Save_case ya puso
   * el modo en «edicion».
   */
  nuevo() {
    return appsmith.store.modo !== "edicion";
  },

  /** Si el usuario pidio traer los datos de este IPAT, en un caso nuevo. */
  enUso() {
    const d = this.datos();
    return !!d && this.nuevo() && appsmith.store.prellenadoUsar === d.ipat;
  },

  // ---------- marcas: lo prediligenciado, en azul ----------

  /** Apunta que en `campos` («Pagina.widget» → valor) se puso un valor de Siniestralidad. */
  async marcar(campos) {
    if (!Object.keys(campos).length) return;
    const m = appsmith.store.prellenadoMarcas;
    const previas = m && m.ipat === this.ipat() ? m.campos : {};
    await storeValue("prellenadoMarcas", { ipat: this.ipat(), campos: { ...previas, ...campos } }, false);
  },

  /**
   * Si el campo `clave` tiene todavia el valor que se trajo de Siniestralidad. La usan los widgets
   * en su anillo y en el color de su etiqueta: en cuanto el usuario cambia el valor, deja de ser azul.
   */
  marca(clave, actual) {
    const m = appsmith.store.prellenadoMarcas;
    if (!m || !m.campos || m.ipat !== this.ipat() || !(clave in m.campos)) return false;
    return this.mismoValor(m.campos[clave], actual);
  },

  // ---------- Formulario ----------

  /**
   * Lo llama el «Expediente» al cambiar (despues de HandleCaso.actualizarSpoaExpediente). Pregunta
   * una vez por IPAT completo; mientras se escribe, nada.
   */
  async alEscribirIpat() {
    if (appsmith.store.modo === "edicion") return;
    const ipat = String(expediente.text ?? "").trim().toUpperCase();
    // Cambiar el IPAT anula lo que se pidio traer del anterior: los pasos 2 y 3 no se llenan
    // con datos de otro siniestro.
    if (appsmith.store.prellenadoUsar && appsmith.store.prellenadoUsar !== ipat) {
      await this.conservandoFecha(() => storeValue("prellenadoUsar", null, false));
    }
    if (!/^A\d{9}$/.test(ipat)) { this.ultimoIpat = ""; return; }
    if (ipat === this.ultimoIpat) return;
    this.ultimoIpat = ipat;
    let d = null;
    try {
      const filas = await Sin_prellenado.run({ ipat });
      const crudo = Array.isArray(filas) && filas[0] ? filas[0].datos : null;
      d = typeof crudo === "string" ? JSON.parse(crudo) : crudo;
    } catch (err) {
      // Si Siniestralidad no responde, PJ sigue como siempre: sin aviso.
      d = null;
    }
    // Si mientras tanto se escribio otro IPAT, esta respuesta ya no vale.
    if (this.ultimoIpat === ipat) await this.conservandoFecha(() => storeValue("prellenadoSin", d ?? null, false));
  },

  /**
   * Escribe en el store SIN que se pierda la «Fecha y hora de los hechos» (03-12-2026).
   *
   * Visto en el navegador con la app de master: en un navegador limpio, la fecha que el usuario
   * ya habia elegido —o la que acababa de poner «Traer»— volvia a quedar vacia cuando el
   * prellenado escribia su estado: prellenadoSin al reconocer el IPAT, las coordenadas y las
   * marcas al traer. Ese campo toma su valor por defecto de appsmith.store (caso_pg1, buscar…) y
   * Appsmith se lo reaplica en esos momentos. No se pudo atar a una escritura concreta —con las
   * claves ya creadas a veces pasaba y a veces no—, asi que se protege el campo: se apunta la fecha
   * antes de escribir y, si la habia, se repone al terminar. setValue no dispara el evento del
   * campo, asi que reponerla no hace nada mas. Fuera del paso 1 el campo no existe y no se toca.
   */
  async conservandoFecha(escribir) {
    const hay = typeof fecha_hora_hechos !== "undefined";
    const antes = hay ? fecha_hora_hechos.selectedDate : null;
    await escribir();
    if (hay && antes) {
      await this.esperar();
      await fecha_hora_hechos.setValue(antes);
    }
  },

  // Lo que tarda Appsmith en reaplicar el valor por defecto tras escribir en el store. Medido: en
  // menos de 100 ms ya se habia borrado; se deja margen.
  ESPERA_MS: 400,
  esperar() {
    return new Promise((listo) => setTimeout(listo, this.ESPERA_MS));
  },

  /** Si el caso ya esta en PJ (no por el bot de WhatsApp), no hay nada que traer. */
  yaEnPj() {
    return typeof GetKey !== "undefined" && Array.isArray(GetKey.data) && GetKey.data.length > 0
      && GetKey.data[0]?.creado_por !== "bot_whatsapp";
  },

  /**
   * El aviso del paso 1, en HTML (el widget de texto lo pinta): un titulo y una lista con una
   * etiqueta de color por dato y el valor en negrita (09-12-2026, a peticion del usuario).
   *
   * Tiene que caber en los 90 px de alto fijo de sin_aviso, y con la ventana mas estrecha que admite
   * la app el aviso mide unos 390 px de ancho. Son 4 lineas, y el interlineado deja sitio para una
   * quinta si una direccion larga se parte; una sexta se cortaria. Por eso despues de «Traer» solo
   * cambia el titulo, y lo de donde se llena lo demas lo dice el mensaje de «Traer».
   */
  aviso() {
    const d = this.datos();
    if (!d || !this.nuevo() || this.yaEnPj()) return "";
    const np = (d.personas ?? []).length, nv = (d.vehiculos ?? []).length;
    const titulo = this.enUso()
      ? '<div style="font-weight:700;color:#15803D">✓ Datos traídos de Siniestralidad (en azul)</div>'
      : '<div style="font-weight:700;color:#1F5FBF">Este IPAT ya está en Siniestralidad</div>';
    const fecha = this.fechaCorta(d.fecha_hora);
    const gris = (t) => '<span style="color:#6B7280">' + t + "</span>";
    return '<div style="line-height:17px;text-align:left">' + titulo +
      this.filaAviso("Fecha y hora", "#DBEAFE", "#1E40AF", fecha === "sin fecha" ? gris(fecha) : "<b>" + fecha + "</b>") +
      this.filaAviso("Dirección", "#DCFCE7", "#166534", d.direccion ? "<b>" + this.html(d.direccion) + "</b>" : gris("sin dirección")) +
      this.filaAviso("Implicados", "#F3E8FF", "#6B21A8",
        "<b>" + np + (np === 1 ? " persona" : " personas") + "</b> y <b>" + nv + (nv === 1 ? " vehículo" : " vehículos") + "</b>") +
      "</div>";
  },

  /**
   * Una fila del aviso: la etiqueta de color y el valor. La etiqueta lleva width:auto porque el
   * widget de texto estira sus <span> a todo el ancho (visto en el navegador): sin eso, la etiqueta
   * ocupa la linea entera y el valor salta a la siguiente.
   */
  filaAviso(etiqueta, fondo, tinta, valor) {
    return '<div style="margin-top:1px"><span style="display:inline-block;width:auto;min-width:92px;padding:0 6px;' +
      "margin-right:6px;border-radius:4px;background:" + fondo + ";color:" + tinta + ';font-size:12px;font-weight:600;' +
      'line-height:16px;text-align:center">' + etiqueta + "</span>" + valor + "</div>";
  },

  /** Un texto de Siniestralidad dentro del HTML del aviso, sin que pueda meter etiquetas. */
  html(t) {
    return String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  },

  textoBoton() {
    return this.enUso() ? "Traer otra vez" : "Traer datos de Siniestralidad";
  },

  async traer() {
    const d = this.datos();
    if (!d || !this.nuevo()) return;
    const puestos = [];
    const marcas = {};
    // La fecha y hora de los hechos, si no hay ninguna. Directo en el campo, y no por caso_pg1 como
    // la carga PJ al editar: guardar caso_pg1 devuelve sus desplegables (Remitido, Clase
    // accidente…) a su valor por defecto y borraria lo que el usuario ya eligio.
    //
    // Se pone AL FINAL, despues de todo lo que se guarda en el store, y se repone tras una espera
    // (ver conservandoFecha): puesta antes, las coordenadas y las marcas la devolvian a vacia, y en
    // un navegador limpio el primer «Traer» no dejaba fecha (03-12-2026).
    const ponerFecha = !!d.fecha_hora && !fecha_hora_hechos.selectedDate;
    if (ponerFecha) {
      marcas["Formulario.fecha_hora_hechos"] = d.fecha_hora;
      puestos.push("la fecha y hora de los hechos");
    }
    // Las coordenadas, si no hay ningunas: en las cuatro claves que usa el mapa (MapaSync).
    const hayCoordenadas = [appsmith.store.mapLatitud, appsmith.store.manualLatitud].some((x) => x !== undefined && x !== null && x !== "");
    const ponerCoordenadas = d.latitud !== null && d.latitud !== undefined && d.longitud !== null && d.longitud !== undefined && !hayCoordenadas;
    if (ponerCoordenadas) {
      marcas["Page2.latitud"] = String(d.latitud);
      marcas["Page2.longitud"] = String(d.longitud);
      puestos.push("las coordenadas");
    }
    await this.conservandoFecha(async () => {
      await storeValue("prellenadoUsar", d.ipat, false);
      if (ponerCoordenadas) {
        await storeValue("mapLatitud", String(d.latitud));
        await storeValue("mapLongitud", String(d.longitud));
        await storeValue("manualLatitud", String(d.latitud));
        await storeValue("manualLongitud", String(d.longitud));
      }
      await this.marcar(marcas);
    });
    if (ponerFecha) {
      await fecha_hora_hechos.setValue(d.fecha_hora);
      await this.esperar();
      await fecha_hora_hechos.setValue(d.fecha_hora);
    }
    showAlert((puestos.length ? "Se trajeron de Siniestralidad " + puestos.join(" y ") + " (en azul). " : "") +
              "La dirección y el agente se llenan en sus pasos, y cada persona o vehículo al escribir su documento o su placa; " +
              "lo que ya estaba escrito no se toca.", "success");
  },

  // ---------- Page2 y Page3: al cargar la pagina ----------

  /**
   * Llena los campos vacios de la pagina. Si el usuario ya habia pasado por ella (caso_pg2 o
   * caso_pg3 tienen el valor), manda lo suyo, no lo de Siniestralidad; se marca en azul solo lo
   * que vino de Siniestralidad.
   */
  async alCargarPagina() {
    if (!this.enUso()) return;
    const d = this.datos();
    const suyo2 = appsmith.store.caso_pg2 ?? {}, suyo3 = appsmith.store.caso_pg3 ?? {};
    const hay = (x) => x !== null && x !== undefined && String(x).trim() !== "";
    const marcas = {};
    let puestos = 0;
    const texto = async (pagina, nombre, w, propio, sin) => {
      const v = hay(propio) ? propio : sin;
      if (!hay(v) || String(w.text ?? "").trim() !== "") return;
      await w.setValue(String(v));
      if (!hay(propio) || String(propio) === String(sin)) { marcas[pagina + "." + nombre] = String(v); puestos++; }
    };
    const lista = async (pagina, nombre, w, propio, sin) => {
      const v = hay(propio) ? propio : sin;
      if (!hay(v) || hay(w.selectedOptionValue)) return;
      await w.setSelectedOption(v);
      if (!hay(propio) || String(propio) === String(sin)) { marcas[pagina + "." + nombre] = v; puestos++; }
    };
    if (typeof tipo_via_1 !== "undefined") {
      await lista("Page2", "tipo_via_1", tipo_via_1, suyo2.tipo_via_1, this.tipoVia(d.tipo_via_1, tipo_via_1.options));
      await texto("Page2", "numero_via_1", numero_via_1, suyo2.numero_via_1, d.numero_via_1);
      await lista("Page2", "letra_1", letra_1, suyo2.letra_1, this.elegir(d.letra_via_1, letra_1.options));
      await lista("Page2", "cardinalidad_1", cardinalidad_1, suyo2.cardinalidad_1, this.elegir(d.cardinalidad_1, cardinalidad_1.options));
      await texto("Page2", "nombre_via_1", nombre_via_1, suyo2.nombre_via_1, d.nombre_via_1);
      await lista("Page2", "tipo_via_2", tipo_via_2, suyo2.tipo_via_2, this.tipoVia(d.tipo_via_2, tipo_via_2.options));
      await texto("Page2", "numero_via_2", numero_via_2, suyo2.numero_via_2, d.numero_via_2);
      await lista("Page2", "letra_2", letra_2, suyo2.letra_2, this.elegir(d.letra_via_2, letra_2.options));
      await lista("Page2", "cardinalidad_2", cardinalidad_2, suyo2.cardinalidad_2, this.elegir(d.cardinalidad_2, cardinalidad_2.options));
      await texto("Page2", "nombre_via_2", nombre_via_2, suyo2.nombre_via_2, d.nombre_via_2);
      await texto("Page2", "puerta", puerta, suyo2.puerta, d.puerta);
      await lista("Page2", "comuna", comuna, suyo2.comuna, this.comuna(d.comuna_numero, comuna.options));
    }
    if (typeof agente_conoce_caso !== "undefined") {
      await texto("Page3", "agente_conoce_caso", agente_conoce_caso, suyo3.agente_conoce_caso, d.agente);
    }
    await this.marcar(marcas);
    if (puestos) {
      showAlert(puestos === 1
        ? "Se prediligenció 1 campo desde Siniestralidad: está en azul. Revíselo."
        : "Se prediligenciaron " + puestos + " campos desde Siniestralidad: están en azul. Revíselos.", "info");
    }
  },

  // ---------- Page4 y Page5: personas y vehiculos ----------

  /** Las opciones vivas de la pagina en la que se este (las de otra pagina no existen aqui). */
  opciones() {
    const de = (w) => (w && Array.isArray(w.options) ? w.options : []);
    return {
      tipo_documento: typeof tipo_documento !== "undefined" ? de(tipo_documento) : [],
      nacionalidad: typeof nacionalidad !== "undefined" ? de(nacionalidad) : [],
      condicion: typeof condicion !== "undefined" ? de(condicion) : [],
      clase_vehiculo: typeof clase_vehiculo !== "undefined" ? de(clase_vehiculo) : [],
      persona_relacionada: typeof persona_relacionada !== "undefined" ? de(persona_relacionada) : [],
    };
  },

  /**
   * Si `documento` ya es el de otra persona de este caso. Al «Actualizar» una persona se descuenta
   * ella misma (la fila elegida en la tabla). Los que no identifican a nadie nunca se repiten.
   */
  duplicada(documento) {
    const clave = this.claveDocumento(documento);
    if (!clave) return false;
    const guardadas = typeof Load_Persona !== "undefined" && Array.isArray(Load_Persona.data) ? Load_Persona.data : [];
    const editando = typeof value_clean !== "undefined" && value_clean.text === "false" && typeof Tbl_personas !== "undefined"
      ? Tbl_personas.selectedRow?.id_persona : undefined;
    return guardadas.some((p) => this.claveDocumento(p.cedula) === clave && (editando === undefined || p.id_persona !== editando));
  },

  /**
   * Al terminar de escribir el numero de documento: si es el de una persona del IPAT en
   * Siniestralidad, se llenan sus datos vacios menos la vinculacion, y quedan en azul.
   */
  async alSalirDocumento() {
    if (typeof cedula === "undefined") return;
    // Repetida: el campo ya queda en rojo, pero Appsmith solo enseña el motivo con el cursor dentro.
    // Vale para cualquier caso, este o no en Siniestralidad.
    if (this.duplicada(cedula.text)) {
      showAlert("Esta persona ya está en el caso: no se puede agregar dos veces.", "warning");
      return;
    }
    const d = this.datos();
    const clave = this.claveDocumento(cedula.text);
    if (!d || !clave) return;
    const p = (d.personas ?? []).find((x) => this.claveDocumento(x.documento) === clave);
    if (!p) return;
    const v = this.persona(p, this.opciones());
    const hay = (x) => x !== null && x !== undefined && String(x).trim() !== "";
    const marcas = {};
    const texto = async (nombre, w, valor) => {
      if (!hay(valor) || String(w.text ?? "").trim() !== "") return;
      await w.setValue(valor);
      marcas["Page4." + nombre] = valor;
    };
    const lista = async (nombre, w, valor) => {
      if (!hay(valor) || hay(w.selectedOptionValue)) return;
      await w.setSelectedOption(valor);
      marcas["Page4." + nombre] = valor;
    };
    await lista("tipo_documento", tipo_documento, v.tipo_documento);
    await texto("nombres", nombres, v.nombres);
    await texto("apellidos", apellidos, v.apellidos);
    await lista("nacionalidad", nacionalidad, v.nacionalidad);
    // Con la fecha de nacimiento, PJ calcula la edad sola; sin ella, la edad de Siniestralidad.
    if (v.fecha_nacimiento && !fecha_nacimiento.selectedDate) {
      await fecha_nacimiento.setValue(v.fecha_nacimiento);
      marcas["Page4.fecha_nacimiento"] = v.fecha_nacimiento;
    } else if (!v.fecha_nacimiento) {
      await texto("edad", edad, v.edad);
    }
    await lista("condicion", condicion, v.condicion);
    await this.marcar(marcas);
    if (Object.keys(marcas).length) {
      showAlert("Datos de esta persona traídos de Siniestralidad: están en azul. Elija usted el tipo de vinculación con el caso.", "info");
    }
  },

  /** Al terminar de escribir la placa: la clase y el conductor, si ya esta en el caso. */
  async alSalirPlaca() {
    const d = this.datos();
    if (!d || typeof placa === "undefined") return;
    const clave = this.clavePlaca(placa.text);
    if (!clave) return;
    const veh = (d.vehiculos ?? []).find((x) => x.placa && this.clavePlaca(x.placa) === clave);
    if (!veh) return;
    const v = this.vehiculo(veh, this.opciones());
    const marcas = {};
    if (v.clase_vehiculo && !clase_vehiculo.selectedOptionValue) {
      await clase_vehiculo.setSelectedOption(v.clase_vehiculo);
      marcas["Page5.clase_vehiculo"] = v.clase_vehiculo;
    }
    if (v.persona_relacionada && !persona_relacionada.selectedOptionValue) {
      await persona_relacionada.setSelectedOption(v.persona_relacionada);
      marcas["Page5.persona_relacionada"] = v.persona_relacionada;
      // Lo que hace su onOptionChange, que un setSelectedOption no dispara: el nombre y la
      // vinculacion de esa persona salen de su consulta Get_nombre (datos de PJ, no se marcan).
      if (typeof Get_nombre !== "undefined") await Get_nombre.run();
    }
    await this.marcar(marcas);
    if (Object.keys(marcas).length) {
      showAlert("Datos de este vehículo traídos de Siniestralidad: están en azul.", "info");
    }
  },
};
