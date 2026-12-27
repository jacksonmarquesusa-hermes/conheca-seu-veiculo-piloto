export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      resposta: "Configure GEMINI_API_KEY na Vercel para ativar a IA ao vivo."
    });
  }

  try {
    const { contexto, pergunta, fotoBase64, modo } = req.body || {};
    const parts = [];

    const promptBase = [
      "Você é o 'Professor de Bolso' do Conheça Seu Veículo.",
      "Responda em português claro, curto, acolhedor e sem jargão de mecânico.",
      "Se for luz vermelha ou emergência grave, oriente parar em local seguro e acionar assistência/emergência.",
      "Contexto do piloto 1-1-1-1: " + JSON.stringify(contexto || {}),
      "Modo: " + (modo || "geral"),
      "Pergunta: " + (pergunta || "Explique esta foto de forma simples e diga o que fazer agora.")
    ].join("\n");

    parts.push({ text: promptBase });

    if (fotoBase64 && typeof fotoBase64 === "string" && fotoBase64.startsWith("data:image/")) {
      const [meta, base64Data] = fotoBase64.split(",");
      const mimeType = meta.match(/data:(.*);base64/)?.[1] || "image/jpeg";
      parts.push({ inline_data: { mime_type: mimeType, data: base64Data } });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);

    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ contents: [{ parts }] })
      }
    );
    clearTimeout(timer);

    const data = await r.json();
    const resposta =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      "Não consegui responder agora. Tente novamente.";

    return res.status(200).json({ resposta });
  } catch (err) {
    return res.status(504).json({
      resposta: "A IA demorou mais que o limite do piloto. Tente com uma foto menor ou em seguida."
    });
  }
}
