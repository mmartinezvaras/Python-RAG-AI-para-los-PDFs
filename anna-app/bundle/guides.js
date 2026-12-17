// Step-by-step guides for common situations. Each step can open articles (refs), a tool and
// glossary terms. Progress is saved per user. Content in Spanish, like the law it explains.

export const GUIDES = [
  {
    id: "despido", icon: "⚖️", t: "Me han despedido", en: "I've been dismissed",
    d: "Qué comprobar y qué plazos corren desde el primer día.",
    steps: [
      { t: "Pide la carta de despido y guárdala", d: "El despido se comunica por escrito, con los hechos y la fecha de efectos. Si no hay carta o no explica los hechos, el despido puede ser improcedente.", refs: ["art-55:1", "art-55:4"], terms: ["Carta de despido"] },
      { t: "Identifica qué tipo de despido es", d: "Disciplinario (por un incumplimiento tuyo), objetivo (causas económicas, técnicas, ineptitud…) o colectivo. Cada uno tiene requisitos e indemnización distintos.", refs: ["art-54:1", "art-52", "art-51:1"], terms: ["Despido disciplinario", "Despido objetivo", "Despido colectivo (ERE)"] },
      { t: "Apunta el plazo de 20 días hábiles", d: "Para reclamar contra el despido tienes 20 días hábiles desde el día siguiente al despido. Si se pasa, pierdes la acción. Calcula la fecha límite ahora.", refs: ["art-59:3"], tool: "plazos", terms: ["Caducidad (20 días hábiles)"] },
      { t: "Revisa el finiquito antes de firmar", d: "Comprueba salario pendiente, vacaciones no disfrutadas y pagas extra. Puedes pedir que esté un representante al firmar y firmar como «no conforme» si no estás de acuerdo.", refs: ["art-49:2"], tool: "finiquito", terms: ["Finiquito"] },
      { t: "Calcula la indemnización que podría corresponderte", d: "Despido objetivo: 20 días por año (máx. 12 mensualidades). Improcedente: 33 días por año (máx. 24), o 45 para el tiempo anterior a 2012.", refs: ["art-53:1", "art-56:1"], tool: "severance", terms: ["Despido improcedente", "Regla de los 45 días"] },
      { t: "Comprueba si podría ser nulo", d: "Si el despido es discriminatorio, vulnera derechos fundamentales o llega durante el embarazo, un permiso por nacimiento o una reducción por cuidado, puede ser nulo: readmisión con los salarios dejados de cobrar.", refs: ["art-55:5", "art-55:6"], terms: ["Despido nulo"] },
      { t: "Presenta la papeleta de conciliación", d: "Es el paso previo al juicio y detiene el plazo de 20 días. Si tienes dudas, consulta con un sindicato o un abogado laboralista cuanto antes.", refs: ["art-59:3"], terms: ["Papeleta de conciliación"] },
    ],
  },
  {
    id: "hijo", icon: "👶", t: "Voy a tener un hijo o hija", en: "I'm having a baby",
    d: "Permisos, lactancia, reducción de jornada y excedencia.",
    steps: [
      { t: "Permiso por nacimiento: 19 semanas", d: "Cada progenitor tiene 19 semanas; las 6 primeras, obligatorias e ininterrumpidas tras el parto. En familias monoparentales, 32 semanas. Calcula la fecha de fin.", refs: ["art-48:4"], tool: "leaves", terms: ["Nacimiento y cuidado de menor"] },
      { t: "Protección durante el embarazo", d: "Si tu puesto supone un riesgo y no se puede adaptar, el contrato se suspende. Despedir durante el embarazo o el permiso por nacimiento puede hacer el despido nulo.", refs: ["art-45:1", "art-55:5"], terms: ["Riesgo durante el embarazo o la lactancia", "Despido nulo"] },
      { t: "Vacaciones que coinciden con el permiso", d: "Si las vacaciones coinciden con el permiso por nacimiento, las disfrutas después, aunque haya terminado el año.", refs: ["art-38:3"], terms: ["Vacaciones y baja médica"] },
      { t: "Lactancia: una hora al día hasta los 9 meses", d: "Puedes dividirla en dos fracciones, reducir media hora tu jornada o acumularla en jornadas completas si lo permite el convenio o lo pactas.", refs: ["art-37:4"], tool: "leaves", terms: ["Lactancia"] },
      { t: "Reducción de jornada para cuidar", d: "Hasta que cumpla 12 años puedes reducir entre un octavo y la mitad de tu jornada, con el salario en proporción. Calcula cómo te quedaría.", refs: ["art-37:6"], tool: "reduccion", terms: ["Reducción de jornada por guarda legal"] },
      { t: "Permiso parental y excedencia", d: "Hasta 8 semanas de permiso parental antes de que cumpla 8 años, y hasta 3 años de excedencia con reserva del puesto el primer año.", refs: ["art-48bis:1", "art-46:3"], tool: "excedencia", terms: ["Permiso parental", "Excedencia por cuidado de hijos"] },
      { t: "Pide la adaptación de tu jornada", d: "También puedes solicitar cambios de horario o trabajo a distancia para conciliar.", refs: ["art-34:8"], terms: ["Adaptación de jornada"] },
    ],
  },
  {
    id: "dimitir", icon: "🚪", t: "Quiero dejar mi trabajo", en: "I want to quit",
    d: "Preaviso, finiquito y qué hacer si la empresa incumple.",
    steps: [
      { t: "Revisa el preaviso de tu convenio", d: "El Estatuto no fija días para la dimisión: se aplica el preaviso del convenio o la costumbre del lugar. Si no lo respetas, el convenio puede permitir descontar esos días del finiquito.", refs: ["art-49:1"], tool: "notice", terms: ["Dimisión (baja voluntaria)"] },
      { t: "Comunícalo por escrito", d: "Entrega la baja voluntaria por escrito y quédate una copia firmada con la fecha de entrega.", refs: ["art-49:1"] },
      { t: "Mira si sigues en periodo de prueba", d: "Durante el periodo de prueba puedes irte sin preaviso.", refs: ["art-14:1"], tool: "trial", terms: ["Periodo de prueba"] },
      { t: "Revisa pactos de permanencia o no competencia", d: "Si firmaste un pacto de permanencia por una formación pagada por la empresa, irte antes puede tener consecuencias económicas.", refs: ["art-21:4", "art-21:2"], terms: ["Pacto de permanencia", "Pacto de no competencia"] },
      { t: "Calcula tu finiquito", d: "Al irte te corresponden el salario pendiente, las vacaciones no disfrutadas y la parte de pagas extra. La dimisión no da indemnización.", refs: ["art-49:2"], tool: "finiquito", terms: ["Finiquito"] },
      { t: "Si te vas por culpa de la empresa", d: "Si no te pagan, se retrasan de forma continuada o te cambian las condiciones sin respetar la ley, puedes pedir al juzgado la extinción con la indemnización del despido improcedente. Asesórate antes de dejar de ir a trabajar.", refs: ["art-50:1", "art-50:2"], tool: "severance", terms: ["Extinción por incumplimiento de la empresa"] },
    ],
  },
  {
    id: "cambios", icon: "🔀", t: "Me cambian las condiciones o me trasladan", en: "My conditions are being changed",
    d: "Modificaciones sustanciales, traslados y cambio de funciones.",
    steps: [
      { t: "Identifica qué cambia", d: "Jornada, horario, turnos, salario, sistema de trabajo o funciones fuera de tu grupo son modificaciones sustanciales. Un cambio de centro que obliga a mudarte es un traslado.", refs: ["art-41:1", "art-40:1"], terms: ["Modificación sustancial de condiciones", "Traslado (movilidad geográfica)"] },
      { t: "Comprueba el aviso y la causa", d: "Modificación individual: 15 días de aviso. Traslado: 30 días. En ambos casos, la empresa debe tener razones económicas, técnicas, organizativas o de producción.", refs: ["art-41:3", "art-40:1"], terms: ["Causas económicas, técnicas, organizativas o de producción"] },
      { t: "Valora irte con indemnización", d: "Si la modificación te perjudica puedes extinguir el contrato con 20 días por año (máx. 9 meses). En un traslado, 20 días por año (máx. 12 mensualidades).", refs: ["art-41:3", "art-40:1"], tool: "severance" },
      { t: "O impúgnalo en 20 días hábiles", d: "Si te quedas pero no estás de acuerdo, puedes impugnar la decisión en 20 días hábiles desde que te la notifican.", refs: ["art-59:4"], tool: "plazos", terms: ["Caducidad (20 días hábiles)"] },
      { t: "Si te cambian de funciones", d: "Fuera de tu grupo profesional solo por razones técnicas u organizativas y el tiempo imprescindible. Con funciones superiores más de 6 meses en un año puedes reclamar el ascenso.", refs: ["art-39:2"], terms: ["Movilidad funcional"] },
    ],
  },
  {
    id: "empiezo", icon: "📝", t: "Empiezo en un trabajo nuevo", en: "I'm starting a new job",
    d: "Qué revisar en el contrato y en tus primeros días.",
    steps: [
      { t: "Pide el contrato por escrito", d: "Los temporales de más de 4 semanas, los parciales, fijos-discontinuos y formativos deben ir por escrito. Si falta, se presume indefinido y a jornada completa.", refs: ["art-8:2"], terms: ["Forma del contrato"] },
      { t: "Comprueba el tipo de contrato", d: "Lo normal es el indefinido. Si es temporal, debe indicar la causa concreta: circunstancias de la producción o sustitución.", refs: ["art-15:1"], terms: ["Contrato indefinido", "Contrato temporal (de duración determinada)"] },
      { t: "Revisa el periodo de prueba", d: "Debe pactarse por escrito y no pasar de los límites del convenio o del Estatuto.", refs: ["art-14:1"], tool: "trial", terms: ["Periodo de prueba"] },
      { t: "Localiza tu convenio colectivo", d: "Fija salario, jornada, vacaciones y muchas mejoras sobre los mínimos del Estatuto.", refs: ["art-82:3"], terms: ["Convenio colectivo"] },
      { t: "Revisa jornada y descansos", d: "Máximo 40 horas semanales de promedio, 9 ordinarias al día y 12 de descanso entre jornadas. La empresa debe registrar tu horario.", refs: ["art-34:1", "art-34:3", "art-34:9"], tool: "jornada", terms: ["Jornada ordinaria", "Registro de jornada"] },
      { t: "Revisa tu primera nómina", d: "El pago es como mucho mensual, documentado en el recibo de salarios, con dos pagas extra al año o prorrateadas.", refs: ["art-29:1", "art-31"], terms: ["Nómina (recibo de salarios)", "Pagas extraordinarias"] },
    ],
  },
  {
    id: "impago", icon: "💸", t: "No me pagan o me pagan tarde", en: "I'm not being paid",
    d: "Intereses, plazos y la opción de irte con indemnización.",
    steps: [
      { t: "Reúne nóminas y extractos", d: "Guarda las nóminas y los justificantes de lo que has cobrado y cuándo. El salario se paga puntualmente y como mucho cada mes.", refs: ["art-29:1"], terms: ["Nómina (recibo de salarios)"] },
      { t: "Reclama los intereses de demora", d: "Lo que se te debe genera un interés del 10 %.", refs: ["art-29:3"], terms: ["Interés por mora"] },
      { t: "No dejes pasar un año", d: "Las cantidades se pueden reclamar durante un año desde que debieron pagarse. Calcula hasta cuándo puedes reclamar cada mes.", refs: ["art-59:2"], tool: "plazos", terms: ["Prescripción (1 año)"] },
      { t: "Valora extinguir el contrato", d: "Retrasos de más de 15 días que se repiten durante seis meses, o tres mensualidades sin pagar en un año, permiten pedir la extinción con indemnización de despido improcedente.", refs: ["art-50:1", "art-50:2"], tool: "severance", terms: ["Extinción por incumplimiento de la empresa"] },
      { t: "Si la empresa es insolvente", d: "Tus últimos 30 días de salario tienen preferencia de cobro, y el FOGASA paga salarios e indemnizaciones pendientes con ciertos límites.", refs: ["art-32:1", "art-33:1"], terms: ["Garantías del salario", "FOGASA (Fondo de Garantía Salarial)"] },
    ],
  },
  {
    id: "sancion", icon: "📄", t: "Me han sancionado", en: "I've been sanctioned",
    d: "Requisitos de la sanción, plazos y cómo impugnarla.",
    steps: [
      { t: "Comprueba que sea por escrito", d: "Las sanciones por faltas graves y muy graves deben comunicarse por escrito, con la fecha y los hechos.", refs: ["art-58:2"], terms: ["Faltas y sanciones"] },
      { t: "Revisa que la sanción esté permitida", d: "Debe seguir la graduación del convenio. Nunca pueden quitarte vacaciones o descansos ni multarte sobre el sueldo.", refs: ["art-58:1", "art-58:3"] },
      { t: "Mira si la falta había prescrito", d: "La empresa tiene 10, 20 o 60 días desde que conoce la falta (leve, grave, muy grave), y nunca más de 6 meses desde que ocurrió.", refs: ["art-60:2"], tool: "plazos", terms: ["Prescripción de las faltas"] },
      { t: "Impúgnala si no estás de acuerdo", d: "Las sanciones siempre se pueden revisar ante el juzgado de lo social. Si eres representante de los trabajadores, la empresa debe abrir un expediente contradictorio.", refs: ["art-58:2", "art-55:1"] },
    ],
  },
  {
    id: "cuidar", icon: "🤝", t: "Tengo que cuidar de un familiar", en: "I need to care for a relative",
    d: "Permisos, reducción de jornada y excedencia por cuidado.",
    steps: [
      { t: "Permiso de 5 días", d: "Por accidente o enfermedad grave, hospitalización o intervención con reposo de tu pareja, familiares hasta segundo grado o quien conviva contigo.", refs: ["art-37:3"], tool: "leaves", terms: ["Permiso por enfermedad o accidente de un familiar"] },
      { t: "Ausencias urgentes", d: "Si una enfermedad o accidente requiere tu presencia inmediata, puedes ausentarte; se pagan las horas equivalentes a 4 días al año.", refs: ["art-37:9"], tool: "leaves", terms: ["Fuerza mayor familiar"] },
      { t: "Reduce tu jornada", d: "Si la persona no puede valerse por sí misma ni trabaja, puedes reducir entre un octavo y la mitad de la jornada, con el salario en proporción.", refs: ["art-37:6"], tool: "reduccion", terms: ["Reducción de jornada por guarda legal"] },
      { t: "Adapta tu horario", d: "Puedes pedir cambiar la distribución de tu jornada o trabajar a distancia para conciliar.", refs: ["art-34:8"], terms: ["Adaptación de jornada"] },
      { t: "Excedencia de hasta 2 años", d: "Con reserva de tu puesto durante el primer año y contando como antigüedad.", refs: ["art-46:3"], tool: "excedencia", terms: ["Excedencia por cuidado de familiares"] },
    ],
  },
];
