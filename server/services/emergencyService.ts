import type {
  EmergencyAutomationConfig,
  EmergencyContactChannel,
  EmergencyProviderStatus,
  EmergencyRequestRecord,
  LocationFilterParams,
  ProcurementOrderRecord,
  RedistributionRecommendation,
  StockRiskLevel,
} from '../../src/types/inventory.ts';
import { getExpiryAssessments } from './expiryService.ts';
import {
  getAllEmergencyRequests,
  getAllHospitals,
  getEmergencyAutomationConfigState,
  getEmergencyRequestById,
  getHospitalById,
  getInventoryItemById,
  saveNewEmergencyRequest,
  updateEmergencyAutomationConfigState,
  updateEmergencyRequestRecord,
} from './inventoryStore.ts';
import {
  createExternalSupplyProcurementOrder,
  getProcurementAnalysis,
} from './procurementService.ts';
import { getRedistributionAnalysis } from './redistributionService.ts';
import { getStockoutPredictions } from './stockoutService.ts';

export interface EmergencyShortageSummaryItem {
  itemId: string;
  hospitalId: string;
  hospitalName: string;
  hospitalCity: string;
  hospitalCountryCode: string;
  hospitalCountryName: string;
  latitude: number;
  longitude: number;
  medicineName: string;
  strength: string;
  dosageForm: string;
  unit: string;
  availableStock: number;
  usableStock: number;
  minimumStockLevel: number;
  calculatedDailyAvg: number;
  estimatedDaysRemaining: number | null;
  riskLevel: 'Critical' | 'High Risk';
  recommendedEmergencyQuantity: number;
  stage8SurplusMatches: RedistributionRecommendation[];
  activeEmergencyRequestCount: number;
}

const automatedSendTimestamps: number[] = [];

export function getEmergencyProviderStatus(): EmergencyProviderStatus {
  const whatsappConfigured = Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );
  const emailConfigured = Boolean(
    process.env.RESEND_API_KEY?.trim() &&
      process.env.EMERGENCY_FROM_EMAIL?.trim()
  );
  const smsConfigured = Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      process.env.TWILIO_FROM_NUMBER?.trim()
  );

  return {
    whatsappConfigured,
    emailConfigured,
    smsConfigured,
    anyAutomatedProviderConfigured:
      whatsappConfigured || emailConfigured || smsConfigured,
    providers: [
      {
        channel: 'whatsapp',
        label: 'WhatsApp Cloud API (Meta)',
        configured: whatsappConfigured,
        requiredEnvVars: ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'],
        manualFallbackSupported: true,
      },
      {
        channel: 'email',
        label: 'Resend Transactional Email',
        configured: emailConfigured,
        requiredEnvVars: ['RESEND_API_KEY', 'EMERGENCY_FROM_EMAIL'],
        manualFallbackSupported: true,
      },
      {
        channel: 'sms',
        label: 'Twilio Programmable SMS',
        configured: smsConfigured,
        requiredEnvVars: [
          'TWILIO_ACCOUNT_SID',
          'TWILIO_AUTH_TOKEN',
          'TWILIO_FROM_NUMBER',
        ],
        manualFallbackSupported: true,
      },
    ],
  };
}

export function getEmergencyAutomationConfig(): EmergencyAutomationConfig {
  return getEmergencyAutomationConfigState();
}

export function updateEmergencyAutomationConfig(input: {
  enabled?: unknown;
  allowedPriorities?: unknown;
  maxMessagesPerHour?: unknown;
  maxFacilitiesPerShortage?: unknown;
  cooldownMinutes?: unknown;
  requireVerifiedContact?: unknown;
  authorizedRoleLabel?: unknown;
}): { error?: string; config?: EmergencyAutomationConfig } {
  const current = getEmergencyAutomationConfigState();
  const next: EmergencyAutomationConfig = {
    ...current,
    updatedAt: new Date().toISOString(),
  };

  if (typeof input.enabled === 'boolean') {
    next.enabled = input.enabled;
  }
  if (typeof input.requireVerifiedContact === 'boolean') {
    next.requireVerifiedContact = input.requireVerifiedContact;
  }
  if (Array.isArray(input.allowedPriorities)) {
    const valid = input.allowedPriorities.filter(
      (p): p is 'Critical' | 'High Risk' => p === 'Critical' || p === 'High Risk'
    );
    if (valid.length === 0) {
      return {
        error: 'allowedPriorities must include at least one of "Critical" or "High Risk".',
      };
    }
    next.allowedPriorities = Array.from(new Set(valid));
  }
  if (input.maxMessagesPerHour !== undefined) {
    const num = Number(input.maxMessagesPerHour);
    if (!Number.isInteger(num) || num < 1 || num > 100) {
      return { error: 'maxMessagesPerHour must be a whole number between 1 and 100.' };
    }
    next.maxMessagesPerHour = num;
  }
  if (input.maxFacilitiesPerShortage !== undefined) {
    const num = Number(input.maxFacilitiesPerShortage);
    if (!Number.isInteger(num) || num < 1 || num > 20) {
      return {
        error: 'maxFacilitiesPerShortage must be a whole number between 1 and 20.',
      };
    }
    next.maxFacilitiesPerShortage = num;
  }
  if (input.cooldownMinutes !== undefined) {
    const num = Number(input.cooldownMinutes);
    if (!Number.isInteger(num) || num < 5 || num > 1440) {
      return { error: 'cooldownMinutes must be a whole number between 5 and 1440.' };
    }
    next.cooldownMinutes = num;
  }
  if (
    typeof input.authorizedRoleLabel === 'string' &&
    input.authorizedRoleLabel.trim().length >= 3
  ) {
    next.authorizedRoleLabel = input.authorizedRoleLabel.trim().slice(0, 80);
  }

  const saved = updateEmergencyAutomationConfigState(() => next);
  return { config: saved };
}

export function detectEmergencyShortages(
  filters: { hospitalId?: string } & LocationFilterParams = {}
): EmergencyShortageSummaryItem[] {
  const hospitals = getAllHospitals(filters).filter(
    (h) => !filters.hospitalId || filters.hospitalId === 'all' || h.id === filters.hospitalId
  );
  const hospitalMap = new Map(hospitals.map((h) => [h.id, h]));
  const stockouts = getStockoutPredictions(filters).predictions;
  const expiryMap = new Map(
    getExpiryAssessments(filters).assessments.map((e) => [e.itemId, e])
  );
  const procurementMap = new Map(
    getProcurementAnalysis({ includeZeroNeed: true, ...filters }).recommendations.map((p) => [
      p.itemId,
      p,
    ])
  );
  const redistribution = getRedistributionAnalysis({
    countryCode: filters.countryCode,
    adminArea: filters.admin1,
    subAdminArea: filters.admin2,
    city: filters.city,
    locality: filters.locality,
    hospitalId: filters.hospitalId,
  });
  const existingRequests = getAllEmergencyRequests();

  const items: EmergencyShortageSummaryItem[] = [];

  for (const pred of stockouts) {
    const expiry = expiryMap.get(pred.itemId);
    const isExpiredZeroUsable =
      expiry?.status === 'Expired' || expiry?.status === 'Invalid Date';
    const usableStock = isExpiredZeroUsable ? 0 : pred.availableStock;
    const riskLevel: StockRiskLevel = isExpiredZeroUsable ? 'Critical' : pred.riskLevel;

    if (riskLevel !== 'Critical' && riskLevel !== 'High Risk') {
      continue;
    }

    const hospital = hospitalMap.get(pred.hospitalId);
    const invItem = getInventoryItemById(pred.itemId);
    if (!hospital || !invItem) continue;

    const proc = procurementMap.get(pred.itemId);
    const fallbackNeeded = Math.max(
      1,
      Math.ceil(pred.calculatedDailyAvg * 7) +
        Math.max(0, pred.minimumStockLevel - usableStock)
    );
    const recommendedEmergencyQuantity =
      proc && proc.recommendedOrderQuantity > 0
        ? proc.recommendedOrderQuantity
        : fallbackNeeded;

    const stage8Matches = redistribution.recommendations.filter(
      (r) => r.targetItemId === pred.itemId
    );
    const activeEmergencyRequestCount = existingRequests.filter(
      (r) =>
        r.itemId === pred.itemId &&
        r.status !== 'Rejected' &&
        r.status !== 'Completed'
    ).length;

    items.push({
      itemId: pred.itemId,
      hospitalId: pred.hospitalId,
      hospitalName: hospital.name,
      hospitalCity: hospital.location.city,
      hospitalCountryCode: hospital.location.countryCode,
      hospitalCountryName: hospital.location.countryName,
      latitude: hospital.location.latitude,
      longitude: hospital.location.longitude,
      medicineName: invItem.medicineName,
      strength: invItem.strength,
      dosageForm: invItem.dosageForm,
      unit: invItem.unit,
      availableStock: pred.availableStock,
      usableStock,
      minimumStockLevel: pred.minimumStockLevel,
      calculatedDailyAvg: pred.calculatedDailyAvg,
      estimatedDaysRemaining: pred.estimatedDaysRemaining,
      riskLevel,
      recommendedEmergencyQuantity,
      stage8SurplusMatches: stage8Matches,
      activeEmergencyRequestCount,
    });
  }

  return items.sort((a, b) => {
    if (a.riskLevel !== b.riskLevel) {
      return a.riskLevel === 'Critical' ? -1 : 1;
    }
    const aDays = a.estimatedDaysRemaining ?? 999;
    const bDays = b.estimatedDaysRemaining ?? 999;
    return aDays - bDays;
  });
}

export function buildEmergencyMessage(params: {
  requestingHospitalName: string;
  requestingHospitalCity: string;
  requestingHospitalCountry: string;
  medicineName: string;
  strength: string;
  dosageForm: string;
  requiredQuantity: number;
  unit: string;
  priority: 'Critical' | 'High Risk';
  referenceCode?: string;
}): string {
  const locationLine = [
    params.requestingHospitalCity,
    params.requestingHospitalCountry,
  ]
    .filter(Boolean)
    .join(', ');

  return [
    'URGENT MEDICINE AVAILABILITY REQUEST',
    '',
    `Hospital: ${params.requestingHospitalName}`,
    `Location: ${locationLine || 'Hospital Network Desk'}`,
    `Medicine Required: ${params.medicineName}`,
    `Strength / Dosage: ${params.strength} (${params.dosageForm})`,
    `Quantity Needed: ${params.requiredQuantity} ${params.unit}`,
    `Urgency Priority: ${params.priority}`,
    params.referenceCode
      ? `Reference ID: ${params.referenceCode}`
      : 'Reference: SmartMed AI Emergency Supply Desk',
    '',
    'Please confirm if your facility has usable, non-expired stock available for emergency transfer or supply, and reply with available quantity, expiry date, and unit pricing.',
  ].join('\n');
}

export function listEmergencyRequests(
  filters: { hospitalId?: string } & LocationFilterParams = {}
): EmergencyRequestRecord[] {
  const all = getAllEmergencyRequests();
  const hasFilter = Boolean(
    (filters.hospitalId && filters.hospitalId !== 'all') ||
      (filters.countryCode && filters.countryCode !== 'all') ||
      (filters.admin1 && filters.admin1 !== 'all') ||
      (filters.admin2 && filters.admin2 !== 'all') ||
      (filters.city && filters.city !== 'all') ||
      (filters.locality && filters.locality !== 'all')
  );
  if (!hasFilter) return all;

  const scopedHospitalIds = new Set(
    getAllHospitals(filters)
      .filter((h) => !filters.hospitalId || filters.hospitalId === 'all' || h.id === filters.hospitalId)
      .map((h) => h.id)
  );
  return all.filter((r) => scopedHospitalIds.has(r.requestingHospitalId));
}

export function createEmergencyRequest(input: {
  itemId: string;
  targetFacilityId: string;
  targetFacilityName: string;
  targetFacilityType: EmergencyRequestRecord['targetFacilityType'];
  targetFacilityRecordType: 'SmartMed Network Hospital' | 'External Facility';
  targetFacilityAddress: string;
  targetFacilityDistanceKm: number;
  targetFacilityPhone?: string;
  targetFacilityEmail?: string;
  contactMethod?: EmergencyContactChannel | 'manual-review';
  mode?: 'Manual Confirmation' | 'Pre-authorized Automatic';
  requiredQuantity?: number;
  preparedMessage?: string;
  actor?: string;
}): { error?: string; statusCode?: number; request?: EmergencyRequestRecord } {
  const item = getInventoryItemById(input.itemId);
  if (!item) {
    return { statusCode: 404, error: `Inventory item "${input.itemId}" was not found.` };
  }
  const hospital = getHospitalById(item.hospitalId);
  if (!hospital) {
    return { statusCode: 404, error: `Requesting hospital "${item.hospitalId}" was not found.` };
  }

  const shortages = detectEmergencyShortages();
  const matchedShortage = shortages.find((s) => s.itemId === input.itemId);
  const priority: 'Critical' | 'High Risk' = matchedShortage?.riskLevel ?? 'High Risk';

  const requiredQty =
    typeof input.requiredQuantity === 'number' &&
    Number.isFinite(input.requiredQuantity) &&
    input.requiredQuantity > 0
      ? Math.round(input.requiredQuantity)
      : matchedShortage?.recommendedEmergencyQuantity ??
        Math.max(10, item.minimumStockLevel - item.availableStock);

  const requestId = `emg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const actor = (input.actor ?? 'Authorized Hospital Coordinator').trim();
  const mode =
    input.mode === 'Pre-authorized Automatic'
      ? 'Pre-authorized Automatic'
      : 'Manual Confirmation';

  const preparedMessage =
    input.preparedMessage && input.preparedMessage.trim().length > 10
      ? input.preparedMessage.trim()
      : buildEmergencyMessage({
          requestingHospitalName: hospital.name,
          requestingHospitalCity: hospital.location.city,
          requestingHospitalCountry: hospital.location.countryName,
          medicineName: item.medicineName,
          strength: item.strength,
          dosageForm: item.dosageForm,
          requiredQuantity: requiredQty,
          unit: item.unit,
          priority,
          referenceCode: requestId,
        });

  const phone =
    input.targetFacilityPhone && input.targetFacilityPhone.trim()
      ? input.targetFacilityPhone.trim()
      : 'Information unavailable';
  const email =
    input.targetFacilityEmail && input.targetFacilityEmail.trim()
      ? input.targetFacilityEmail.trim()
      : 'Information unavailable';

  const record: EmergencyRequestRecord = {
    id: requestId,
    itemId: item.id,
    requestingHospitalId: hospital.id,
    requestingHospitalName: hospital.name,
    requestingHospitalCity: hospital.location.city,
    medicineName: item.medicineName,
    strength: item.strength,
    dosageForm: item.dosageForm,
    unit: item.unit,
    requiredQuantity: requiredQty,
    priority,
    targetFacilityId: input.targetFacilityId,
    targetFacilityName: input.targetFacilityName,
    targetFacilityType: input.targetFacilityType,
    targetFacilityRecordType: input.targetFacilityRecordType,
    targetFacilityAddress: input.targetFacilityAddress || 'Information unavailable',
    targetFacilityDistanceKm: Number((input.targetFacilityDistanceKm || 0).toFixed(2)),
    targetFacilityPhone: phone,
    targetFacilityEmail: email,
    contactMethod: input.contactMethod ?? 'manual-review',
    mode,
    preparedMessage,
    status: mode === 'Pre-authorized Automatic' ? 'Awaiting Approval' : 'Draft',
    availabilityStatus: 'Awaiting Confirmation',
    confirmedAvailableQuantity: null,
    confirmedExpiryDate: null,
    confirmedUnitPrice: null,
    providerMessageId: null,
    providerDeliveryConfirmed: false,
    providerNote:
      mode === 'Pre-authorized Automatic'
        ? 'Prepared for pre-authorized automated dispatch. Requires active policy & configured server provider.'
        : 'Prepared for manual confirmation. Review message and initiate contact via phone, WhatsApp, or email.',
    linkedProcurementOrderId: null,
    createdAt: now,
    updatedAt: now,
    auditTrail: [
      {
        timestamp: now,
        actor,
        action: 'Emergency Request Prepared',
        detail: `Prepared ${mode} request for ${requiredQty} ${item.unit} of ${item.medicineName} (${item.strength}) to ${input.targetFacilityName} (${input.targetFacilityRecordType}).`,
      },
    ],
  };

  const saved = saveNewEmergencyRequest(record);
  return { request: saved };
}

export function recordManualContactAttempt(
  requestId: string,
  channel: EmergencyContactChannel,
  actor = 'Authorized Hospital Coordinator',
  customNote?: string
): { error?: string; statusCode?: number; request?: EmergencyRequestRecord } {
  const existing = getEmergencyRequestById(requestId);
  if (!existing) {
    return { statusCode: 404, error: `Emergency request "${requestId}" was not found.` };
  }
  if (existing.status === 'Rejected' || existing.status === 'Completed') {
    return {
      statusCode: 400,
      error: `Cannot log contact for a "${existing.status}" emergency request.`,
    };
  }

  if ((channel === 'phone' || channel === 'whatsapp' || channel === 'sms') &&
      existing.targetFacilityPhone === 'Information unavailable') {
    return {
      statusCode: 400,
      error: `Verified phone contact is unavailable for ${existing.targetFacilityName}. Use email/website or record contact manually.`,
    };
  }
  if (channel === 'email' && existing.targetFacilityEmail === 'Information unavailable') {
    return {
      statusCode: 400,
      error: `Verified email address is unavailable for ${existing.targetFacilityName}.`,
    };
  }

  const now = new Date().toISOString();
  const updated = updateEmergencyRequestRecord(requestId, (cur) => ({
    ...cur,
    contactMethod: channel,
    mode: 'Manual Confirmation',
    status: 'Awaiting Response',
    availabilityStatus: 'Awaiting Confirmation',
    providerDeliveryConfirmed: false,
    providerNote:
      customNote?.trim() ||
      `Manual ${channel.toUpperCase()} outreach initiated by ${actor}. Provider-side delivery receipt is not tracked for external tel/wa.me/mailto links — record the facility's reply below once received.`,
    sentAt: cur.sentAt ?? now,
    updatedAt: now,
    auditTrail: [
      ...cur.auditTrail,
      {
        timestamp: now,
        actor,
        action: 'Manual Contact Initiated',
        channel,
        detail:
          customNote?.trim() ||
          `User opened/logged manual ${channel} outreach to ${cur.targetFacilityName}. Status set to Awaiting Response.`,
      },
    ],
  }));

  return { request: updated };
}

function normalizePhoneE164Digits(raw: string): string {
  return raw.replace(/[^\d]/g, '');
}

async function dispatchRealProviderMessage(params: {
  channel: 'whatsapp' | 'email' | 'sms';
  request: EmergencyRequestRecord;
}): Promise<
  | { ok: true; messageId: string; detail: string }
  | {
      ok: false;
      statusCode: number;
      errorCode: 'PROVIDER_NOT_CONFIGURED' | 'PROVIDER_DELIVERY_FAILED';
      message: string;
      requiredEnvVars: string[];
    }
> {
  const { channel, request } = params;

  if (channel === 'whatsapp') {
    const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
    if (!token || !phoneId) {
      return {
        ok: false,
        statusCode: 503,
        errorCode: 'PROVIDER_NOT_CONFIGURED',
        requiredEnvVars: ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'],
        message:
          'Automated WhatsApp Cloud API delivery is unavailable because WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID are not configured on the server. Use Manual Confirmation Mode (wa.me link) instead.',
      };
    }

    const toDigits = normalizePhoneE164Digits(request.targetFacilityPhone);
    const resp = await fetch(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: toDigits,
          type: 'text',
          text: { body: request.preparedMessage },
        }),
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return {
        ok: false,
        statusCode: 502,
        errorCode: 'PROVIDER_DELIVERY_FAILED',
        requiredEnvVars: ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'],
        message: `WhatsApp Cloud API returned HTTP ${resp.status}: ${errText.slice(0, 180)}`,
      };
    }

    const data = (await resp.json()) as { messages?: Array<{ id?: string }> };
    const messageId = data.messages?.[0]?.id ?? `wa-${Date.now()}`;
    return {
      ok: true,
      messageId,
      detail: `Dispatched via WhatsApp Cloud API (Message ID: ${messageId}).`,
    };
  }

  if (channel === 'email') {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const fromEmail = process.env.EMERGENCY_FROM_EMAIL?.trim();
    if (!apiKey || !fromEmail) {
      return {
        ok: false,
        statusCode: 503,
        errorCode: 'PROVIDER_NOT_CONFIGURED',
        requiredEnvVars: ['RESEND_API_KEY', 'EMERGENCY_FROM_EMAIL'],
        message:
          'Automated Email dispatch is unavailable because RESEND_API_KEY and EMERGENCY_FROM_EMAIL are not configured on the server. Use Manual Confirmation Mode (mailto link) instead.',
      };
    }

    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [request.targetFacilityEmail],
        subject: `URGENT MEDICINE AVAILABILITY REQUEST: ${request.medicineName} (${request.requestingHospitalName})`,
        text: request.preparedMessage,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return {
        ok: false,
        statusCode: 502,
        errorCode: 'PROVIDER_DELIVERY_FAILED',
        requiredEnvVars: ['RESEND_API_KEY', 'EMERGENCY_FROM_EMAIL'],
        message: `Resend Email API returned HTTP ${resp.status}: ${errText.slice(0, 180)}`,
      };
    }

    const data = (await resp.json()) as { id?: string };
    const messageId = data.id ?? `resend-${Date.now()}`;
    return {
      ok: true,
      messageId,
      detail: `Dispatched via Resend Email API (Email ID: ${messageId}).`,
    };
  }

  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const auth = process.env.TWILIO_AUTH_TOKEN?.trim();
  const fromNum = process.env.TWILIO_FROM_NUMBER?.trim();
  if (!sid || !auth || !fromNum) {
    return {
      ok: false,
      statusCode: 503,
      errorCode: 'PROVIDER_NOT_CONFIGURED',
      requiredEnvVars: [
        'TWILIO_ACCOUNT_SID',
        'TWILIO_AUTH_TOKEN',
        'TWILIO_FROM_NUMBER',
      ],
      message:
        'Automated SMS dispatch is unavailable because TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER are not configured on the server. Use Manual Confirmation Mode instead.',
    };
  }

  const form = new URLSearchParams({
    To: request.targetFacilityPhone,
    From: fromNum,
    Body: request.preparedMessage.slice(0, 1500),
  });
  const basicAuth = Buffer.from(`${sid}:${auth}`).toString('base64');
  const resp = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(8000),
    }
  );

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    return {
      ok: false,
      statusCode: 502,
      errorCode: 'PROVIDER_DELIVERY_FAILED',
      requiredEnvVars: [
        'TWILIO_ACCOUNT_SID',
        'TWILIO_AUTH_TOKEN',
        'TWILIO_FROM_NUMBER',
      ],
      message: `Twilio SMS API returned HTTP ${resp.status}: ${errText.slice(0, 180)}`,
    };
  }

  const data = (await resp.json()) as { sid?: string };
  const messageId = data.sid ?? `twilio-${Date.now()}`;
  return {
    ok: true,
    messageId,
    detail: `Dispatched via Twilio SMS API (SID: ${messageId}).`,
  };
}

export async function sendAutomatedEmergencyMessage(
  requestId: string,
  channel: 'whatsapp' | 'email' | 'sms',
  actor = 'Pre-authorized Automation Policy'
): Promise<{
  error?: string;
  errorCode?: string;
  requiredEnvVars?: string[];
  manualFallbackSupported?: boolean;
  statusCode?: number;
  request?: EmergencyRequestRecord;
}> {
  const existing = getEmergencyRequestById(requestId);
  if (!existing) {
    return { statusCode: 404, error: `Emergency request "${requestId}" was not found.` };
  }

  if (existing.status === 'Rejected' || existing.status === 'Completed') {
    return {
      statusCode: 400,
      error: `Cannot send automated message for "${existing.status}" emergency request.`,
    };
  }

  const config = getEmergencyAutomationConfigState();
  if (!config.enabled) {
    return {
      statusCode: 403,
      errorCode: 'AUTOMATION_DISABLED',
      manualFallbackSupported: true,
      error:
        'Pre-authorized automatic sending is currently disabled in Emergency Automation Policy. Enable pre-authorization or use Manual Confirmation Mode.',
    };
  }

  if (!config.allowedPriorities.includes(existing.priority)) {
    return {
      statusCode: 403,
      errorCode: 'PRIORITY_NOT_AUTHORIZED',
      manualFallbackSupported: true,
      error: `Automated dispatch is restricted to [${config.allowedPriorities.join(', ')}] priority shortages; this request is "${existing.priority}".`,
    };
  }

  if (
    (channel === 'whatsapp' || channel === 'sms') &&
    (existing.targetFacilityPhone === 'Information unavailable' ||
      normalizePhoneE164Digits(existing.targetFacilityPhone).length < 7)
  ) {
    return {
      statusCode: 400,
      errorCode: 'UNVERIFIED_CONTACT',
      manualFallbackSupported: false,
      error: `Cannot automatically send ${channel.toUpperCase()} message: ${existing.targetFacilityName} has no verified public phone number.`,
    };
  }

  if (
    channel === 'email' &&
    (existing.targetFacilityEmail === 'Information unavailable' ||
      !existing.targetFacilityEmail.includes('@'))
  ) {
    return {
      statusCode: 400,
      errorCode: 'UNVERIFIED_CONTACT',
      manualFallbackSupported: false,
      error: `Cannot automatically send Email: ${existing.targetFacilityName} has no verified public email address.`,
    };
  }

  // Enforce duplicate prevention cooldown per (itemId, targetFacilityId, channel)
  const cooldownMs = config.cooldownMinutes * 60 * 1000;
  const nowMs = Date.now();
  const allRequests = getAllEmergencyRequests();
  const recentDuplicate = allRequests.find((r) => {
    if (r.itemId !== existing.itemId || r.targetFacilityId !== existing.targetFacilityId) {
      return false;
    }
    return r.auditTrail.some((entry) => {
      if (entry.channel !== channel) return false;
      if (
        entry.action !== 'Automated Message Sent' &&
        entry.action !== 'Manual Contact Initiated'
      ) {
        return false;
      }
      const entryTime = Date.parse(entry.timestamp);
      return Number.isFinite(entryTime) && nowMs - entryTime < cooldownMs;
    });
  });

  if (recentDuplicate) {
    return {
      statusCode: 409,
      errorCode: 'DUPLICATE_COOLDOWN_ACTIVE',
      manualFallbackSupported: true,
      error: `Duplicate message blocked: ${existing.targetFacilityName} was already contacted via ${channel} for ${existing.medicineName} within the ${config.cooldownMinutes}-minute cooldown window (${recentDuplicate.id}).`,
    };
  }

  // Enforce maxFacilitiesPerShortage guard
  const contactedFacilitiesForItem = new Set(
    allRequests
      .filter(
        (r) =>
          r.itemId === existing.itemId &&
          r.status !== 'Rejected' &&
          r.sentAt &&
          nowMs - Date.parse(r.sentAt) < cooldownMs
      )
      .map((r) => r.targetFacilityId)
  );
  if (
    !contactedFacilitiesForItem.has(existing.targetFacilityId) &&
    contactedFacilitiesForItem.size >= config.maxFacilitiesPerShortage
  ) {
    return {
      statusCode: 429,
      errorCode: 'FACILITY_LIMIT_REACHED',
      manualFallbackSupported: true,
      error: `Maximum facilities per shortage (${config.maxFacilitiesPerShortage}) reached within the active cooldown window.`,
    };
  }

  // Enforce hourly rate limit
  const oneHourAgo = nowMs - 60 * 60 * 1000;
  while (
    automatedSendTimestamps.length > 0 &&
    automatedSendTimestamps[0] < oneHourAgo
  ) {
    automatedSendTimestamps.shift();
  }
  if (automatedSendTimestamps.length >= config.maxMessagesPerHour) {
    return {
      statusCode: 429,
      errorCode: 'RATE_LIMIT_EXCEEDED',
      manualFallbackSupported: true,
      error: `Hourly automated emergency message cap (${config.maxMessagesPerHour}/hour) reached. Use Manual Confirmation Mode or wait before retrying.`,
    };
  }

  const dispatchResult = await dispatchRealProviderMessage({
    channel,
    request: existing,
  });

  const nowIso = new Date().toISOString();

  if (dispatchResult.ok === false) {
    const updated = updateEmergencyRequestRecord(requestId, (cur) => ({
      ...cur,
      contactMethod: channel,
      mode: 'Pre-authorized Automatic',
      providerDeliveryConfirmed: false,
      providerNote: dispatchResult.message,
      updatedAt: nowIso,
      auditTrail: [
        ...cur.auditTrail,
        {
          timestamp: nowIso,
          actor,
          action:
            dispatchResult.errorCode === 'PROVIDER_NOT_CONFIGURED'
              ? 'Automated Send Blocked — Provider Unconfigured'
              : 'Automated Send Failed',
          channel,
          detail: dispatchResult.message,
        },
      ],
    }));

    return {
      statusCode: dispatchResult.statusCode,
      errorCode: dispatchResult.errorCode,
      requiredEnvVars: dispatchResult.requiredEnvVars,
      manualFallbackSupported: true,
      error: dispatchResult.message,
      request: updated,
    };
  }

  automatedSendTimestamps.push(nowMs);
  const updated = updateEmergencyRequestRecord(requestId, (cur) => ({
    ...cur,
    contactMethod: channel,
    mode: 'Pre-authorized Automatic',
    status: 'Sent',
    availabilityStatus: 'Awaiting Confirmation',
    providerMessageId: dispatchResult.messageId,
    providerDeliveryConfirmed: true,
    providerNote: dispatchResult.detail,
    sentAt: nowIso,
    updatedAt: nowIso,
    auditTrail: [
      ...cur.auditTrail,
      {
        timestamp: nowIso,
        actor,
        action: 'Automated Message Sent',
        channel,
        detail: dispatchResult.detail,
      },
    ],
  }));

  return { request: updated };
}

export function recordEmergencyFacilityResponse(
  requestId: string,
  payload: {
    outcome: 'Availability Confirmed' | 'Unavailable';
    confirmedAvailableQuantity?: number;
    confirmedExpiryDate?: string;
    confirmedUnitPrice?: number;
    note?: string;
    actor?: string;
  }
): { error?: string; statusCode?: number; request?: EmergencyRequestRecord } {
  const existing = getEmergencyRequestById(requestId);
  if (!existing) {
    return { statusCode: 404, error: `Emergency request "${requestId}" was not found.` };
  }
  if (existing.status === 'Rejected' || existing.status === 'Completed') {
    return {
      statusCode: 400,
      error: `Cannot update facility response on a "${existing.status}" request.`,
    };
  }

  const now = new Date().toISOString();
  const actor = (payload.actor ?? 'Authorized Hospital Coordinator').trim();

  if (payload.outcome === 'Availability Confirmed') {
    const qty = Number(payload.confirmedAvailableQuantity);
    if (!Number.isFinite(qty) || !Number.isInteger(qty) || qty <= 0) {
      return {
        statusCode: 400,
        error:
          'confirmedAvailableQuantity must be a positive whole number when Availability Confirmed is recorded.',
      };
    }

    const expiryDate =
      typeof payload.confirmedExpiryDate === 'string' &&
      payload.confirmedExpiryDate.trim()
        ? payload.confirmedExpiryDate.trim()
        : null;

    const unitPrice =
      payload.confirmedUnitPrice !== undefined &&
      payload.confirmedUnitPrice !== null &&
      payload.confirmedUnitPrice !== ('' as unknown as number)
        ? Number(payload.confirmedUnitPrice)
        : null;

    if (unitPrice !== null && (!Number.isFinite(unitPrice) || unitPrice <= 0)) {
      return {
        statusCode: 400,
        error: 'confirmedUnitPrice, when provided, must be a positive number.',
      };
    }

    const updated = updateEmergencyRequestRecord(requestId, (cur) => ({
      ...cur,
      status: 'Availability Confirmed',
      availabilityStatus: 'Stock Confirmed',
      confirmedAvailableQuantity: qty,
      confirmedExpiryDate: expiryDate,
      confirmedUnitPrice: unitPrice !== null ? Number(unitPrice.toFixed(2)) : null,
      respondedAt: now,
      updatedAt: now,
      auditTrail: [
        ...cur.auditTrail,
        {
          timestamp: now,
          actor,
          action: 'Facility Confirmed Availability',
          detail: `${cur.targetFacilityName} confirmed ${qty} ${cur.unit} of ${cur.medicineName}${
            expiryDate ? ` (Expiry: ${expiryDate})` : ''
          }${unitPrice !== null ? ` @ $${unitPrice.toFixed(2)}/${cur.unit}` : ''}. ${
            payload.note?.trim() ?? ''
          }`.trim(),
        },
      ],
    }));
    return { request: updated };
  }

  const updated = updateEmergencyRequestRecord(requestId, (cur) => ({
    ...cur,
    status: 'Unavailable',
    availabilityStatus: 'Stock Unavailable',
    confirmedAvailableQuantity: 0,
    respondedAt: now,
    updatedAt: now,
    auditTrail: [
      ...cur.auditTrail,
      {
        timestamp: now,
        actor,
        action: 'Facility Reported Stock Unavailable',
        detail:
          payload.note?.trim() ||
          `${cur.targetFacilityName} reported ${cur.medicineName} is currently unavailable. Escalate to the next closest facility.`,
      },
    ],
  }));
  return { request: updated };
}

export function closeOrRejectEmergencyRequest(
  requestId: string,
  nextStatus: 'Completed' | 'Rejected',
  actor = 'Authorized Hospital Coordinator',
  note?: string
): { error?: string; statusCode?: number; request?: EmergencyRequestRecord } {
  const existing = getEmergencyRequestById(requestId);
  if (!existing) {
    return { statusCode: 404, error: `Emergency request "${requestId}" was not found.` };
  }

  const now = new Date().toISOString();
  const updated = updateEmergencyRequestRecord(requestId, (cur) => ({
    ...cur,
    status: nextStatus,
    updatedAt: now,
    auditTrail: [
      ...cur.auditTrail,
      {
        timestamp: now,
        actor,
        action:
          nextStatus === 'Completed'
            ? 'Emergency Request Completed'
            : 'Emergency Request Rejected',
        detail:
          note?.trim() ||
          `Request marked as ${nextStatus} by ${actor}.`,
      },
    ],
  }));
  return { request: updated };
}

export function createProcurementFromEmergency(
  requestId: string,
  input?: {
    requestedQuantity?: number;
    notes?: string;
    actor?: string;
  }
): {
  error?: string;
  statusCode?: number;
  order?: ProcurementOrderRecord;
  request?: EmergencyRequestRecord;
} {
  const existing = getEmergencyRequestById(requestId);
  if (!existing) {
    return { statusCode: 404, error: `Emergency request "${requestId}" was not found.` };
  }

  if (existing.status !== 'Availability Confirmed') {
    return {
      statusCode: 400,
      error: `Only "Availability Confirmed" emergency requests can create a Stage 9 procurement request (current status: ${existing.status}).`,
    };
  }

  const qty =
    typeof input?.requestedQuantity === 'number' && input.requestedQuantity > 0
      ? Math.round(input.requestedQuantity)
      : existing.confirmedAvailableQuantity && existing.confirmedAvailableQuantity > 0
      ? Math.min(existing.requiredQuantity, existing.confirmedAvailableQuantity)
      : existing.requiredQuantity;

  const orderRes = createExternalSupplyProcurementOrder({
    itemId: existing.itemId,
    emergencyRequestId: existing.id,
    externalFacilityId: existing.targetFacilityId,
    externalFacilityName: existing.targetFacilityName,
    requestedQuantity: qty,
    confirmedUnitPrice: existing.confirmedUnitPrice,
    notes: input?.notes,
  });

  if (orderRes.error || !orderRes.order) {
    return { statusCode: orderRes.statusCode ?? 400, error: orderRes.error };
  }

  const now = new Date().toISOString();
  const actor = (input?.actor ?? 'Authorized Hospital Coordinator').trim();
  const updatedReq = updateEmergencyRequestRecord(requestId, (cur) => ({
    ...cur,
    linkedProcurementOrderId: orderRes.order!.id,
    status: 'Completed',
    updatedAt: now,
    auditTrail: [
      ...cur.auditTrail,
      {
        timestamp: now,
        actor,
        action: 'Stage 9 Procurement Request Created',
        detail: `Created Stage 9 external supply procurement order ${orderRes.order!.id} for ${qty} ${cur.unit} from ${cur.targetFacilityName}. Inventory remains unchanged until Stage 9 receipt.`,
      },
    ],
  }));

  return { order: orderRes.order, request: updatedReq };
}
