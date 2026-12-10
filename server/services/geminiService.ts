import { GoogleGenAI, Type } from '@google/genai';
import type {
  AiInsightsReport,
  AiQuestionAnswer,
  LocationFilterParams,
} from '../../src/types/inventory.ts';
import { getExpiryAssessments } from './expiryService.ts';
import {
  getAllHospitals,
  getBasicNetworkSummary,
  getInventoryItems,
  getTransferHistory,
} from './inventoryStore.ts';
import { getProcurementAnalysis } from './procurementService.ts';
import { getRedistributionAnalysis } from './redistributionService.ts';
import { getStockoutPredictions } from './stockoutService.ts';

/**
 * Server-side Gemini AI Insights Service (Stage 10).
 * Reads GEMINI_API_KEY strictly from process.env on the server.
 * Never fabricates fallback AI outputs when the key is missing or the API errors.
 */

const GEMINI_MODEL = 'gemini-4-hydrogen';

export const SUGGESTED_AI_QUESTIONS = [
  'Which medicines are at the highest risk of stockout?',
  'Which hospitals have surplus stock?',
  'Which hospitals need immediate redistribution?',
  'Which medicines are approaching expiry?',
  'What should be procured first?',
  'Can redistribution reduce the procurement requirement?',
  'Which hospitals require immediate attention?',
] as const;

export function getGeminiStatus(): { configured: boolean; model: string } {
  const key = process.env.GEMINI_API_KEY?.trim();
  const isPlaceholder =
    !key ||
    key === 'MY_GEMINI_API_KEY' ||
    key.toLowerCase().includes('placeholder');
  return {
    configured: !isPlaceholder,
    model: GEMINI_MODEL,
  };
}

function getGeminiClient(): {
  ai?: GoogleGenAI;
  error?: { statusCode: number; errorCode: string; message: string };
} {
  const status = getGeminiStatus();
  if (!status.configured) {
    return {
      error: {
        statusCode: 503,
        errorCode: 'MISSING_API_KEY',
        message:
          'Gemini AI insights are unavailable because GEMINI_API_KEY is not configured in the server environment (Settings > Secrets).',
      },
    };
  }

  return {
    ai: new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY!.trim(),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    }),
  };
}

async function runWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isNonRetryable =
        msg.includes('400') ||
        msg.includes('401') ||
        msg.includes('403') ||
        msg.includes('404') ||
        msg.includes('429') ||
        msg.includes('API_KEY_INVALID') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('RESOURCE_EXHAUSTED');
      if (isNonRetryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function mapGeminiError(err: unknown): {
  statusCode: number;
  errorCode: string;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err);

  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('403') ||
    raw.includes('401')
  ) {
    return {
      statusCode: 403,
      errorCode: 'INVALID_API_KEY',
      message:
        'Gemini API rejected the configured API key (401/403). Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }

  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      statusCode: 429,
      errorCode: 'RATE_LIMITED',
      message:
        'Gemini API rate limit or quota exceeded (429 RESOURCE_EXHAUSTED). Please wait and try again or check billing/quota in Settings > Secrets.',
    };
  }

  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      statusCode: 404,
      errorCode: 'MODEL_NOT_FOUND',
      message: `Gemini model "${GEMINI_MODEL}" was not found or is unsupported in this region.`,
    };
  }

  return {
    statusCode: 502,
    errorCode: 'GEMINI_UPSTREAM_ERROR',
    message: `Unable to reach Gemini AI service: ${raw}`,
  };
}

export interface AiAnalysisScope extends LocationFilterParams {
  hospitalId?: string;
  countryName?: string;
  admin1Name?: string;
  admin2Name?: string;
}

function buildBackendContextSnapshot(scope: AiAnalysisScope = {}) {
  const hospitals = getAllHospitals(scope).filter(
    (h) => !scope.hospitalId || scope.hospitalId === 'all' || h.id === scope.hospitalId
  );
  const scopedHospitalIds = new Set(hospitals.map((h) => h.id));
  const networkSummary = getBasicNetworkSummary(scope);
  const inventory = getInventoryItems(scope);
  const stockout = getStockoutPredictions(scope);
  const expiry = getExpiryAssessments(scope);
  const redistribution = getRedistributionAnalysis({
    radiusKm: 25,
    countryCode: scope.countryCode,
    adminArea: scope.admin1,
    subAdminArea: scope.admin2,
    city: scope.city,
    locality: scope.locality,
    hospitalId: scope.hospitalId,
  });
  const procurement = getProcurementAnalysis({
    includeZeroNeed: false,
    ...scope,
  });
  const transfers = getTransferHistory().filter(
    (t) =>
      scopedHospitalIds.has(t.sourceHospitalId) ||
      scopedHospitalIds.has(t.targetHospitalId)
  );

  return {
    generatedAt: new Date().toISOString(),
    activeScope: {
      countryCode: scope.countryCode || 'all',
      countryName: scope.countryName || 'Global View',
      admin1: scope.admin1Name || scope.admin1 || 'all',
      admin2: scope.admin2Name || scope.admin2 || 'all',
      city: scope.city || 'all',
      locality: scope.locality || 'all',
      hospitalId: scope.hospitalId || 'all',
      selectedHospitalNames: hospitals.map((h) => h.name),
    },
    dataProvenance: {
      systemNotice:
        'Hospital inventory, unit costs, and demo coordinates are Simulated Demonstration Data unless explicitly marked Verified Real Data.',
      hospitalsCount: hospitals.length,
      inventoryRecordsCount: inventory.length,
    },
    networkSummary,
    hospitals: hospitals.map((h) => ({
      id: h.id,
      name: h.name,
      hospitalType: h.hospitalType,
      dataStatus: h.dataStatus,
      bedCapacity: h.bedCapacity,
      country: h.location.countryName,
      adminArea: h.location.admin1Name,
      subAdminArea: h.location.admin2Name,
      city: h.location.city,
      locality: h.location.locality,
      totalUnits: h.totalUnits,
      lowStockCount: h.lowStockCount,
    })),
    inventoryRecords: inventory.map((i) => ({
      id: i.id,
      hospitalName: i.hospitalName,
      medicineName: i.medicineName,
      strength: i.strength,
      dosageForm: i.dosageForm,
      unit: i.unit,
      availableStock: i.availableStock,
      minimumStockLevel: i.minimumStockLevel,
      stockStatus: i.stockStatus,
      expiryDate: i.expiryDate,
      unitCostSimulated: i.unitCost > 0 ? i.unitCost : null,
    })),
    stockoutSummary: stockout.summary,
    stockoutAtRisk: stockout.predictions
      .filter((p) => p.riskLevel !== 'Safe')
      .map((p) => ({
        hospitalName: p.hospitalName,
        medicineName: p.medicineName,
        availableStock: p.availableStock,
        calculatedDailyAvg: p.calculatedDailyAvg,
        estimatedDaysRemaining: p.estimatedDaysRemaining,
        riskLevel: p.riskLevel,
      })),
    expirySummary: expiry.summary,
    expiryIssues: expiry.assessments
      .filter((a) => a.status !== 'Safe')
      .map((a) => ({
        hospitalName: a.hospitalName,
        medicineName: a.medicineName,
        availableStock: a.availableStock,
        expiryDate: a.expiryDate,
        daysUntilExpiry: a.daysUntilExpiry,
        status: a.status,
        estimatedUnusedBeforeExpiry: a.estimatedUnusedBeforeExpiry,
      })),
    redistributionSummary: redistribution.summary,
    recommendedTransfers: redistribution.recommendations.map((r) => ({
      id: r.id,
      medicineName: r.medicineName,
      sourceHospitalName: r.sourceHospitalName,
      targetHospitalName: r.targetHospitalName,
      recommendedQuantity: r.recommendedQuantity,
      unit: r.unit,
      distanceKm: r.distanceKm,
      distanceSource: r.distanceSource,
      priority: r.priority,
      status: r.status,
      expirySuitability: r.expirySuitability,
    })),
    unresolvedShortages: redistribution.unresolvedShortages,
    confirmedTransfersHistoryCount: transfers.length,
    confirmedTransfers: transfers.slice(0, 10),
    procurementSummary: procurement.summary,
    procurementRecommendations: procurement.recommendations.map((p) => ({
      hospitalName: p.hospitalName,
      countryName: p.countryName,
      city: p.city,
      medicineName: p.medicineName,
      currentUsableStock: p.currentUsableStock,
      expectedDemand: p.expectedDemand,
      safetyStock: p.safetyStock,
      inTransitProcurementQty: p.inTransitProcurementQty,
      recommendedOrderQuantity: p.recommendedOrderQuantity,
      priority: p.priority,
      workflowStatus: p.workflowStatus,
      priceLabel: p.priceLabel,
      estimatedCost: p.estimatedCost,
      redistributionCoverageNote: p.redistributionCoverageNote,
    })),
    procurementOrdersCount: procurement.orders.length,
    procurementOrders: procurement.orders.slice(0, 10),
  };
}

const GROUNDING_SYSTEM_INSTRUCTION = `You are the supply-chain analyst for SmartMed AI.
CRITICAL ACCURACY RULES:
1. Rely ONLY on the JSON data snapshot provided in the prompt.
2. NEVER invent hospital names, medicine records, stock counts, prices, budgets, locations, distances, transfer confirmations, or procurement statuses.
3. Clearly distinguish Simulated Demonstration Data (from the demonstration hospital records/costs) vs Verified Real Data vs AI-Generated Suggestions.
4. If any requested information is missing or unavailable in the snapshot, explicitly state that it is unavailable.
5. Never state or imply that AI insights automatically alter stock, confirm transfers, or place orders—always note that authorized human confirmation is required.
6. Provide logistics and inventory planning insights ONLY; never give clinical or medical treatment advice.`;

export async function generateSupplyChainInsights(
  scope: AiAnalysisScope = {}
): Promise<{
  report?: AiInsightsReport;
  error?: { statusCode: number; errorCode: string; message: string };
}> {
  const client = getGeminiClient();
  if (client.error || !client.ai) {
    return { error: client.error };
  }

  const snapshot = buildBackendContextSnapshot(scope);

  try {
    const response = await runWithRetry(() =>
      client.ai!.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Analyze this live SmartMed AI backend snapshot and return structured, accurate supply-chain insights grounded strictly in these records:\n\n${JSON.stringify(
          snapshot
        )}`,
        config: {
          systemInstruction: GROUNDING_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallSummary: {
                type: Type.STRING,
                description:
                  'Concise executive summary distinguishing simulated demonstration data from AI suggestions.',
              },
              criticalAlerts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              inventoryInsights: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              stockoutInsights: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              expiryInsights: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              redistributionInsights: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              procurementInsights: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              operationalObservations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              suggestedActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'overallSummary',
              'criticalAlerts',
              'inventoryInsights',
              'stockoutInsights',
              'expiryInsights',
              'redistributionInsights',
              'procurementInsights',
              'operationalObservations',
              'suggestedActions',
            ],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Omit<
      AiInsightsReport,
      'model' | 'generatedAt' | 'dataBasisNote'
    >;

    return {
      report: {
        model: GEMINI_MODEL,
        generatedAt: new Date().toISOString(),
        dataBasisNote:
          'Generated by Gemini using live backend records (Stages 5–9). Hospital inventory and unit costs are Simulated Demonstration Data; AI suggestions require authorized review before action.',
        overallSummary: parsed.overallSummary ?? '',
        criticalAlerts: parsed.criticalAlerts ?? [],
        inventoryInsights: parsed.inventoryInsights ?? [],
        stockoutInsights: parsed.stockoutInsights ?? [],
        expiryInsights: parsed.expiryInsights ?? [],
        redistributionInsights: parsed.redistributionInsights ?? [],
        procurementInsights: parsed.procurementInsights ?? [],
        operationalObservations: parsed.operationalObservations ?? [],
        suggestedActions: parsed.suggestedActions ?? [],
      },
    };
  } catch (err) {
    return { error: mapGeminiError(err) };
  }
}

export async function askSupplyChainQuestion(
  question: string,
  scope: AiAnalysisScope = {}
): Promise<{
  answer?: AiQuestionAnswer;
  error?: { statusCode: number; errorCode: string; message: string };
}> {
  const client = getGeminiClient();
  if (client.error || !client.ai) {
    return { error: client.error };
  }

  const cleaned = question.trim();
  if (!cleaned) {
    return {
      error: {
        statusCode: 400,
        errorCode: 'INVALID_QUESTION',
        message: 'Please enter a supply-chain question to ask Gemini.',
      },
    };
  }

  const snapshot = buildBackendContextSnapshot(scope);

  try {
    const response = await runWithRetry(() =>
      client.ai!.models.generateContent({
        model: GEMINI_MODEL,
        contents: `User question: "${cleaned}"\n\nAnswer strictly using this live SmartMed AI backend snapshot and explain the reasoning with exact figures from the snapshot. If data is missing, state it clearly.\n\n${JSON.stringify(
          snapshot
        )}`,
        config: {
          systemInstruction: GROUNDING_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: {
                type: Type.STRING,
                description:
                  'Clear answer grounded strictly in the backend data snapshot, distinguishing simulated data and AI suggestions.',
              },
              groundedFacts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Specific records or figures cited from the backend snapshot.',
              },
              dataLimitations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Explicit caveats about simulated demo data, missing data, or required human confirmation.',
              },
            },
            required: ['answer', 'groundedFacts', 'dataLimitations'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      answer?: string;
      groundedFacts?: string[];
      dataLimitations?: string[];
    };

    return {
      answer: {
        model: GEMINI_MODEL,
        generatedAt: new Date().toISOString(),
        question: cleaned,
        answer: parsed.answer ?? 'No response text returned.',
        groundedFacts: parsed.groundedFacts ?? [],
        dataLimitations: parsed.dataLimitations ?? [],
      },
    };
  } catch (err) {
    return { error: mapGeminiError(err) };
  }
}
