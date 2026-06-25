import express, { Request, Response } from "express";
import path from "path";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import { PRODUCTS } from "./src/data/products.js"; // Note: Use relative import matching project structure

// Load environment variables
dotenv.config();

// Define a safe function to initialize Gemini API client to prevent crashing on boot
let ai: GoogleGenAI | null = null;
const apiKey = process.env.GEMINI_API_KEY;

if (apiKey && apiKey !== "MY_GEMINI_API_KEY" && apiKey.trim() !== "") {
  try {
    ai = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
    console.log("Gemini API Client successfully initialized.");
  } catch (error) {
    console.error("Failed to initialize Gemini API Client:", error);
  }
} else {
  console.warn("GEMINI_API_KEY is not configured or is using default placeholder. AI Assistant will operate in fallback mode.");
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API: Get products
  app.get("/api/products", (req: Request, res: Response) => {
    res.json(PRODUCTS);
  });

  // API: Gemini Shopping Assistant Chat
  app.post("/api/chat", async (req: Request, res: Response) => {
    const { message, history } = req.body;

    if (!message) {
      res.status(400).json({ error: "Message is required" });
      return;
    }

    // Fallback if Gemini client is not configured
    if (!ai) {
      const fallbackResponse = `مرحباً بك! أنا مساعد التسوق الذكي لمتجرنا. 
      يسعدني جداً تصفحك لمتجرنا الفاخر. حالياً، لم يتم ربط مفتاح إعدادات الذكاء الاصطناعي (GEMINI_API_KEY) بشكل كامل في البيئة السحابية للـ API، ولكن يسعدني إجابتك أن لدينا منتجات رائعة مثل:
      - ${PRODUCTS.map(p => p.name).slice(0, 4).join("\n      - ")}
      وغيرها الكثير! يمكنك إضافتها للسلة وتجربة الشراء التفاعلي الآن بنجاح!`;
      
      res.json({ text: fallbackResponse });
      return;
    }

    try {
      // Build system instruction to educate Gemini on our specific catalog
      const systemInstruction = `أنت "مساعد متجر المنتجات الذكي"، مستشار مبيعات خبير وودود لمتجر إلكتروني راقي ومتميز يعرض منتجات أسلوب حياة وإلكترونيات فاخرة.
      مهمتك الأساسية هي مساعدة الزبائن وإجابتهم عن الأسئلة المتعلقة بمنتجاتنا بشكل احترافي، دقيق، وجذاب باللغة العربية.

      إليك قائمة المنتجات المتوفرة في المتجر وتفاصيلها الكاملة بصيغة JSON:
      ${JSON.stringify(PRODUCTS, null, 2)}

      قواعد هامة لإجاباتك:
      1. أجب دائماً باللغة العربية بأسلوب راقٍ، مهذب، ومرحب بالعميل (مثال: أهلاً بك يا فندم، يسعدني جداً مساعدتك).
      2. استخدم الرموز التعبيرية (Emojis) بشكل لطيف لتعزيز التجربة البصرية للزبون.
      3. إذا سأل الزبون عن منتج معين، اعرض له ميزاته وسعره والمواصفات التي تلائم سؤاله.
      4. كن أميناً: إذا كان المنتج غير متوفر (مثل موزع العطور الذكي الفاخر)، أخبره بأنه غير متوفر حالياً وسيتوفر قريباً، واقترح عليه بديلاً رائعاً.
      5. اقترح منتجات متوافقة أو مكملة عند الاقتضاء (مثال: إذا كان مهتماً بلوحة المفاتيح، اقترح عليه مصباح المكتب لتهيئة بيئة عمل مثالية).
      6. شجع الزبون بلطف على إضافة المنتجات التي تعجبه إلى سلة التسوق المتوفرة في الموقع.
      7. حافظ على إجابات واضحة، منظمة في نقاط، وسهلة القراءة. لا تتحدث عن أكواد برمجية أو هياكل برمجية أو قواعد بيانات إطلاقاً.`;

      // Map incoming history to standard contents format expected by @google/genai
      // format: contents: [{ role: 'user' | 'model', parts: [{ text: string }] }]
      const contents = [];
      
      if (history && Array.isArray(history)) {
        for (const turn of history) {
          contents.push({
            role: turn.role === "user" ? "user" : "model",
            parts: [{ text: turn.text }]
          });
        }
      }
      
      // Add current message
      contents.push({
        role: "user",
        parts: [{ text: message }]
      });

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: contents,
        config: {
          systemInstruction: systemInstruction,
          temperature: 0.7,
        }
      });

      res.json({ text: response.text });
    } catch (error: any) {
      console.error("Gemini Assistant Error:", error);
      res.status(500).json({ 
        error: "حدث خطأ أثناء معالجة طلبك بواسطة الذكاء الاصطناعي",
        details: error.message 
      });
    }
  });

  // Vite integration middleware
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("Vite development middleware mounted.");
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
    console.log("Serving static production assets from:", distPath);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});
