import { describe, expect, test } from "@jest/globals";
import {
  completionSchemaMap as schemaMap,
  endDate,
  endDateOptional,
  nested,
  error,
} from "./completionSchemas";
import * as yup from "yup";

type TestCase =
  | string
  | {
      value: any;
      description: string;
    };
const objectify = (cases: TestCase[], expected: boolean) =>
  cases.map((tc) => {
    if ("string" === typeof tc) {
      return { value: tc, description: tc, expected };
    } else if (!tc.description) {
      return { value: tc.value, description: tc.value, expected };
    } else {
      return { value: tc.value, description: tc.description, expected };
    }
  });
const accept = (cases: TestCase[]) => objectify(cases, true);
const reject = (cases: TestCase[]) => objectify(cases, false);

const emptyResponses = [
  { value: null, description: "null" },
  { value: undefined, description: "undefined" },
  { value: "", description: "empty string" },
];

const nonNumericValues = [
  "abc",
  "N",
  { value: "!@#!@%", description: "keysmash" },
];

/** All of these are greater than one */
const positiveNumbers = [
  "123",
  "123.00",
  "123..00",
  { value: "1,230", description: "large number with commas" },
  { value: "1,2,30", description: "too many commas" },
  { value: "1230", description: "large number without commas" },
  { value: "123450123..,,,.123123123123", description: "punctuation jamboree" },
];

/** All of these are less than zero */
const negativeNumbers = [
  "-123",
  "-123.00",
  "-123..00",
  { value: "-1,230", description: "large number with commas" },
  { value: "-1,2,30", description: "too many commas" },
  { value: "-1230", description: "large number without commas" },
  {
    value: "-123450123..,,,.123123123123",
    description: "punctuation jamboree",
  },
];

const notApplicableValues = [
  "N/A",
  "NA",
  "na",
  "n/a",
  "N/a",
  "Data not available",
  "NR",
  "nr",
];

const formatMMDDYYYY = new Intl.DateTimeFormat("en-US", {
  month: "2-digit",
  day: "2-digit",
  year: "numeric",
}).format;

const invalidDates = [
  "10-10-2010",
  "13/13/2013",
  "01/32/1999",
  "02/29/2025",
  "1/2",
  "00/10/2010",
  "10/00/2010",
  "10/10/0000",
  "not a date",
];

const pastDates = [
  "07/02/1964",
  "02/29/2024",
  "10/24/2025",
  // yesterday
  formatMMDDYYYY(new Date(new Date().setDate(new Date().getDate() - 1))),
];

const futureDates = [
  // tomorrow
  formatMMDDYYYY(new Date(new Date().setDate(new Date().getDate() + 1))),
  "01/19/2038", // If you're reading this in 2038, hello! Update this please.
];

/** Used to test checkboxes and radio button lists */
const choice = { key: "mock-key", value: "mock-value" };

describe("Completion schemas", () => {
  test.each([
    ...reject(emptyResponses),
    ...reject(["    "]),
    ...accept(["any nonempty string"]),
  ])("text() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.text.isValidSync(value)).toBe(expected);
  });

  test.each([...accept(emptyResponses), ...accept(["any nonempty string"])])(
    "textOptional() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.textOptional.isValidSync(value)).toBe(expected);
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...accept(negativeNumbers),
    ...accept(notApplicableValues),
  ])("number() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.number.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...accept(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...accept(negativeNumbers),
    ...accept(notApplicableValues),
  ])("numberOptional() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.numberOptional.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...reject(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...reject(negativeNumbers),
    ...accept(notApplicableValues),
    ...reject(["0", "0.0", "0.5"]),
    ...accept(["1", "1.5"]),
  ])(
    "numberNotLessThanOne() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.numberNotLessThanOne.isValidSync(value)).toBe(expected);
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...reject(negativeNumbers),
    ...accept(notApplicableValues),
    ...reject(["-0.5"]),
    ...accept(["0", "0.0", "0.5", "1", "1.5"]),
  ])(
    "numberNotLessThanZero() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.numberNotLessThanZero.isValidSync(value)).toBe(expected);
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...accept(negativeNumbers),
    ...accept(notApplicableValues),
    ...accept(["Suppressed for data privacy purposes"]),
  ])(
    "numberSuppressible() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.numberSuppressible.isValidSync(value)).toBe(expected);
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...accept(negativeNumbers),
    ...reject(notApplicableValues),
    ...accept(["suppressed", "Suppressed", " SUPPRESSED "]),
    ...reject(["Suppressed for data privacy purposes"]),
  ])(
    "numberOrSuppressed() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.numberOrSuppressed.isValidSync(value)).toBe(expected);
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...accept(negativeNumbers),
    ...accept(notApplicableValues),
    ...accept(["suppressed", "Suppressed", " SUPPRESSED "]),
    ...reject(["Suppressed for data privacy purposes"]),
  ])(
    "numberOrSuppressedOrNaNr() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.numberOrSuppressedOrNaNr.isValidSync(value)).toBe(
        expected
      );
    }
  );

  test.each([
    ...accept(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...reject(negativeNumbers),
    ...accept(notApplicableValues),
    ...reject(["-0.5"]),
    ...accept(["0", "0.0", "0.5", "1", "1.5"]),
  ])(
    "numberNotLessThanZeroOptional() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.numberNotLessThanZeroOptional.isValidSync(value)).toBe(
        expected
      );
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...accept(negativeNumbers),
    ...reject(notApplicableValues),
  ])("validNumber() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.validNumber.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...accept(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...accept(negativeNumbers),
    ...reject(notApplicableValues),
  ])(
    "validNumberOptional() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.validNumberOptional.isValidSync(value)).toBe(expected);
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...accept(negativeNumbers),
    ...reject(notApplicableValues),
  ])("validNumberNoNA() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.validNumberNoNA.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...accept(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...accept(negativeNumbers),
    ...reject(notApplicableValues),
  ])(
    "validNumberNoNAOptional() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.validNumberNoNAOptional.isValidSync(value)).toBe(
        expected
      );
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(["    "]),
    ...reject(notApplicableValues),
    ...reject(["not applicable", "unknown", "tbd", "---", "...", "!!!"]),
    ...accept(["Sample response", "abc123"]),
  ])("textNoNA() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.textNoNA.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...accept(emptyResponses),
    ...reject(["    "]),
    ...reject(["n/a", "unknown", "---"]),
    ...accept(["Sample response"]),
  ])("textNoNAOptional() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.textNoNAOptional.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...reject(emptyResponses),
    ...reject(nonNumericValues),
    ...accept(positiveNumbers),
    ...reject(negativeNumbers),
    ...reject(notApplicableValues),
    ...accept(["suppressed", "Suppressed", " SUPPRESSED "]),
    ...reject(["Suppressed for data privacy purposes"]),
  ])(
    "numberOrSuppressedNoNA() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.numberOrSuppressedNoNA.isValidSync(value)).toBe(
        expected
      );
    }
  );

  // regression: completion status must still treat a cleared/blank NoNA field
  // as incomplete, even though schemaMap.ts allows blank for data acceptance
  test.each([
    ...reject(emptyResponses),
    ...reject(["0", "-1", "abc"]),
    ...accept(["1", "1,234", "0.5", " 1,234,567"]),
  ])(
    "positiveNumberNoNA() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.positiveNumberNoNA().isValidSync(value)).toBe(expected);
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(["-1", "5.5", "abc"]),
    ...accept(["0", "5", "1,234"]),
  ])(
    "integerZeroOrGreaterNoNA() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.integerZeroOrGreaterNoNA().isValidSync(value)).toBe(
        expected
      );
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(["0", "-1", "5.5", "abc"]),
    ...accept(["1", "5", "1,234"]),
  ])(
    "integerGreaterThanZeroNoNA() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.integerGreaterThanZeroNoNA().isValidSync(value)).toBe(
        expected
      );
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(["-1", "101", "abc"]),
    ...accept(["0", "100", "50.5"]),
  ])(
    "percentageZeroToHundredNoNA() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.percentageZeroToHundredNoNA.isValidSync(value)).toBe(
        expected
      );
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(["01/01/1999"]),
    ...accept(["01/01/2000", "12/31/2020"]),
  ])(
    "dateYear2000OrLater() $description -> $expected",
    ({ value, expected }) => {
      expect(schemaMap.dateYear2000OrLater.isValidSync(value)).toBe(expected);
    }
  );

  test.each([
    ...reject(emptyResponses),
    ...reject(["not valid"]),
    ...accept(["test@example.com", "https://example.com"]),
  ])("emailOrUrlNoNA() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.emailOrUrlNoNA.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...reject(emptyResponses),
    ...reject(["not a url"]),
    ...accept(["https://example.com", "https://example.com, http://a.com"]),
  ])("urlList() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.urlList.isValidSync(value)).toBe(expected);
  });

  test.each([
    { value: [{ id: "a", name: "Sample Entity" }], expected: true },
    { value: [], expected: false },
    { value: [{ id: "a", name: "N/A" }], expected: false },
    { value: [{ id: "a", name: "" }], expected: false },
  ])("dynamicNoPlaceholder() $value -> $expected", ({ value, expected }) => {
    expect(schemaMap.dynamicNoPlaceholder.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...reject(emptyResponses),
    ...accept(["1:1", "123:123", "1,234:1.12", "0:1", "1:10,000"]),
    ...reject([
      ":",
      ":1",
      "1:",
      "1",
      "1234",
      "abc",
      "N/A",
      "abc:abc",
      ":abc",
      "abc:",
      "%@#$!ASDF",
    ]),
  ])("ratio() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.ratio.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...reject(emptyResponses),
    ...accept([
      "test@example.com",
      "test.with.dot@multi.part.domain",
      "test+folder@gmail.com",
    ]),
    ...reject(["not an email"]),
  ])("email() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.email.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...accept(emptyResponses),
    ...accept([
      "test@example.com",
      "test.with.dot@multi.part.domain",
      "test+folder@gmail.com",
    ]),
    ...reject(["not an email"]),
  ])("emailOptional $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.emailOptional.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...reject(emptyResponses),
    ...accept([
      "http://example.com",
      "https://example.com",
      "https://multi.part.domain/really/long/path?with=params&more=params",
      "ftp://file.transfer.protocol",
    ]),
    ...reject(["not a url"]),
  ])("url() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.url.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...accept(emptyResponses),
    ...accept([
      "http://example.com",
      "https://example.com",
      "https://multi.part.domain/really/long/path?with=params&more=params",
      "ftp://file.transfer.protocol",
    ]),
    ...reject(["not a url"]),
  ])("urlOptional $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.urlOptional.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...reject(emptyResponses),
    ...reject(invalidDates),
    ...accept(pastDates),
    ...accept(futureDates),
  ])("date() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.date.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...accept(emptyResponses),
    ...reject(invalidDates),
    ...accept(pastDates),
    ...accept(futureDates),
  ])("dateOptional() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.dateOptional.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...reject(emptyResponses),
    ...reject(["    "]),
    ...reject(invalidDates),
    ...reject([{ value: "01012023", description: "date without slashes" }]),
    ...accept(pastDates),
    ...accept(futureDates),
    ...accept(notApplicableValues),
  ])("dateOrNa() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.dateOrNa.isValidSync(value)).toBe(expected);
  });

  test("dateOrNa() reports an invalid date with the date-or-N/A message", () => {
    expect(() => schemaMap.dateOrNa.validateSync("not a date")).toThrow(
      error.INVALID_DATE_OR_NA
    );
  });

  test("dateOrNa() reports a blank value as required", () => {
    expect(() => schemaMap.dateOrNa.validateSync("")).toThrow(
      error.REQUIRED_GENERIC
    );
  });

  test.each([
    ...reject(emptyResponses),
    ...reject(pastDates), // reject mm/dd/yyyy dates
    ...reject(futureDates), // reject mm/dd/yyyy dates
    ...reject(["132022", "13/2022", "00/2022"]),
    ...accept(["052022", "05/2022", "01/2030"]),
  ])("dateMonthYear() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.dateMonthYear.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...reject(emptyResponses),
    ...reject(invalidDates),
    { value: "10/23/2024", description: "day before", expected: false },
    { value: "10/24/2024", description: "day of", expected: true },
    { value: "10/25/2024", description: "day after", expected: true },
  ])("endDate $description -> $expected", ({ value, expected }) => {
    const schema = yup.object().shape({
      myStartDate: schemaMap.date,
      myEndDate: endDate("myStartDate"),
    });
    const obj = {
      myStartDate: "10/24/2024",
      myEndDate: value,
    };
    expect(schema.isValidSync(obj)).toBe(expected);
  });

  test.each([
    ...accept(emptyResponses),
    ...reject(invalidDates),
    { value: "10/23/2024", description: "day before", expected: false },
    { value: "10/24/2024", description: "day of", expected: true },
    { value: "10/25/2024", description: "day after", expected: true },
  ])("endDateOptional $description -> $expected", ({ value, expected }) => {
    const schema = yup.object().shape({
      myStartDate: schemaMap.date,
      myEndDate: endDateOptional("myStartDate"),
    });
    const obj = {
      myStartDate: "10/24/2024",
      myEndDate: value,
    };
    expect(schema.isValidSync(obj)).toBe(expected);
  });

  test.each([
    ...reject(emptyResponses),
    ...reject(invalidDates),
    ...reject(pastDates),
    ...accept(futureDates),
  ])("futureDate() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.futureDate.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...reject(emptyResponses),
    ...reject(invalidDates),
    ...accept(pastDates),
    ...reject(futureDates),
  ])("pastDate() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.pastDate.isValidSync(value)).toBe(expected);
  });

  test.each([
    ...accept(emptyResponses),
    ...reject(invalidDates),
    ...accept(pastDates),
    ...reject(futureDates),
  ])("pastDateOptional() $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.pastDateOptional.isValidSync(value)).toBe(expected);
  });

  test.each([
    { value: undefined, description: "undefined", expected: false },
    { value: "", description: "empty string", expected: false },
    { value: null, description: "null", expected: false },
    { value: 1, description: "1", expected: false },
    {
      value: { label: "Select", value: "nonempty" },
      description: "object with label and value",
      expected: true,
    },
    {
      value: { label: "", value: "nonempty" },
      description: "object without label",
      expected: false,
    },
    {
      value: { label: "", value: "" },
      description: "object without label or value",
      expected: false,
    },
  ])("dropdown $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.dropdown.isValidSync(value)).toBe(expected);
  });

  test.each([
    { value: undefined, description: "undefined", expected: true },
    { value: "", description: "empty string", expected: false },
    { value: null, description: "null", expected: false },
    { value: 1, description: "1", expected: false },
    {
      value: { label: "Select", value: "nonempty" },
      description: "object with label and value",
      expected: true,
    },
    {
      value: { label: "Select", value: "" },
      description: "object with label but empty value",
      expected: true,
    },
    {
      value: { label: "", value: "nonempty" },
      description: "object without label",
      expected: false,
    },
    {
      value: { label: "", value: "" },
      description: "object without label or value",
      expected: false,
    },
  ])(
    "dropdownOptional $description -> $expected",
    async ({ value, expected }) => {
      // Our definition of dropdownOptional does not support `isValidSync`
      const result = await schemaMap.dropdownOptional.isValid(value);
      expect(result).toBe(expected);
    }
  );

  test.each([
    { value: undefined, description: "undefined", expected: false },
    { value: [], description: "empty array", expected: false },
    { value: [choice], description: "one selection", expected: true },
    { value: [choice, choice], description: "two selections", expected: true },
  ])("checkbox $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.checkbox.isValidSync(value)).toBe(expected);
  });

  test.each([
    { value: undefined, description: "undefined", expected: false },
    { value: [], description: "empty array", expected: false },
    { value: [choice], description: "one selection", expected: true },
    { value: [choice, choice], description: "two selections", expected: true },
  ])("checkboxCustom $description -> $expected", ({ value, expected }) => {
    expect(
      schemaMap
        .checkboxCustom({ errorMessage: "mock error message" })
        .isValidSync(value)
    ).toBe(expected);
  });

  test.each([
    { value: undefined, description: "undefined", expected: true },
    { value: [], description: "empty array", expected: true },
    { value: [choice], description: "one selection", expected: true },
    { value: [choice, choice], description: "two selections", expected: false },
  ])("checkboxOneOptional $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.checkboxOneOptional.isValidSync(value)).toBe(expected);
  });

  test.each([
    { value: undefined, description: "undefined", expected: true },
    { value: [], description: "empty array", expected: true },
    { value: [choice], description: "one selection", expected: true },
    { value: [choice, choice], description: "two selections", expected: true },
  ])("checkboxOptional $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.checkboxOptional.isValidSync(value)).toBe(expected);
  });

  test.each([
    { value: undefined, description: "undefined", expected: true },
    { value: true, description: "true", expected: true },
    { value: false, description: "false", expected: true },
  ])("checkboxSingle $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.checkboxSingle.isValidSync(value)).toBe(expected);
  });

  test.each([
    { value: undefined, description: "undefined", expected: false },
    { value: [], description: "empty array", expected: false },
    { value: [choice], description: "one selection", expected: true },
    { value: [choice, choice], description: "two selections", expected: false },
  ])("radio $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.radio.isValidSync(value)).toBe(expected);
  });

  test.each([
    { value: undefined, description: "undefined", expected: true },
    { value: [], description: "empty array", expected: true },
    { value: [choice], description: "one selection", expected: true },
    { value: [choice, choice], description: "two selections", expected: false },
  ])("radioOptional $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.radioOptional.isValidSync(value)).toBe(expected);
  });

  test.each([
    { value: undefined, description: "undefined", expected: false },
    { value: [], description: "empty array", expected: false },
    {
      value: [{ id: "a", name: "a" }],
      description: "one entity",
      expected: true,
    },
    {
      value: [
        { id: "a", name: "a" },
        { id: "a", name: "a" },
      ],
      description: "two entities",
      expected: true,
    },
  ])("dynamic $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.dynamic.isValidSync(value)).toBe(expected);
  });

  test.each([
    { value: undefined, description: "undefined", expected: true },
    { value: [], description: "empty array", expected: true },
    {
      value: [{ id: "a", name: "a" }],
      description: "one entity",
      expected: true,
    },
    {
      value: [
        { id: "a", name: "a" },
        { id: "a", name: "a" },
      ],
      description: "two entities",
      expected: true,
    },
  ])("dynamicOptional $description -> $expected", ({ value, expected }) => {
    expect(schemaMap.dynamicOptional.isValidSync(value)).toBe(expected);
  });

  describe("Nested field validation", () => {
    /*
     * The following tests assume a form that looks like this:
     * fields: [
     *   {
     *     id: "parentId",
     *     type: "radio",
     *     props: {
     *       label: "Got digits?",
     *       choices: [
     *         {
     *           id: "123-noo",
     *           label: "Nope, just my fingers ;)",
     *         },
     *         {
     *           id: "456-yah",
     *           label: "Yep, I have em!",
     *           children: [
     *             {
     *               id: "childId",
     *               label: "What are the digits?",
     *               type: "text",
     *               validation: {
     *                 type: "digits", // defined in the tests below
     *                 nested: true,
     *                 parentFieldName: "parentId",
     *                 parentOptionId: "yah",
     *               },
     *             },
     *           ],
     *         },
     *       ],
     *     },
     *   },
     * ]
     */

    const digits = () => yup.string().matches(/^\d+$/);

    test("Accepts a correct nested field", () => {
      const schema = yup.object().shape({
        childId: nested(() => digits(), "parentId", "yah"),
      });
      const fieldData = {
        parentId: [{ key: "456-yah" }],
        childId: "142536",
      };
      expect(schema.isValidSync(fieldData)).toBe(true);
    });

    test("Rejects an incorrect nested field", () => {
      const schema = yup.object().shape({
        childId: nested(() => digits(), "parentId", "yah"),
      });
      const fieldData = {
        parentId: [{ key: "456-yah" }],
        childId: "qwerty",
      };
      expect(schema.isValidSync(fieldData)).toBe(false);
    });

    test("Accepts a blank optional nested field", () => {
      const schema = yup.object().shape({
        childId: nested(() => digits(), "parentId", "yah"),
      });
      const fieldData = {
        parentId: [{ key: "456-yah" }],
      };
      expect(schema.isValidSync(fieldData)).toBe(true);
    });

    test("Rejects a blank required nested field", () => {
      const schema = yup.object().shape({
        childId: nested(() => digits().required(), "parentId", "yah"),
      });
      const fieldData = {
        parentId: [{ key: "456-yah" }],
      };
      expect(schema.isValidSync(fieldData)).toBe(false);
    });

    test("Accepts any nested value if the parent option does not match", () => {
      const schema = yup.object().shape({
        childId: nested(() => digits().required(), "parentId", "yah"),
      });
      const fieldData = {
        parentId: [{ key: "123-noo" }],
        childId: "qwerty",
      };
      expect(schema.isValidSync(fieldData)).toBe(true);
    });
  });
});
