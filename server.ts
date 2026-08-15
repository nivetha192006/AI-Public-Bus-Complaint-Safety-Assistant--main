import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Gemini Client
const getAiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn("GEMINI_API_KEY is missing. Gemini AI features will run with fallback mock responses.");
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
};

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "25mb" }));

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // AI Complaint Processing Route
  app.post("/api/ai/process-complaint", async (req, res) => {
    try {
      const { text, language = "en", busNumber = "", routeNumber = "", busStop = "" } = req.body;
      if (!text) {
        return res.status(400).json({ error: "Text prompt is required" });
      }

      const ai = getAiClient();
      if (!ai) {
        // Mock response if key is absent
        return res.json({
          formattedText: `Official Report: Complaint regarding Bus ${busNumber || "N/A"} on Route ${routeNumber || "N/A"} near ${busStop || "designated stop"}. Passenger reported: ${text}`,
          summary: `Passenger reported issue on route ${routeNumber || "N/A"}: ${text.slice(0, 80)}...`,
          englishText: text,
          tamilText: `பேருந்து ${busNumber || ""} பாதை ${routeNumber || ""} குறித்த புகார்: ${text}`,
          category: "Driver Misconduct",
          categoryConfidence: 0.88,
          severity: "Medium",
          severityReason: "Standard operational issue reported by passenger without immediate physical danger.",
          executiveSummary: "Incident reported regarding public transport service standards requiring review by local depot."
        });
      }

      const prompt = `You are an AI Assistant for the Government Transport Authority (Public Bus Safety & Complaint System).
Analyze the following passenger complaint submitted in ${language === 'ta' ? 'Tamil' : 'English'}:
"${text}"
Context: Bus Number: ${busNumber}, Route Number: ${routeNumber}, Bus Stop: ${busStop}.

Tasks:
1. "formattedText": Rewrite into a formal, polite, highly professional government complaint suitable for transport authority officials. Maintain accuracy of facts.
2. "summary": Provide a 1 to 2 sentence clear executive summary for busy transport admins.
3. "englishText": English translation of the complaint.
4. "tamilText": Tamil (தமிழ்) translation of the complaint.
5. "category": Classify into EXACTLY ONE of these categories:
   ["Rash Driving", "Skipping Bus Stops", "Overcrowding", "Driver Misconduct", "Conductor Misconduct", "Bus Delay", "Ticket Issue", "Cleanliness", "Vehicle Damage", "Passenger Safety", "Road Obstruction", "Accident", "Others"]
6. "categoryConfidence": A float number between 0.50 and 0.99.
7. "severity": Estimate priority level: "Low", "Medium", "High", or "Critical". Critical is for accidents, harassment, physical danger, or severe rash driving.
8. "severityReason": Brief 1-sentence explanation of why this severity level was assigned.
9. "executiveSummary": A concise summary specifically formatted as an official incident brief.

Return strictly JSON.`;

      const response = await ai.models.generateContent({
        model: "gemini-3.6-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              formattedText: { type: Type.STRING },
              summary: { type: Type.STRING },
              englishText: { type: Type.STRING },
              tamilText: { type: Type.STRING },
              category: { type: Type.STRING },
              categoryConfidence: { type: Type.NUMBER },
              severity: { type: Type.STRING },
              severityReason: { type: Type.STRING },
              executiveSummary: { type: Type.STRING },
            },
            required: ["formattedText", "summary", "englishText", "tamilText", "category", "categoryConfidence", "severity", "severityReason", "executiveSummary"]
          }
        }
      });

      const resultText = response.text || "{}";
      const parsed = JSON.parse(resultText);
      res.json(parsed);
    } catch (error: any) {
      console.error("AI complaint processing error:", error);
      res.status(500).json({ error: error.message || "Failed to process complaint with AI" });
    }
  });

  // AI Vision Analysis Route for Media Uploads
  app.post("/api/ai/analyze-media", async (req, res) => {
    try {
      const { imageBase64, mimeType = "image/jpeg" } = req.body;
      if (!imageBase64) {
        return res.status(400).json({ error: "imageBase64 is required" });
      }

      const ai = getAiClient();
      if (!ai) {
        return res.json({
          detectedIssues: ["Overcrowded Aisle", "Unsafe Standing Area"],
          confidence: 0.91,
          summary: "Visual analysis indicates high passenger density exceeding recommended capacity limit."
        });
      }

      // Remove base64 prefix if passed
      const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, "");

      const response = await ai.models.generateContent({
        model: "gemini-3.6-flash",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              }
            },
            {
              text: `Analyze this public bus / transport image or video frame for safety, maintenance, or operational issues.
Identify visible problems such as:
- Overcrowding / Standing near door
- Broken seats or damaged handrails
- Litter, dirty interior, or graffiti
- Reckless driving / Driver holding phone
- Smoke, engine fire, damaged windshield or bumper
- Accident or road obstruction
- Missing emergency hammer or broken door

Return JSON with:
1. "detectedIssues": Array of strings (e.g. ["Overcrowded Aisle", "Broken Seat Handrail"])
2. "confidence": Number between 0.60 and 0.98
3. "summary": A concise 1-2 sentence visual findings description.`
            }
          ]
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedIssues: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              confidence: { type: Type.NUMBER },
              summary: { type: Type.STRING }
            },
            required: ["detectedIssues", "confidence", "summary"]
          }
        }
      });

      const parsed = JSON.parse(response.text || "{}");
      res.json(parsed);
    } catch (error: any) {
      console.error("Vision AI analysis error:", error);
      res.status(500).json({ error: error.message || "Failed to analyze media with AI" });
    }
  });

  // AI Insights Generation Endpoint
  app.post("/api/ai/generate-insights", async (req, res) => {
    try {
      const { complaints = [] } = req.body;
      const ai = getAiClient();

      if (!ai) {
        return res.json({
          insights: [
            {
              title: "High Rash Driving Cluster on Route 21G",
              type: "warning",
              route: "21G",
              description: "4 complaints reported reckless overtaking near Guindy Flyover between 8:30 AM and 10:00 AM.",
              action: "Issue mandatory speed governor check for Depot 3 buses on Route 21G."
            },
            {
              title: "Persistent Stop Skipping at Vadapalani Junction",
              type: "critical",
              route: "570",
              description: "Route 570 express buses frequently skipping non-AC passenger stops during peak evening hours.",
              action: "Deploy field inspector at Vadapalani Signal between 5 PM and 7 PM."
            },
            {
              title: "Cleanliness Rating Improved at Central Depot",
              type: "positive",
              route: "M70",
              description: "Sanitation complaints dropped by 42% after morning washing protocol update.",
              action: "Replicate cleaning workflow across T. Nagar bus terminal."
            }
          ],
          summary: "System analysis highlights 2 critical route bottlenecks requiring immediate field intervention and speed governor checks."
        });
      }

      const prompt = `You are an AI Transport Data Analytics Expert for a State Road Transport Corporation.
Given these recent complaint records:
${JSON.stringify(complaints.slice(0, 15), null, 2)}

Analyze patterns and return JSON containing:
1. "insights": Array of 3 to 5 actionable insights objects:
   - "title": Short punchy headline
   - "type": "critical" | "warning" | "positive" | "info"
   - "route": Affected route number or location
   - "description": Detailed pattern analysis (e.g. repeated skipping, peak hour overcrowding, driver misconduct)
   - "action": Specific recommendation for transport authorities
2. "summary": Executive overview paragraph summarizing public transit safety status.`;

      const response = await ai.models.generateContent({
        model: "gemini-3.6-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              insights: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    type: { type: Type.STRING },
                    route: { type: Type.STRING },
                    description: { type: Type.STRING },
                    action: { type: Type.STRING }
                  },
                  required: ["title", "type", "route", "description", "action"]
                }
              },
              summary: { type: Type.STRING }
            },
            required: ["insights", "summary"]
          }
        }
      });

      const parsed = JSON.parse(response.text || "{}");
      res.json(parsed);
    } catch (error: any) {
      console.error("AI insights error:", error);
      res.status(500).json({ error: error.message || "Failed to generate AI insights" });
    }
  });

  // AI Duplicate Detection Route
  app.post("/api/ai/detect-duplicates", async (req, res) => {
    try {
      const { complaints = [] } = req.body;
      const ai = getAiClient();

      if (!ai || complaints.length < 2) {
        return res.json({
          duplicateGroups: []
        });
      }

      const prompt = `Given this list of bus complaints:
${JSON.stringify(complaints.map((c: any) => ({
  id: c.id,
  ticketNumber: c.ticketNumber,
  routeNumber: c.routeNumber,
  busNumber: c.busNumber,
  category: c.category,
  dateTime: c.dateTime,
  originalText: c.originalText
})), null, 2)}

Find sets of complaints that refer to the EXACT SAME real-world incident (same bus/route, similar time window, same incident category like rash driving or accident or delay).

Return JSON with "duplicateGroups": Array of objects:
- "primaryId": ID of the main complaint
- "duplicateIds": Array of IDs that should be merged
- "similarityScore": Float between 0.80 and 0.99
- "reason": Explanation of why they represent the same incident`;

      const response = await ai.models.generateContent({
        model: "gemini-3.6-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              duplicateGroups: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    primaryId: { type: Type.STRING },
                    duplicateIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                    similarityScore: { type: Type.NUMBER },
                    reason: { type: Type.STRING }
                  },
                  required: ["primaryId", "duplicateIds", "similarityScore", "reason"]
                }
              }
            },
            required: ["duplicateGroups"]
          }
        }
      });

      const parsed = JSON.parse(response.text || "{}");
      res.json(parsed);
    } catch (error: any) {
      console.error("Duplicate detection error:", error);
      res.status(500).json({ error: error.message || "Failed to detect duplicates" });
    }
  });

  // Serve static files in production / Vite middleware in development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
