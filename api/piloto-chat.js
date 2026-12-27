export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido" });
  }

  const { contexto, pergunta, fotoBase64, modo } = req.body || {};
  const perguntaLimpa =
    (pergunta || "").trim() ||
    (fotoBase64
      ? "Explique esta foto do veículo de forma simples e diga o que fazer agora."
      : "Ajude com esta dúvida sobre o veículo.");

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();

  const fallbackInteligente = (motivo) => {
    const q = perguntaLimpa.toLowerCase();
    if (fotoBase64) {
      return `Contingência (${motivo}): recebi a foto para análise. Se houver luz vermelha acesa no painel ou vazamento visível, encoste em local seguro e acione o SOS 24h; se for luz amarela, evite viagens longas e agende verificação na oficina.`;
    }
    if (q.includes("óleo") || q.includes("oleo") || q.includes("luz") || q.includes("painel")) {
      return `Contingência (${motivo}): luz de óleo ou alerta no painel pede atenção imediata. Se for vermelha, desligue o motor em local seguro e chame o Guincho/SOS 24h; se for amarela, confira nível/manual e fale com a recepção técnica.`;
    }
    if (q.includes("pneu")) {
      return `Contingência (${motivo}): rodar com pneu baixo danifica a lateral e a roda. Se estiver murcho, use o estepe em local seguro ou acione Troca de Pneu no SOS 24h.`;
    }
    if (q.includes("revis")) {
      return `Contingência (${motivo}): a 1ª revisão é em 10.000 km (ou prazo em dias). Leve o manual, documento do carro e confirme o horário na aba Revisões.`;
    }
    return `Contingência (${motivo}): para "${perguntaLimpa}", priorize a segurança imediata e, se precisar de apoio presencial, acione o SOS 24h ou confirme com a Concessionária Piloto.`;
  };

  if (!apiKey) {
    return res.status(200).json({
      resposta: fallbackInteligente("sem GEMINI_API_KEY"),
      modo: "fallback"
    });
  }

  const parts = [
    {
      text: [
        "Você é o 'Professor de Bolso' do Conheça Seu Veículo.",
        "Responda em português claro, direto, curto (máx. 4 linhas), acolhedor e sem jargão de mecânico.",
        "Se for luz vermelha ou emergência grave, oriente parar em local seguro e acionar o SOS 24h.",
        "Contexto 1-1-1-1: " +
          JSON.stringify({
            cliente: contexto?.cliente || "Marina",
            veiculo: contexto?.veiculo || "SUV Exemplo 1.0 Turbo",
            modo: modo || "geral"
          }),
        "Pergunta: " + perguntaLimpa
      ].join("\n")
    }
  ];

  if (fotoBase64 && typeof fotoBase64 === "string" && fotoBase64.startsWith("data:image/")) {
    const [meta, base64Data] = fotoBase64.split(",");
    const mimeType = meta.match(/data:(.*);base64/)?.[1] || "image/jpeg";
    if (base64Data && base64Data.length < 2_500_000) {
      parts.push({ inline_data: { mime_type: mimeType, data: base64Data } });
    }
  }

  const modelos = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"];
  let ultimoStatus = "erro";

  for (const modelo of modelos) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);

    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { temperature: 0.35, maxOutputTokens: 280 }
          })
        }
      );

      ultimoStatus = `status ${r.status} (${modelo})`;
      if (!r.ok) {
        continue;
      }

      const data = await r.json();
      const texto = data?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || "")
        .join("")
        .trim();

      if (texto) {
        return res.status(200).json({
          resposta: texto,
          modo: "gemini",
          modelo
        });
      }
    } catch (err) {
      ultimoStatus = err?.name === "AbortError" ? `timeout (${modelo})` : `rede (${modelo})`;
    } finally {
      clearTimeout(timer);
    }
  }

  return res.status(200).json({
    resposta: fallbackInteligente(ultimoStatus),
    modo: "fallback"
  });
}
