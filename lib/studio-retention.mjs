// Creative pacing is a target, not a rigid duration contract.
export const RETENTION_BEATS=[
 ["0–2 s","Gancho inmediato: conflicto, pregunta o situación que detenga el scroll."],
 ["2–5 s","Establecer el conflicto y abrir una pregunta que el público quiera resolver."],
 ["5–10 s","Escalar tensión cómica; cada línea avanza el chiste sin revelar el secreto."],
 ["10–14 s","Remate inesperado, visualmente claro y coherente con lo anterior."],
 ["14–15 s","Reacción expresiva; dejar un breve instante para entender el chiste antes de la risa final."]
];
export const RETENTION_GUIDE=RETENTION_BEATS.map(([time,text])=>time+": "+text).join("\n")+ "\nAdapta estos tiempos a la historia y al audio real; no alargues una historia corta ni cortes diálogos para ajustarla. Inicia sin saludo, presentación ni texto de relleno. Usa contraste emocional, close-ups de quien habla, reacciones del otro y planos abiertos solo cuando aportan información. Oculta las pistas que arruinan el giro sin falsear la posición física. Prioriza cortes limpios y evita zoom artificial, morphing, fundidos que mezclen geometría o repeticiones. Conserva pausas cómicas breves y elimina esperas visuales sin propósito. Efectos sonoros breves solo si justifican una acción visible o enfatizan un remate; no compiten con las voces y no sustituyen el chiste.";
