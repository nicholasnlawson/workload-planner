// Flagging critical medicines (in unreviewed items) and high-risk
// conditions (in past medical history): name and alias matching, dose
// units, each exception rule, and the misspelling allowance.
import { describe, expect, it } from "vitest";
import {
  createState,
  criticalMeds,
  doseIn,
  editDistance,
  findTerm,
  highRiskConditions,
  parseDose,
  setConditions,
  setCritical,
  type ReviewItem,
} from "../../src/core";

const rx = (
  med: string,
  dose = "",
  type = "SCH",
  directions = "",
): ReviewItem => ({
  ward: "W1",
  bed: "1",
  mrn: "",
  px: new Date(2026, 10, 1),
  type,
  med,
  dose,
  directions,
});
const crit = (list: unknown[]) => {
  const s = createState();
  setCritical(s, list, null);
  return {
    s,
    flag: (...items: ReviewItem[]) =>
      criticalMeds(s, items).map((r) => [
        r.c.name,
        r.hits.length,
        r.skipped.length,
      ]),
  };
};

describe("parseDose / doseIn", () => {
  it("reads numbers, ranges, commas and units (plural s dropped)", () => {
    expect(parseDose("40 MG")).toMatchObject({ nums: [40], unit: "MG" });
    expect(parseDose("1-2 TABLETS")).toMatchObject({
      nums: [1, 2],
      unit: "TABLET",
    });
    expect(parseDose("1,000 UNITS")).toMatchObject({
      nums: [1000],
      unit: "UNIT",
    });
    expect(parseDose(".5mg")).toMatchObject({ nums: [0.5], unit: "MG" });
    expect(parseDose("2.5 – 5 MG")).toMatchObject({
      nums: [2.5, 5],
      unit: "MG",
    });
    expect(parseDose("AS DIRECTED")).toBeNull();
    expect(parseDose("")).toBeNull();
  });
  it("converts between units of the same kind only", () => {
    const mg = parseDose("1 MG")!;
    expect(doseIn(parseDose("500 MICROGRAM")!, mg)).toEqual([0.5]);
    expect(doseIn(parseDose("2 G")!, mg)).toEqual([2000]);
    expect(doseIn(parseDose("1 L")!, parseDose("1 ML")!)).toEqual([1000]);
    expect(doseIn(parseDose("5 ML")!, mg)).toBeNull();
    expect(doseIn(parseDose("1 TABLET")!, mg)).toBeNull();
    expect(doseIn(parseDose("1 TABLET")!, "")).toEqual([1]);
  });
});

describe("critical medicines", () => {
  it("names and aliases match as whole words, any case", () => {
    const { flag } = crit([
      { name: "Warfarin", aliases: ["Marevan"] },
      "Insulin",
    ]);
    expect(flag(rx("WARFARIN 1 MG Tablet"), rx("marevan 3 mg"))).toEqual([
      ["Warfarin", 2, 0],
    ]);
    expect(flag(rx("Insulin Glargine (Lantus)"))).toEqual([["Insulin", 1, 0]]);
    expect(flag(rx("Warfarinx"), rx("Proinsulin"))).toEqual([]);
  });
  it("a number doesn't match inside a decimal", () => {
    const { flag } = crit([{ name: "Drug 4" }]);
    expect(flag(rx("Drug 4 MG"))).toEqual([["Drug 4", 1, 0]]);
    expect(flag(rx("Drug 4.5 MG"))).toEqual([]);
  });
  it("only the drug name is searched, not the directions", () => {
    const { flag } = crit(["Warfarin"]);
    expect(flag(rx("Apixaban", "5 MG", "SCH", "stop warfarin"))).toEqual([]);
  });

  describe("exceptions", () => {
    const enox = (rule: string, value: string) =>
      crit([{ name: "Enoxaparin", exceptions: [{ rule, value }] }]).flag;
    it("dose at or below (in any mass unit; a range only if all of it is)", () => {
      const f = enox("doseAtMost", "40 MG");
      expect(f(rx("Enoxaparin", "40 MG"))).toEqual([["Enoxaparin", 0, 1]]);
      expect(f(rx("Enoxaparin", "40000 MICROGRAM"))).toEqual([
        ["Enoxaparin", 0, 1],
      ]);
      expect(f(rx("Enoxaparin", "40.5 MG"))).toEqual([["Enoxaparin", 1, 0]]);
      expect(f(rx("Enoxaparin", "20-60 MG"))).toEqual([["Enoxaparin", 1, 0]]);
      // A dose that can't be compared is flagged
      expect(f(rx("Enoxaparin", "0.4 ML"))).toEqual([["Enoxaparin", 1, 0]]);
      expect(f(rx("Enoxaparin", ""))).toEqual([["Enoxaparin", 1, 0]]);
    });
    it("dose at or above", () => {
      const f = enox("doseAtLeast", "1 G");
      expect(
        f(rx("Enoxaparin", "1000 MG"), rx("Enoxaparin", "999 MG")),
      ).toEqual([["Enoxaparin", 1, 1]]);
      expect(f(rx("Enoxaparin", "1-2 G"))).toEqual([["Enoxaparin", 0, 1]]);
    });
    it("prescription type is (any of a list)", () => {
      const f = enox("typeIs", "prn, once");
      expect(
        f(
          rx("Enoxaparin", "", "PRN"),
          rx("Enoxaparin", "", "ONCE"),
          rx("Enoxaparin", "", "SCH"),
        ),
      ).toEqual([["Enoxaparin", 1, 2]]);
    });
    it("drug name / full prescription contains or lacks words", () => {
      expect(
        enox("nameHas", "Syringe")(
          rx("Enoxaparin Syringe"),
          rx("Enoxaparin Vial"),
        ),
      ).toEqual([["Enoxaparin", 1, 1]]);
      expect(
        enox("nameLacks", "Syringe")(
          rx("Enoxaparin Syringe"),
          rx("Enoxaparin Vial"),
        ),
      ).toEqual([["Enoxaparin", 1, 1]]);
      expect(
        enox("rxHas", "at night")(rx("Enoxaparin", "", "SCH", "AT  NIGHT")),
      ).toEqual([["Enoxaparin", 0, 1]]);
      expect(enox("rxLacks", "PRN")(rx("Enoxaparin", "", "PRN"))).toEqual([
        ["Enoxaparin", 1, 0],
      ]);
    });
    it("rules that can't be understood are listed and ignored", () => {
      const { s, flag } = crit([
        {
          name: "Enoxaparin",
          exceptions: [
            { rule: "doseAtMost", value: "20-40 MG" },
            { rule: "nope", value: "x" },
            { rule: "nameHas", value: " , " },
          ],
        },
      ]);
      expect(s.critProblems).toHaveLength(3);
      expect(s.critical[0].exceptions).toEqual([]);
      expect(flag(rx("Enoxaparin", "20 MG"))).toEqual([["Enoxaparin", 1, 0]]);
    });
  });

  it("entries without a name are left out", () => {
    const { s } = crit([{ name: " " }, null, "Warfarin"]);
    expect(s.critical.map((c) => c.name)).toEqual(["Warfarin"]);
  });
});

describe("high-risk conditions", () => {
  const conds = (list: unknown[]) => {
    const s = createState();
    setConditions(s, list, null);
    return (...lines: string[]) =>
      highRiskConditions(s, lines).map((r) => [
        r.c.name,
        r.hits.map((h) => [h.line, h.fuzzy]),
        r.skipped.length,
      ]);
  };

  it("ignores case, punctuation, apostrophes and a plural s", () => {
    const f = conds([{ name: "Parkinson's disease", aliases: ["PD"] }]);
    for (const line of [
      "parkinsons disease",
      "PARKINSON DISEASE",
      "Parkinson’s Disease - on Sinemet",
      "Hx: PD",
    ])
      expect(f(line), line).toEqual([
        ["Parkinson's disease", [[line, false]], 0],
      ]);
    expect(f("Parkinson")).toEqual([]);
  });

  it("allows one typing mistake in words of 6+ letters, two in 9+, first letter right", () => {
    const f = conds(["Epilepsy", "Myasthenia gravis", "Addison"]);
    expect(f("Epilepsey")).toEqual([["Epilepsy", [["Epilepsey", true]], 0]]);
    expect(f("Eplipesy")).toEqual([]);
    expect(f("Myastenia gravis")[0][1]).toEqual([["Myastenia gravis", true]]);
    expect(f("Myasthnia grvis")).toEqual([]);
    expect(f("Pilepsy")).toEqual([]);
    expect(f("Addisonn")[0][1]).toEqual([["Addisonn", true]]);
    expect(f("Adisson")).toEqual([]);
  });

  it("short words and numbers must match exactly (type 1 isn't type 2)", () => {
    const f = conds(["Type 1 diabetes", "COPD"]);
    expect(f("Type 1 diabetes - insulin pump")[0][1]).toEqual([
      ["Type 1 diabetes - insulin pump", false],
    ]);
    expect(f("Type 2 diabetes")).toEqual([]);
    expect(f("COPF")).toEqual([]);
  });

  it("prefers an exact match when the line has both", () => {
    const s = createState();
    setConditions(s, ["Epilepsy"], null);
    const [r] = highRiskConditions(s, ["Epilepsey, epilepsy"]);
    expect(r.hits[0]).toMatchObject({ fuzzy: false, text: "epilepsy" });
  });

  it("history line exceptions", () => {
    const f = conds([
      {
        name: "Diabetes",
        exceptions: [{ rule: "lineHas", value: "diet controlled, resolved" }],
      },
    ]);
    expect(f("Diabetes - diet controlled", "Diabetes")).toEqual([
      ["Diabetes", [["Diabetes", false]], 1],
    ]);
  });

  it("findTerm and editDistance", () => {
    expect(
      findTerm(["heart", "failure"], ["chronic", "heart", "failure"]),
    ).toEqual({
      fuzzy: false,
      text: "heart failure",
    });
    expect(findTerm(["heart", "failure"], ["heart"])).toBeNull();
    expect(editDistance("abcdef", "abcdef", 1)).toBe(0);
    expect(editDistance("abcdef", "abdcef", 1)).toBe(1);
    expect(editDistance("abcdef", "abcxyz", 1)).toBe(2);
    expect(editDistance("abc", "abcdef", 1)).toBe(2);
  });
});
