import { EntityShape, FieldValue, ReportShape } from "types";
import { validNAValues } from "utils";

// Warning rules must remain pure functions with no React dependencies.
// This ensures they can be called from either useFieldWarning or
// the custom resolver in Phase 3 without modification.

export interface WarningContext {
  report?: ReportShape;
  selectedEntity?: EntityShape;
  formValues?: Record<string, FieldValue | null | undefined>;
}

export type WarningRule = (
  value: FieldValue | null | undefined,
  context: WarningContext
) => string | null;

// Helper to parse a number from a field value, handling comma-formatted numbers
const parseNumber = (value: FieldValue | null | undefined): number | null => {
  if (!value) return null;
  const num = Number(String(value).replaceAll(",", ""));
  return isNaN(num) ? null : num;
};

// Helper to parse a date from a field value
const parseDate = (value: FieldValue | null | undefined): Date | null => {
  if (!value) return null;
  const date = new Date(value as string);
  return isNaN(date.getTime()) ? null : date;
};

// Comparator types and map
type Comparator = ">" | ">=" | "<" | "<=";
const comparatorMap: Record<Comparator, (a: number, b: number) => boolean> = {
  ">": (a, b) => a > b,
  ">=": (a, b) => a >= b,
  "<": (a, b) => a < b,
  "<=": (a, b) => a <= b,
};

// Helper for simple number threshold warnings
const compareNumber = (
  value: FieldValue | null | undefined,
  limit: number,
  comparator: Comparator,
  message: string
): string | null => {
  const num = parseNumber(value);
  if (num === null) return null;
  return comparatorMap[comparator](num, limit) ? message : null;
};

// Helper for per-1000-enrollees warnings
const compareNumberPer1000 = (
  value: FieldValue | null | undefined,
  limit: number,
  comparator: Comparator,
  context: WarningContext
): string | null => {
  const num = parseNumber(value);
  if (num === null) return null;
  const enrollment = parseNumber(context.selectedEntity?.plan_enrollment);
  if (enrollment === null || enrollment === 0) return null;
  const per1000 = (num / enrollment) * 1000;
  const isHigh = comparator === ">" || comparator === ">=";
  return comparatorMap[comparator](per1000, limit)
    ? `The value reported in this field appears ${isHigh ? "higher" : "lower"} than expected based on the plan enrollment reported in D1.I.1: ${enrollment.toLocaleString()}. Review both responses. If they are accurate, no action is needed.`
    : null;
};

// D1.X.9a/9b: reporting period should span exactly 12 months, end date inclusive
// (01/01/2023 to 12/31/2023 is 12 months; 01/01/2024 is not). Confirmed by the BOs.
export const isNotTwelveMonthPeriod = (
  start: FieldValue | null | undefined,
  end: FieldValue | null | undefined
): boolean => {
  const startDate = parseDate(start);
  const endDate = parseDate(end);
  if (!startDate || !endDate) return false;
  const expectedEnd = new Date(startDate);
  expectedEnd.setFullYear(expectedEnd.getFullYear() + 1);
  expectedEnd.setDate(expectedEnd.getDate() - 1);
  return expectedEnd.getTime() !== endDate.getTime();
};

// Messages shared by several number threshold rules (fields noted for each)
// B.XIII.1b, B.XIII.2b
const priorAuthMaxTimeframeMessage =
  "The maximum timeframe entered for prior authorization decisions appears longer than expected. Review this response. If it is accurate, no action is needed.";
// D1.XIII.9, D1.XIII.10, D1.XIII.13, D1.XIII.14
const priorAuthDecisionTimeMessage =
  "The reported time between submission of a prior authorization request and the plan’s decision appears longer than expected. Review this response. If it is accurate, no action is needed.";
// D1.III.2, D1.III.3
const percentageLowMessage =
  "The percentage reported appears unusually low. Review this response. If it is accurate, no action is needed.";
// D1.IV.4, D1.IV.13
const ltssCriticalIncidentsMessage =
  "The reported number of critical incidents involving LTSS users who previously filed an appeal or grievance appears higher than expected. Review this response. If it is accurate, no action is needed.";
// D3.VIII.6
const sanctionAmountMessage =
  "The reported sanction amount appears higher than expected. Review this amount. If it is accurate, no action is needed.";
// D1.I.2, D1.I.3
const percentageOver100Message =
  "The percentage reported is greater than 100%. Review this response. If it is accurate, no action is needed.";

// Warning rule functions — defined once per warning type
const warningRules: Record<string, WarningRule> = {
  // DATE WARNINGS
  DATE_BEFORE_2020: (value) => {
    const date = parseDate(value);
    if (!date) return null;
    return date < new Date("2020-01-01")
      ? "Dates prior to 2020 are not expected in this field. Review the date entered. If it is accurate, no action is needed."
      : null;
  },

  // A.5a/b and D1.X.9a/b are reporting period dates, so the wording says so
  REPORTING_PERIOD_DATE_BEFORE_2020: (value) => {
    const date = parseDate(value);
    if (!date) return null;
    return date < new Date("2020-01-01")
      ? "Dates prior to 2020 are not expected in this field. Review the reporting period date entered. If it is accurate, no action is needed."
      : null;
  },

  DATE_BEFORE_2023: (value) => {
    const date = parseDate(value);
    if (!date) return null;
    return date < new Date("2023-01-01")
      ? "Dates prior to 2023 are not expected in this field. Review the date entered. If it is accurate, no action is needed."
      : null;
  },

  // NUMBER WARNINGS
  DIVISIBLE_BY_1000: (value) => {
    const num = parseNumber(value);
    if (num === null || num === 0) return null;
    return num % 1000 === 0
      ? "This value appears to be rounded to the nearest 1,000. If the value is accurate, no action is needed. Otherwise, enter the exact enrollment value."
      : null;
  },

  PERCENTAGE_OVER_100: (value) =>
    compareNumber(value, 100, ">", percentageOver100Message),

  NUMBER_OVER_OR_EQUAL_100: (value) =>
    compareNumber(value, 100, ">=", ltssCriticalIncidentsMessage),
  NUMBER_OVER_14: (value) =>
    compareNumber(value, 14, ">", priorAuthMaxTimeframeMessage),
  NUMBER_OVER_72: (value) =>
    compareNumber(value, 72, ">", priorAuthMaxTimeframeMessage),
  NUMBER_OVER_215000: (value) =>
    compareNumber(value, 215000, ">", sanctionAmountMessage),
  NUMBER_BELOW_75: (value) =>
    compareNumber(value, 75, "<", percentageLowMessage),
  NUMBER_BELOW_90: (value) =>
    compareNumber(value, 90, "<", percentageLowMessage),
  NUMBER_OVER_7_1: (value) =>
    compareNumber(value, 7.1, ">", priorAuthDecisionTimeMessage),
  NUMBER_OVER_7: (value) =>
    compareNumber(value, 7, ">", priorAuthDecisionTimeMessage),
  NUMBER_OVER_60: (value) =>
    compareNumber(value, 60, ">", priorAuthDecisionTimeMessage),
  NUMBER_OVER_24: (value) =>
    compareNumber(value, 24, ">", priorAuthDecisionTimeMessage),

  // PER 1000 ENROLLEES WARNINGS
  NUMBER_HIGH_PER_1000_OVER_25: (value, context) =>
    compareNumberPer1000(value, 25, ">", context), // D1.X.1
  NUMBER_HIGH_PER_1000_OVER_40: (value, context) =>
    compareNumberPer1000(value, 40, ">", context), // D1.X.2
  NUMBER_HIGH_PER_1000_OVER_35: (value, context) =>
    compareNumberPer1000(value, 35, ">", context), // D1.X.4
  NUMBER_HIGH_PER_1000_OVER_300: (value, context) =>
    compareNumberPer1000(value, 300, ">", context), // D1.XIII.4

  // D1.X.7: zero referrals is unusually low; otherwise check per 1000 enrollees
  REFERRALS_ZERO_OR_HIGH_PER_1000: (value, context) => {
    if (value === null || value === undefined) return null;
    const response = String(value).replaceAll(",", "").trim();
    if (response === "") return null;
    if (Number(response) === 0) {
      return "You reported zero for this field. Review this response and confirm that it is accurate. If zero is correct, no action is needed.";
    }
    return compareNumberPer1000(value, 3.5, ">", context);
  },

  IDENTICAL_TO_STATE_OR_PROGRAM_NAME: (value, context) => {
    if (!value) return null;
    const valueStr = String(value).trim().toLowerCase();
    const stateName = context.report?.fieldData?.stateName
      ?.trim()
      .toLowerCase();
    const programName = context.report?.programName
      ?.replace(/\d{4}-\d{2}-\d{2}t[\d:.z]+$/i, "")
      .trim()
      .toLowerCase();
    if (
      (stateName && valueStr === stateName) ||
      (programName && valueStr === programName)
    ) {
      return "The parent organization name matches the state or program name. Confirm that the correct parent organization was entered.";
    }
    return null;
  },

  // D1.X.9d: N/A and NR are accepted but flagged; otherwise compare D1.X.9c to premium revenue
  OVERPAYMENT_VS_PREMIUM_REVENUE: (value, context) => {
    if (value && validNAValues.includes(String(value).trim())) {
      return "This response is typically a numeric value. If N/A or NR is accurate, no action is needed.";
    }
    const premiumRevenue = parseNumber(value);
    if (premiumRevenue === null || premiumRevenue <= 0) return null;
    const overpayment = parseNumber(
      context.formValues?.plan_overpaymentReportingToStateDollarAmount
    );
    if (overpayment === null) return null;
    const percentage = (overpayment / premiumRevenue) * 100;
    if (percentage > 10) {
      return "The overpayment amount reported in D1.X.9c appears higher than expected relative to the premium revenue reported in this field. Review both responses. If they are accurate, no action is needed.";
    }
    if (percentage < 0.001) {
      return "The overpayment amount reported in D1.X.9c appears lower than expected relative to the premium revenue reported in this field. Review both responses. If they are accurate, no action is needed.";
    }
    return null;
  },

  // OVERPAYMENT REPORTING PERIOD WARNINGS
  // D1.X.9a / D1.X.9b: a period that is not 12 months prompts a "double-check" on
  // each date (the banner covers the pair). Shown alongside REPORTING_PERIOD_DATE_BEFORE_2020 (see the map).
  DOUBLE_CHECK_START_DATE: (value, context) =>
    isNotTwelveMonthPeriod(
      value,
      context.formValues?.plan_overpaymentReportingToStateEndDate
    )
      ? "Double-check the start date."
      : null,

  DOUBLE_CHECK_END_DATE: (value, context) =>
    isNotTwelveMonthPeriod(
      context.formValues?.plan_overpaymentReportingToStateStartDate,
      value
    )
      ? "Double-check the end date."
      : null,

  // URL WARNINGS
  // D1.XIII.1, D1.XIII.2: response should be a valid URL starting with http(s) (N/A allowed)
  URL_NOT_VALID: (value) => {
    if (!value) return null;
    const response = String(value).trim();
    if (response === "" || validNAValues.includes(response)) return null;
    try {
      const { protocol } = new URL(response);
      return protocol === "http:" || protocol === "https:"
        ? null
        : "Enter a valid web address beginning with http:// or https://";
    } catch {
      return "Enter a valid web address beginning with http:// or https://";
    }
  },
};

// Field to warning type mapping — organized by form/file location
// A field can list several warning types; each one that applies is shown, in order.
const fieldWarningMap: Record<string, string | string[]> = {
  // A - Program Information (program-information/reporting-period.ts)
  reportingPeriodStartDate: "REPORTING_PERIOD_DATE_BEFORE_2020", // A.5a
  reportingPeriodEndDate: "REPORTING_PERIOD_DATE_BEFORE_2020", // A.5b

  // B - State Level Indicators (state-level-indicators/program-characteristics.ts)
  state_statewideMedicaidEnrollment: "DIVISIBLE_BY_1000", // B.I.1
  state_statewideMedicaidManagedCareEnrollment: "DIVISIBLE_BY_1000", // B.I.2

  // B - State Level Indicators (state-level-indicators/prior-authorization.ts)
  state_stateTimeframeForStandardPriorAuthorizationDecisions: "NUMBER_OVER_14", // B.XIII.1b
  state_stateTimeframeForExpeditedPriorAuthorizationDecisions: "NUMBER_OVER_72", // B.XIII.2b

  // C - Program Level Indicators (program-level-indicators/program-characteristics.ts)
  program_enrollment: "DIVISIBLE_BY_1000", // C1.I.5

  // C - Program Level Indicators (program-level-indicators/mental-health-and-substance-use-disorder-parity.ts)
  program_whenWasTheLastParityAnalysisCoveringThisProgramCompleted:
    "DATE_BEFORE_2020", // C1.XII.8
  program_whenWasTheLastParityAnalysisForThisProgramSubmittedToCMS:
    "DATE_BEFORE_2020", // C1.XII.9
  dateStateWillRemediateThisAreaOfNoncompliance: "DATE_BEFORE_2020", // C1.XII.12c

  // D - Plan Level Indicators (plan-level-indicators/program-characteristics.ts)
  plan_parentOrganization: "IDENTICAL_TO_STATE_OR_PROGRAM_NAME", // D1.I.4
  plan_medicaidEnrollmentSharePercentage: "PERCENTAGE_OVER_100", // D1.I.2
  plan_medicaidManagedCareEnrollmentSharePercentage: "PERCENTAGE_OVER_100", // D1.I.3

  // D - Plan Level Indicators (plan-level-indicators/encounter-data-report.ts)
  plan_encounterDataSubmissionTimelinessCompliancePercentage: "NUMBER_BELOW_75", // D1.III.2
  plan_encounterDataSubmissionHipaaCompliancePercentage: "NUMBER_BELOW_90", // D1.III.3

  // D - Plan Level Indicators - Appeals (plan-level-indicators/appeals-state-fair-hearings-and-grievances/appeals-overview.ts)
  plan_ltssUserFiledCriticalIncidentsWhenPreviouslyFiledAppeal:
    "NUMBER_OVER_OR_EQUAL_100", // D1.IV.4

  // D - Plan Level Indicators - Grievances (plan-level-indicators/appeals-state-fair-hearings-and-grievances/grievances-overview.ts)
  plan_ltssUserFiledCriticalIncidentsWhenPreviouslyFiledGrievance:
    "NUMBER_OVER_OR_EQUAL_100", // D1.IV.13

  // D - Plan Level Indicators - Program Integrity (plan-level-indicators/program-integrity.ts)
  plan_dedicatedProgramIntegrityStaff: "NUMBER_HIGH_PER_1000_OVER_25", // D1.X.1
  plan_openedProgramIntegrityInvestigations: "NUMBER_HIGH_PER_1000_OVER_40", // D1.X.2
  plan_resolvedProgramIntegrityInvestigations: "NUMBER_HIGH_PER_1000_OVER_35", // D1.X.4
  plan_mfcuProgramIntegrityReferrals: "REFERRALS_ZERO_OR_HIGH_PER_1000", // D1.X.7
  plan_smaProgramIntegrityReferrals: "REFERRALS_ZERO_OR_HIGH_PER_1000", // D1.X.7
  plan_smaMfcuConcurrentProgramIntegrityReferrals:
    "REFERRALS_ZERO_OR_HIGH_PER_1000", // D1.X.7
  plan_smaMfcuAggregateProgramIntegrityReferrals:
    "REFERRALS_ZERO_OR_HIGH_PER_1000", // D1.X.7
  plan_overpaymentReportingToStateStartDate: [
    "REPORTING_PERIOD_DATE_BEFORE_2020",
    "DOUBLE_CHECK_START_DATE",
  ], // D1.X.9a
  plan_overpaymentReportingToStateEndDate: [
    "REPORTING_PERIOD_DATE_BEFORE_2020",
    "DOUBLE_CHECK_END_DATE",
  ], // D1.X.9b
  plan_overpaymentReportingToStateCorrespondingYearPremiumRevenue:
    "OVERPAYMENT_VS_PREMIUM_REVENUE", // D1.X.9d

  // D - Plan Level Indicators - Prior Authorization (plan-level-indicators/prior-authorization.ts)
  plan_urlForPriorAuthorizationDataOnPlanWebsite: "URL_NOT_VALID", // D1.XIII.1
  plan_urlForListOfAllItemsAndServicesSubjectToPriorAuthorization:
    "URL_NOT_VALID", // D1.XIII.2
  plan_averageTimeToDecisionForStandardPriorAuthorizations: "NUMBER_OVER_7_1", // D1.XIII.9
  plan_medianTimeToDecisionOnStandardPriorAuthorizations: "NUMBER_OVER_7", // D1.XIII.10
  plan_totalExpeditedPriorAuthorizationRequestsReceived:
    "NUMBER_HIGH_PER_1000_OVER_300", // D1.XIII.4
  plan_averageTimeToDecisionForExpeditedPriorAuthorizations: "NUMBER_OVER_60", // D1.XIII.13
  plan_medianTimeToDecisionOnExpeditedPriorAuthorizationRequests:
    "NUMBER_OVER_24", // D1.XIII.14

  // D - Plan Level Indicators - Sanctions (plan-level-indicators/sanctions.ts)
  sanction_dollarAmount: "NUMBER_OVER_215000", // D3.VIII.6
  sanction_assessmentDate: "DATE_BEFORE_2023", // D3.VIII.7
  sanction_remediationDate: "DATE_BEFORE_2023", // D3.VIII.8a
};

export const validateFieldWarning = ({
  fieldName,
  value,
  context = {},
  map = fieldWarningMap,
  rules = warningRules,
}: {
  fieldName: string;
  value?: FieldValue | null;
  context?: WarningContext;
  map?: Record<string, string | string[]>;
  rules?: Record<string, WarningRule>;
}): string[] =>
  [map[fieldName] ?? []]
    .flat()
    .map((warningType) => rules[warningType]?.(value, context))
    .filter((message): message is string => !!message);
