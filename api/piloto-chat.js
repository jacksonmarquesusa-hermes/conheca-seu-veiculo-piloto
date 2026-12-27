export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido" });
  }

  const { contexto, pergunta, fotoBase64, modo } = req.body || {};
  const perguntaLimpa = (pergunta || "").trim() || "Explique esta foto de forma simples e diga o que fazer agora.";

  const respostaFallback = (motivo) =>
    `Modo rápido ativo (${motivo}): para "${perguntaLimpa}", verifique a segurança imediata do veículo. Se houver luz vermelha acesa, pare em local seguro e acione o SOS 24h. Se for dúvida de revisão ou garantia, confirme com a Concessionária Piloto.`;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(200).json({
      resposta: respostaFallback("GEMINI_API_KEY não configurada na Vercel"),
      modo: "fallback"
    });
  }

  const parts = [];
  const promptBase = [
    "Você é o 'Professor de Bolso' do Conheça Seu Veículo.",
    "Responda em português claro, direto, curto (máx. 4 linhas), acolhedor e sem jargão de mecânico.",
    "Se for luz vermelha ou emergência grave, oriente parar em local seguro e acionar assistência/emergência.",
    "Contexto 1-1-1-1: " + JSON.stringify({
      cliente: contexto?.cliente || "Marina",
      veiculo: contexto?.veiculo || "SUV Exemplo 1.0 Turbo",
      modo: modo || "geral"
    }),
    "Pergunta: " + perguntaLimpa
  ].join("\n");

  parts.push({ text: promptBase });

  if (fotoBase64 && typeof fotoBase64 === "string" && fotoBase64.startsWith("data:image/")) {
    const [meta, base64Data] = fotoBase64.split(",");
    const mimeType = meta.match(/data:(.*);base64/)?.[1] || "image/jpeg";
    if (base64Data && base64Data.length < 2_500_000) {
      parts.push({ inline_data: { mime_type: mimeType, data: base64Data } });
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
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

    if (!r.ok) {
      return res.status(200).json({
        resposta: respostaFallback(`status ${r.status}`),
        modo: "fallback"
      });
    }

    const data = await r.json();
    const texto = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p?.text || "")
      .join("")
      .trim();

    return res.status(200).json({
      resposta: texto || respostaFallback("resposta vazia"),
      modo: texto ? "gemini" : "fallback"
    });
  } catch (err) {
    const motivo = err?.name === "AbortError" ? "tempo limite de 12s" : "instabilidade de rede";
    return res.status(200).json({
      resposta: respostaFallback(motivo),
      modo: "fallback"
    });
  } finally {
    clearTimeout(timer);
  }
}
