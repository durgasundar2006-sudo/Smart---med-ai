import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  askAiQuestionApi,
  fetchAiStatus,
  generateAiInsightsApi,
  type AiAnalysisScopePayload,
  type AiStatusResponse,
  type HospitalWithStats,
} from '../../services/api';
import type { AiInsightsReport, AiQuestionAnswer } from '../../types/inventory';

interface AiInsightsViewProps {
  isCompact: boolean;
  aiScopePayload: AiAnalysisScopePayload;
  hospitals: HospitalWithStats[];
}

const DEFAULT_SUGGESTED_QUESTIONS = [
  'Which medicines are at the highest risk of stockout?',
  'Which hospitals have surplus stock?',
  'Which hospitals need immediate redistribution?',
  'Which medicines are approaching expiry?',
  'What should be procured first?',
  'Can redistribution reduce the procurement requirement?',
  'Which hospitals require immediate attention?',
];

export function AiInsightsView({
  isCompact,
  aiScopePayload,
  hospitals,
}: AiInsightsViewProps) {
  const sectionGap = isCompact ? 'space-y-4' : 'space-y-6';

  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);

  const [report, setReport] = useState<AiInsightsReport | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const [questionInput, setQuestionInput] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [qaHistory, setQaHistory] = useState<AiQuestionAnswer[]>([]);

  const scopeKey = JSON.stringify(aiScopePayload);

  // Invalidate previously generated AI report whenever location or hospital scope changes
  useEffect(() => {
    setReport(null);
    setInsightsError(null);
  }, [scopeKey]);

  const activeHospital =
    aiScopePayload.hospitalId && aiScopePayload.hospitalId !== 'all'
      ? hospitals.find((h) => h.id === aiScopePayload.hospitalId) ?? null
      : null;

  const scopeParts = [
    activeHospital ? activeHospital.name : null,
    aiScopePayload.locality,
    aiScopePayload.city,
    aiScopePayload.admin2Name ?? aiScopePayload.admin2,
    aiScopePayload.admin1Name ?? aiScopePayload.admin1,
    aiScopePayload.countryName ?? aiScopePayload.countryCode,
  ].filter(Boolean) as string[];

  const activeScopeSummary =
    scopeParts.length > 0
      ? scopeParts.join(' · ')
      : `Global Network (${hospitals.length} Registered Hospital${hospitals.length === 1 ? '' : 's'})`;

  useEffect(() => {
    let active = true;
    setIsLoadingStatus(true);
    void fetchAiStatus()
      .then((res) => {
        if (!active) return;
        setAiStatus(res);
      })
      .catch((err) => {
        if (!active) return;
        setInsightsError(
          err instanceof Error
            ? err.message
            : 'Unable to check Gemini AI service availability.'
        );
      })
      .finally(() => {
        if (active) setIsLoadingStatus(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleGenerateInsights = async () => {
    setIsGenerating(true);
    setInsightsError(null);
    try {
      const res = await generateAiInsightsApi(aiScopePayload);
      setReport(res.report);
    } catch (err) {
      setInsightsError(
        err instanceof Error ? err.message : 'Unable to generate Gemini AI insights.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const submitQuestion = async (questionText: string) => {
    const cleaned = questionText.trim();
    if (!cleaned) return;

    setIsAsking(true);
    setAskError(null);
    try {
      const res = await askAiQuestionApi(cleaned, aiScopePayload);
      setQaHistory((prev) => [res.answer, ...prev]);
      setQuestionInput('');
    } catch (err) {
      setAskError(
        err instanceof Error ? err.message : 'Unable to answer question via Gemini AI.'
      );
    } finally {
      setIsAsking(false);
    }
  };

  const handleQuestionFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(questionInput);
  };

  const suggestedQuestions =
    aiStatus?.suggestedQuestions && aiStatus.suggestedQuestions.length > 0
      ? aiStatus.suggestedQuestions
      : DEFAULT_SUGGESTED_QUESTIONS;

  const isConfigured = aiStatus?.configured ?? false;

  const insightCategories: Array<{ title: string; items: string[] }> = report
    ? [
        { title: 'Inventory Analysis', items: report.inventoryInsights },
        { title: 'Stockout Risk Analysis', items: report.stockoutInsights },
        { title: 'Expiry & Wastage Risks', items: report.expiryInsights },
        { title: 'Redistribution Guidance', items: report.redistributionInsights },
        { title: 'Procurement Priorities', items: report.procurementInsights },
        { title: 'Operational Observations', items: report.operationalObservations },
      ]
    : [];

  return (
    <div className={sectionGap}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            AI Supply-Chain Insights &amp; Decision Support (Stage 10)
          </h2>
          <p className="text-sm text-slate-600">
            Server-side Gemini analysis grounded strictly in live SmartMed AI backend records (Stages 5–9). Suggestions never execute transfers or orders automatically.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleGenerateInsights()}
          disabled={isGenerating || isLoadingStatus}
          className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
          <span>
            {isGenerating
              ? 'Generating Insights...'
              : report
              ? 'Regenerate Insights'
              : 'Generate Gemini Insights'}
          </span>
        </button>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="font-semibold text-slate-800">Active AI Analysis Scope: </span>
          <span className="font-medium text-teal-800">{activeScopeSummary}</span>
        </div>
        <span className="font-mono-tabular text-slate-500">
          {hospitals.length} hospital{hospitals.length === 1 ? '' : 's'} in scope
        </span>
      </div>

      {!isLoadingStatus && !isConfigured && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900"
        >
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Gemini AI Live Generation Unavailable (Server Environment Key Not Configured)
            </p>
            <p className="leading-relaxed">
              The server checked <span className="font-mono">GEMINI_API_KEY</span> and found it is not configured in the environment (Settings &gt; Secrets). SmartMed AI will never fabricate synthetic AI insights when the Gemini service is unavailable.
            </p>
          </div>
        </div>
      )}

      {insightsError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-900"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" />
          <div>
            <p className="font-semibold">Gemini AI Request Could Not Complete</p>
            <p className="mt-0.5">{insightsError}</p>
          </div>
        </div>
      )}

      {report ? (
        <div className="space-y-5">
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-teal-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Executive Supply-Chain Summary
                </h3>
              </div>
              <span className="font-mono-tabular text-[11px] text-slate-500">
                Model: {report.model} · Generated {new Date(report.generatedAt).toLocaleString()}
              </span>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">{report.overallSummary}</p>
            <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-2">
              {report.dataBasisNote}
            </p>
          </div>

          {report.criticalAlerts.length > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50/70 p-4 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-red-800">
                Critical Alerts Identified
              </h3>
              <ul className="list-disc pl-5 space-y-1 text-xs text-red-900">
                {report.criticalAlerts.map((alert, idx) => (
                  <li key={idx}>{alert}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {insightCategories.map((cat) => (
              <div
                key={cat.title}
                className="rounded-lg border border-slate-200 bg-white p-4 space-y-2"
              >
                <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
                  {cat.title}
                </h3>
                {cat.items.length === 0 ? (
                  <p className="text-xs text-slate-500">No notable alerts reported.</p>
                ) : (
                  <ul className="list-disc pl-4 space-y-1.5 text-xs text-slate-700 leading-relaxed">
                    {cat.items.map((point, idx) => (
                      <li key={idx}>{point}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-2">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Suggested Next Actions (AI-Generated Suggestion)
              </h3>
              <span className="text-[11px] text-slate-500">
                Requires authorized human review before stock/order confirmation
              </span>
            </div>
            <ul className="list-decimal pl-5 space-y-1.5 text-xs text-slate-700 leading-relaxed">
              {report.suggestedActions.map((act, idx) => (
                <li key={idx}>{act}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-center space-y-2">
          <Sparkles className="mx-auto h-6 w-6 text-teal-700" />
          <h3 className="text-sm font-semibold text-slate-900">
            Ready to Analyze Live Supply-Chain Data
          </h3>
          <p className="mx-auto max-w-xl text-xs text-slate-600 leading-relaxed">
            Click &quot;Generate Gemini Insights&quot; to send a live snapshot of Stages 5–9 (inventory, 7-day consumption forecasts, expiry status, Stage 8 transfers, and Stage 9 procurement plan) to the server-side Gemini model ({aiStatus?.model ?? 'gemini-4-hydrogen'}).
          </p>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Ask Supply-Chain Questions (Gemini Q&amp;A)
          </h3>
          <p className="text-xs text-slate-500">
            Answers cite live backend metrics and state explicitly when any cost, coordinate, or stock record is simulated or unavailable.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {suggestedQuestions.map((q) => (
            <button
              key={q}
              type="button"
              disabled={isAsking}
              onClick={() => void submitQuestion(q)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 hover:border-teal-600 hover:bg-white hover:text-teal-800 transition-colors text-left"
            >
              {q}
            </button>
          ))}
        </div>

        <form onSubmit={handleQuestionFormSubmit} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={questionInput}
            onChange={(e) => setQuestionInput(e.target.value)}
            placeholder="Ask about stockouts, surplus hospitals, expiry risk, or procurement priorities..."
            className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isAsking || questionInput.trim().length === 0}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{isAsking ? 'Asking Gemini...' : 'Ask Question'}</span>
          </button>
        </form>

        {askError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" />
            <span>{askError}</span>
          </div>
        )}

        {qaHistory.length > 0 && (
          <div className="space-y-3 border-t border-slate-100 pt-3">
            {qaHistory.map((item, idx) => (
              <div
                key={`${item.generatedAt}-${idx}`}
                className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-2.5"
              >
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs font-semibold text-teal-800">
                    Q: {item.question}
                  </p>
                  <span className="font-mono-tabular text-[11px] text-slate-400">
                    {item.model} · {new Date(item.generatedAt).toLocaleTimeString()}
                  </span>
                </div>
                <p className="text-sm text-slate-800 leading-relaxed">{item.answer}</p>
                {item.groundedFacts.length > 0 && (
                  <div className="border-t border-slate-200/70 pt-2">
                    <p className="text-[11px] font-semibold text-slate-700 mb-1">
                      Grounded Backend Facts Cited:
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600">
                      {item.groundedFacts.map((fact, fIdx) => (
                        <li key={fIdx}>{fact}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {item.dataLimitations.length > 0 && (
                  <div className="border-t border-slate-200/70 pt-2">
                    <p className="text-[11px] font-semibold text-slate-600 mb-1">
                      Data Provenance &amp; Limitations:
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-500">
                      {item.dataLimitations.map((lim, lIdx) => (
                        <li key={lIdx}>{lim}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
