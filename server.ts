import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

interface NurseCandidate {
  id: string;
  displayName: string;
  city: string;
  serviceArea: string;
  specialities: string[];
  languages: string[];
  experienceYears: number;
  hourlyRate: number;
  available: boolean;
  preferredDays: string[];
  ratingAvg: number;
  completedShiftsCount: number;
}

interface PatientNeedSummary {
  fullName: string;
  age: number;
  area: string;
  city: string;
  preferredLanguage: string;
  conditions: string[];
  carePreferences?: string;
  maxHourlyBudget?: number;
  neededDay?: string;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'CareNest' });
  });

  // Server-side AI-Assisted Nurse Matching (explainable recommendations)
  app.post('/api/ai/recommend-nurses', async (req, res) => {
    try {
      const { patient, nurses } = req.body as {
        patient?: PatientNeedSummary;
        nurses?: NurseCandidate[];
      };

      if (!patient || !Array.isArray(nurses) || nurses.length === 0) {
        res.status(400).json({ error: 'Patient profile and available nurses are required.' });
        return;
      }

      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured in environment secrets. Please set GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const prompt = `
You are a care coordination matching assistant for CareNest (an elderly in-home nursing coordination platform).
CareNest does NOT provide medical diagnoses; your role is strictly to rank verified nurses based on logistical and care-coordination fit so the family member can review and decide.

Patient Care Coordination Profile:
- Age: ${patient.age}
- Location: ${patient.area}, ${patient.city}
- Preferred Language: ${patient.preferredLanguage}
- Reported Conditions / Needs: ${patient.conditions.join(', ') || 'General elder support'}
- Care Preferences: ${patient.carePreferences || 'None specified'}
- Max Hourly Budget: ${patient.maxHourlyBudget ? `$${patient.maxHourlyBudget}/hr` : 'Flexible'}
- Needed Day: ${patient.neededDay || 'Flexible'}

Verified Nurse Candidates:
${JSON.stringify(nurses, null, 2)}

Rank up to 3 best-fitting nurses. For each recommendation, provide:
- nurseId: exact id from candidates
- matchFitLabel: concise 2-3 word label (e.g. "Strong Dementia Fit", "Local Language Match", "Budget & Area Match")
- explanation: clear, plain-language 2-sentence explanation referencing concrete attributes (specialities, language, area, rate, availability, experience) without making clinical diagnoses.
- reviewPrompt: one short question the family should confirm with the nurse before booking.
`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'Be concise, factual, and strictly grounded in the provided candidate attributes. Never invent credentials or give medical advice.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'A 1-sentence overview of the match criteria used.',
              },
              recommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    nurseId: { type: Type.STRING },
                    matchFitLabel: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                    reviewPrompt: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate nurse recommendations.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CareNest server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
