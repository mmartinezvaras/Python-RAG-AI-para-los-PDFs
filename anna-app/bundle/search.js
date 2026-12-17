// Local search over the Statute: BM25 on article sections (apartados), in the browser.
// No AI model, no network: 0 Energy. Also used to pick the passages the AI chat answers from.

const STOPWORDS = new Set(`
a al algo algun alguna algunas alguno algunos ante antes como con contra cual cuales cuando de del desde
donde dos el ella ellas ellos en entre era es esa esas ese eso esos esta estas este esto estos fue ha han
hasta hay la las le les lo los mas me mi mis mucho muy nada ni no nos o os otra otro para pero poco por
porque puede pueden que quien se sea ser si sin sobre son su sus tambien te tengo tiene tienen todo tu un
una unas uno unos y ya yo cuanto cuantos cuantas cual tengo puedo debo hace hacer mas
the a an of to in on for and or is are was be it my me i what how many much does do can when which who
`.split(/\s+/).filter(Boolean));

// Everyday words → the Statute's legal wording (Spanish and English).
const EXPANSIONS = [
  [/\b(ech(ad|ar|an|aron|o)|me han ido|fired|dismiss\w*)\b/i, "despido"],
  [/\b(sin (causa|motivo|razon)|injust\w*|unfair)\b/i, "despido improcedente"],
  [/\b(finiquito)\b/i, "extincion contrato indemnizacion liquidacion"],
  [/\b(severance|compensation)\b/i, "indemnizacion"],
  [/\b(paro|desempleo|unemployment)\b/i, "extincion contrato"],
  [/\b(paternidad|maternidad|paternity|maternity|baja por (hijo|bebe))\b/i, "nacimiento cuidado menor suspension semanas progenitor"],
  [/\b(permiso parental|parental leave)\b/i, "permiso parental cuidado hijo ocho años"],
  [/\b(baja medica|sick( leave)?|enfermedad comun|enfermo)\b/i, "incapacidad temporal suspension"],
  [/\b(boda|casarme|me caso|wedding|marriage|married)\b/i, "matrimonio permiso"],
  [/\b(mudanza|me mudo|moving house|move house)\b/i, "traslado domicilio habitual permiso"],
  [/\b(muere|murio|muerte|fallec\w*|died|death|funeral)\b/i, "fallecimiento permiso"],
  [/\b(horas extra|overtime)\b/i, "horas extraordinarias"],
  [/\b(sueldo|nomina|pay|salary|wage\w*)\b/i, "salario"],
  [/\b(pagas extra\w*|bonus)\b/i, "gratificaciones extraordinarias"],
  [/\b(holiday\w*|vacation\w*|annual leave|paid leave)\b/i, "vacaciones anuales"],
  [/\b(working (hours|week|day)|work(ing)? time|hours)\b/i, "jornada"],
  [/\b(night)\b/i, "nocturno"],
  [/\b(probation\w*|trial period)\b/i, "periodo prueba"],
  [/\b(notice)\b/i, "preaviso"],
  [/\b(contract\w*)\b/i, "contrato"],
  [/\b(teletrabajo|remote|home office)\b/i, "trabajo distancia"],
  [/\b(embarazo|embarazada|pregnan\w*)\b/i, "embarazo riesgo nacimiento"],
  [/\b(lactancia|breastfeeding|nursing)\b/i, "lactante cuidado"],
  [/\b(reducir (la )?jornada|reduccion jornada|part[- ]time|media jornada)\b/i, "reduccion jornada tiempo parcial"],
  [/\b(excedencia|leave of absence|sabbatical)\b/i, "excedencia"],
  [/\b(convenio|collective agreement)\b/i, "convenio colectivo"],
  [/\b(sindicat\w*|union|comite)\b/i, "representantes trabajadores comite empresa delegados"],
  [/\b(huelga|strike)\b/i, "huelga"],
  [/\b(minor\w*|menores|teen\w*|age|edad)\b/i, "menores edad dieciseis años admision trabajo"],
  [/\b(avisar|aviso|antelacion|notify)\b/i, "preaviso antelacion denuncia extincion"],
  [/\b(descanso|rest|break)\b/i, "descanso"],
  [/\b(minimum wage|salario minimo|smi)\b/i, "salario minimo interprofesional"],
  [/\b(sancion\w*|penalt\w*|falta\w*)\b/i, "faltas sanciones"],
  [/\b(reclamar|claim|plazo para)\b/i, "prescripcion caducidad acciones"],
  [/\b(ett|temp agency)\b/i, "empresas trabajo temporal"],
];

export function normalize(text) {
  return String(text).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// Light Spanish stemming: plural and gender endings, so "despidos" finds "despido".
function stem(t) {
  if (t.length > 5 && t.endsWith("es") && !t.endsWith("ses")) return t.slice(0, -2);
  if (t.length > 4 && t.endsWith("s")) return t.slice(0, -1);
  return t;
}

export function tokenize(text) {
  return (normalize(text).match(/[a-z0-9ñ]+/g) || [])
    .filter((t) => !STOPWORDS.has(t) && (t.length > 1 || /\d/.test(t)))
    .map(stem);
}

export function expandQuery(query) {
  const plain = normalize(query);
  const extra = EXPANSIONS.filter(([re]) => re.test(plain)).map(([, words]) => words);
  return extra.length ? `${query} ${extra.join(" ")}` : query;
}

// Every article (and provision) split into apartados: "1. …", "2. …".
export function buildPassages(data) {
  const items = [];
  for (const t of data.titles) for (const c of t.chapters) for (const s of c.sections) for (const a of s.articles) {
    items.push({ ...a, path: [t.label, c.label, s.label].filter(Boolean).join(" · "), titleId: t.id });
  }
  for (const g of data.provisions) for (const p of g.items) items.push({ ...p, path: g.label, titleId: g.id });

  const passages = [];
  for (const item of items) {
    const parts = [];
    for (const line of item.text.split("\n")) {
      const m = line.match(/^(\d+)\.\s/);
      if (m || !parts.length) parts.push({ apartado: m ? m[1] : "", lines: [line] });
      else parts[parts.length - 1].lines.push(line);
    }
    for (const p of parts) {
      passages.push({
        id: `${item.id}${p.apartado ? "." + p.apartado : ""}`,
        itemId: item.id,
        label: `${item.label}${p.apartado ? "." + p.apartado : ""}`,
        title: item.title,
        titleId: item.titleId,
        page: item.page,
        text: p.lines.join("\n"),
      });
    }
  }
  return { items, passages };
}

export class BM25 {
  constructor(docs, k1 = 1.4, b = 0.7) {
    this.k1 = k1; this.b = b;
    this.docs = docs.map((d) => {
      const tf = new Map();
      for (const t of tokenize(d)) tf.set(t, (tf.get(t) || 0) + 1);
      return tf;
    });
    this.lengths = this.docs.map((d) => [...d.values()].reduce((x, y) => x + y, 0));
    this.avg = this.lengths.reduce((x, y) => x + y, 0) / (this.lengths.length || 1);
    const df = new Map();
    for (const d of this.docs) for (const t of d.keys()) df.set(t, (df.get(t) || 0) + 1);
    const n = this.docs.length;
    this.idf = new Map([...df].map(([t, f]) => [t, Math.log(1 + (n - f + 0.5) / (f + 0.5))]));
  }

  scores(query) {
    const terms = [...new Set(tokenize(query))];
    return this.docs.map((doc, i) => {
      let s = 0;
      for (const t of terms) {
        const tf = doc.get(t);
        if (!tf) continue;
        const norm = tf + this.k1 * (1 - this.b + (this.b * this.lengths[i]) / (this.avg || 1));
        s += (this.idf.get(t) * tf * (this.k1 + 1)) / norm;
      }
      return s;
    });
  }
}

export class StatuteSearch {
  constructor(data) {
    const { items, passages } = buildPassages(data);
    this.items = items;
    this.byId = new Map(items.map((i) => [i.id, i]));
    this.passages = passages;
    // The article title counts twice: it says what the article is about in the law's words.
    this.index = new BM25(passages.map((p) => `${p.label} ${p.title} ${p.title} ${p.text}`));
  }

  // Ranked passages. `titleId` restricts to one Título (or a group of provisions).
  search(query, { k = 20, titleId = null } = {}) {
    const q = query.trim();
    if (!q) return [];
    // "artículo 38", "art. 38", "38.2": jump straight to that article.
    const direct = normalize(q).match(/^(?:art(?:iculo|\.)?\s*)?(\d{1,2}(?:\s?bis)?)(?:\.(\d+))?$/);
    // Passages that contain more of the query's terms rank higher. Without everyday-word
    // expansions the user's own words weigh twice; transitional provisions (old rules) rank lower.
    const eq = expandQuery(q);
    const expandedQuery = eq !== q;
    const terms = [...new Set(tokenize(eq))];
    const expanded = this.index.scores(eq);
    const plain = expandedQuery ? null : this.index.scores(q);
    const scores = expanded.map((s, i) => {
      if (!s) return 0;
      const doc = this.index.docs[i];
      const coverage = terms.length ? terms.filter((t) => doc.has(t)).length / terms.length : 0;
      const old = this.passages[i].itemId.startsWith("d-transitoria") ? 0.8 : 1;
      return (s + (plain ? plain[i] : 0)) * (0.6 + 0.4 * coverage) * old;
    });
    let ranked = scores.map((s, i) => [s, i]).filter(([s]) => s > 0);
    if (titleId) ranked = ranked.filter(([, i]) => this.passages[i].titleId === titleId);
    ranked.sort((a, b) => b[0] - a[0]);
    const best = ranked.length ? ranked[0][0] : 1;
    const out = ranked.slice(0, k).map(([s, i]) => ({ ...this.passages[i], score: s / best }));
    if (direct) {
      const id = `art-${direct[1].replace(/\s/g, "")}`;
      const target = this.passages.find((p) => p.itemId === id && (!direct[2] || p.id === `${id}.${direct[2]}`))
        || this.passages.find((p) => p.itemId === id);
      if (target) return [{ ...target, score: 1, exact: true }, ...out.filter((p) => p.id !== target.id)];
    }
    return out;
  }

  // Best passages, at most `perItem` per article, for the AI chat's context.
  top(query, k = 5, perItem = 2) {
    const seen = new Map();
    const out = [];
    for (const p of this.search(query, { k: 60 })) {
      const n = seen.get(p.itemId) || 0;
      if (n >= perItem) continue;
      seen.set(p.itemId, n + 1);
      out.push(p);
      if (out.length >= k) break;
    }
    return out;
  }
}

// Wraps the matched query terms of a (HTML-escaped) snippet in <mark>.
export function highlight(escapedText, query) {
  const terms = [...new Set(tokenize(expandQuery(query)))].filter((t) => t.length > 2);
  if (!terms.length) return escapedText;
  const words = escapedText.split(/(\s+)/);
  return words.map((w) => {
    const t = tokenize(w)[0];
    return t && terms.some((term) => t === term || (t.length > 4 && term.length > 4 && t.slice(0, 5) === term.slice(0, 5)))
      ? `<mark>${w}</mark>` : w;
  }).join("");
}
