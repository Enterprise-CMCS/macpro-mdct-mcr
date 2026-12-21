/**
 * If there are feature flags, export the report JSON as the flag name,
 * matching how it is named in LaunchDarkly.
 *
 * Example:
 * export { reportTypeReportJson as myFeatureFlag } from "./myFeatureFlag";
 *
 * If there are no feature flags, use: export default {};
 */

export { mcparReportJson as feb2027Release } from "./feb2027Release";
