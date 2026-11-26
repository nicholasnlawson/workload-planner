// =====================================================================
// PATIENT DETAILS SECTION (MATCHING & CRITICAL MEDS)
// =====================================================================
// Builds the expandable ward-by-ward patient lists shown underneath the
// main workload table (for checking and printing).
//
// - matchReviews(w): links each unreviewed prescription item on the
//   Review List to the right patient on the Ward List. It matches by
//   hospital number (MRN) first, or falls back to bed number if no
//   hospital number is available. Any prescription that can't be matched
//   (e.g. a patient who has just moved ward or been discharged) is
//   collected in "unmatched" so a warning can be shown.
// - buildDetails(): generates the collapsible <details> table for each
//   ward, highlighting overdue reviews (>7 days) in red and flagging
//   any "CRITICAL MEDS" found in an Hx patient's unreviewed items.
import { VALID } from "./constants";
import {
  COND_RULES,
  criticalMeds,
  highRiskConditions,
  ruleText,
  rxText,
  type Rule,
} from "./lists";
import { fresh, staleIn } from "./reports";
import { cutoffHrs, cutoffsFor, cutoffText } from "./settings";
import type {
  DetailsOptions,
  Patient,
  Review,
  ReviewItem,
  State,
  Ward,
} from "./types";
import { esc, fmtDate, fmtDateTime, ms, norm } from "./util";
import {
  combined,
  dirEntry,
  findsBoarders,
  hoursIn,
  medicalBoarders,
  visibleWards,
} from "./wards";

export function matchReviews(
  s: State,
  w: Ward,
): {
  rv: Review;
  byPatient: Map<Patient, ReviewItem[]>;
  unmatched: ReviewItem[];
} | null {
  const rv = combined(s).reviews.get(w.code);
  if (!rv) return null;
  const byPatient = new Map<Patient, ReviewItem[]>(),
    unmatched: ReviewItem[] = [];
  const wardHasMrns = w.patients.some((p) => p.mrn);
  for (const it of rv.items) {
    let cands = it.mrn ? w.patients.filter((p) => p.mrn === it.mrn) : [];
    if (!cands.length && (!it.mrn || !wardHasMrns)) {
      const byBed = w.patients.filter(
        (p) => norm(p.bed) === norm(it.bed) && (!p.part || p.part === it.ward),
      );
      if (byBed.length === 1) cands = byBed;
    }
    if (!cands.length) {
      unmatched.push(it);
      continue;
    }
    const list = byPatient.get(cands[0]) || [];
    list.push(it);
    byPatient.set(cands[0], list);
  }
  return { rv, byPatient, unmatched };
}

export const stCat = (p: Patient): string =>
  !p.status ? "Hx" : VALID.includes(p.status.code) ? p.status.code : "Other";
// Past medical history for a patient: from their own ward list if it
// was a ward list with history, otherwise from any loaded ward list
// with history, matched by hospital number (or, with no hospital
// number, by ward, bed and name). null if none was found.
function historyFinder(s: State) {
  const byMrn = new Map<string, string[] | undefined>(),
    byBed = new Map<string, string[] | undefined>();
  const bedKey = (code: string, p: Patient) =>
    `${code}|${norm(p.bed)}|${norm(p.name)}`;
  for (const w of fresh(s, s.hxWards).values())
    for (const p of w.patients) {
      if (p.mrn) byMrn.set(p.mrn, p.history);
      byBed.set(bedKey(w.code, p), p.history);
    }
  return (p: Patient, code: string): string[] | null =>
    p.history ||
    (p.mrn ? byMrn.get(p.mrn) : byBed.get(bedKey(code, p))) ||
    null;
}
export function buildDetails(
  s: State,
  directorate: string,
  opts: DetailsOptions,
): string {
  const historyOf = historyFinder(s);
  const cut = cutoffsFor(s, directorate);
  return visibleWards(s, directorate)
    .filter((w): w is Ward => !w.closed)
    .map((w) => {
      const rv = combined(s).reviews.get(w.code);
      const match = matchReviews(s, w);
      const shown = w.patients.filter((p) => opts.statusShown.has(stCat(p)));
      const bords = new Set(medicalBoarders(s, w));
      // Reports saved by the Power App have no names (or hospital
      // numbers): no Patient column, and items are matched by bed
      const named = !w.patients.length || w.patients.some((p) => p.name);
      const rows = shown
        .map((p) => {
          const items = match ? match.byPatient.get(p) || [] : null;
          const over48 = items
            ? items.filter(
                (i) =>
                  ms(i.rd || (rv as Review).reportDate || w.reportDate) -
                    ms(i.px) >
                  cutoffHrs(cut.unrev, 0) * 3600e3,
              ).length
            : 0;
          const unrev = !items
            ? "&ndash;"
            : items.length
              ? `${items.length}${over48 ? ` <span class="warn">(${over48})</span>` : ""}`
              : "";
          const st = p.status;
          const days =
            st && w.reportDate
              ? Math.floor((ms(w.reportDate) - ms(st.date)) / 864e5)
              : "";
          const valid = st && VALID.includes(st.code);
          const old =
            valid &&
            ms(w.reportDate) - ms(st.date) > cutoffHrs(cut.notRv, 0) * 3600e3;
          const hrs = hoursIn(p, w);
          const status = !st
            ? ""
            : valid
              ? esc(st.code)
              : `<span class="warn" title="Not a recognised status &ndash; counted as Hx">${esc(st.code)}*</span>`;
          const hist = valid ? null : historyOf(p, p.part || w.code);
          // Hx patients: flag critical medicines among their unreviewed
          // items and in their past medical history. Each history line
          // is checked like a drug name: whole words only, with no
          // allowance for misspellings, and the exceptions still apply
          // (so e.g. "Clenil inhaler" isn't flagged as beclometasone).
          const hxItems: ReviewItem[] = (hist || []).map(
            (line) =>
              ({
                med: line,
                dose: "",
                directions: "",
                type: "",
                hx: true,
              }) as ReviewItem,
          );
          const crit = valid
            ? []
            : criticalMeds(s, [...(items || []), ...hxItems]);
          const flagged = crit.filter((r) => r.hits.length);
          const tipText = (i: ReviewItem) =>
            i.hx ? `Past medical history: ${i.med}` : rxText(i);
          const skipTip = (r: (typeof crit)[number]) =>
            r.skipped.map(
              (sk) => `${tipText(sk.item)}\n  not flagged: ${ruleText(sk.x)}`,
            );
          const skippedTip = crit
            .filter((r) => !r.hits.length)
            .flatMap(skipTip);
          const critHtml = flagged.length
            ? `<span class="crit-label">CRITICAL MEDS:</span> <span class="crit" title="${esc(
                [
                  ...flagged.flatMap((r) => [
                    ...r.hits.map(tipText),
                    ...skipTip(r),
                  ]),
                  ...skippedTip,
                ].join("\n"),
              )}">${flagged.map((r) => esc(r.c.name)).join(", ")}</span>`
            : "";
          // Hx patients: flag high-risk conditions in their past medical history
          const conds = hist ? highRiskConditions(s, hist) : [];
          const condFlagged = conds.filter((r) => r.hits.length);
          const condTip = (r: (typeof conds)[number]) => [
            ...r.hits.map((h) =>
              h.fuzzy
                ? `${h.line}\n  "${h.text}" taken as a misspelling; check`
                : h.line,
            ),
            ...r.skipped.map(
              (sk) =>
                `${sk.line}\n  not flagged: ${ruleText(sk.x, COND_RULES as Record<string, Rule<never>>)}`,
            ),
          ];
          const condSkipped = conds
            .filter((r) => !r.hits.length)
            .flatMap(condTip);
          const condHtml = condFlagged.length
            ? `<span class="cond-label"${condSkipped.length ? ` title="${esc(condSkipped.join("\n"))}"` : ""}>HIGH-RISK CONDITIONS:</span> ${condFlagged
                .map((r) => {
                  const unsure = r.hits.every((h) => h.fuzzy);
                  return `<span class="cond${unsure ? " unsure" : ""}" title="${esc(condTip(r).join("\n"))}">${esc(r.c.name)}${unsure ? "?" : ""}</span>`;
                })
                .join(", ")}`
            : "";
          // only exception-skipped medicines or conditions: show a hover-only marker
          const skipOnly = [
            ...(flagged.length ? [] : skippedTip),
            ...(condFlagged.length ? [] : condSkipped),
          ];
          const hasFlag = flagged.length || condFlagged.length;
          const flagHtml =
            [critHtml, condHtml].filter(Boolean).join("<br>") +
            (skipOnly.length
              ? `${hasFlag ? " " : ""}<span class="crit-skip" title="${esc(skipOnly.join("\n"))}">&#9432;</span>`
              : "");
          const comment = st ? esc(st.comment) : "";
          const critRow = comment && hasFlag;
          const boarder = bords.has(p)
            ? ` <span class="boarder" title="Consultant ${esc(p.consultant)} is not on the Surgeon mnemonics list">Medical boarder (${esc(p.consultant)})</span>`
            : "";
          return `<tr class="${old ? "old" : ""}"><td>${esc(p.bed)}${named ? `</td><td>${esc(p.name)}` : ""}${boarder}</td>
          <td class="c">${p.admitted && !isNaN(ms(p.admitted)) ? fmtDate(p.admitted) : ""}</td><td class="c">${valid || hrs == null ? "" : Math.floor(hrs)}</td>
          ${
            st
              ? `<td class="c">${status}</td><td class="c">${fmtDate(st.date)}</td><td class="c days">${days}</td>`
              : `<td class="c hx-req" colspan="3">Hx required</td>`
          }
          <td${critRow ? "" : ' class="comments"'}>${comment && !hasFlag ? `${comment} ${flagHtml}` : comment || flagHtml}</td><td class="c">${unrev}</td></tr>${
            critRow
              ? `<tr class="crit-row"><td colspan="${named ? 7 : 6}"></td><td class="comments">${flagHtml}</td><td></td></tr>`
              : ""
          }`;
        })
        .join("");
      const d = dirEntry(s, w.code);
      const groups = new Map<string, number>();
      for (const it of match ? match.unmatched : []) {
        const k = `${it.bed}|${it.mrn}`;
        groups.set(k, (groups.get(k) || 0) + 1);
      }
      const partsNote = w.parts
        ? ` Combined ward: ${(d?.parts ?? [])
            .map(
              (p) =>
                esc(p.display) +
                ((w.parts as string[]).includes(p.ward)
                  ? ""
                  : " (no ward list)"),
            )
            .join(", ")}.`
        : "";
      const unmatchedNote = groups.size
        ? `<div class="det-meta warn">Unreviewed items on the review list not matched to a patient on this ward list (patient may have moved or been discharged): ${[
            ...groups,
          ]
            .map(([k, n]) => {
              const [bed, mrn] = k.split("|");
              return `bed ${esc(bed || "?")}${mrn ? ` (${esc(mrn)})` : ""} &ndash; ${n} item${n > 1 ? "s" : ""}`;
            })
            .join("; ")}</div>`
        : "";
      const codes = w.parts || [w.code];
      const staleRv = staleIn(s, s.reviews, codes);
      const staleHx = staleIn(s, s.hxWards, codes);
      const rvNote =
        (rv
          ? `review list run ${fmtDateTime(rv.reportDate)} ("${esc(rv.file)}")`
          : "no review list loaded") +
        (staleRv.length
          ? ` <span class="err">(review list for ${esc(staleRv.join(", "))} ignored: not run within 1 hr of the ward list)</span>`
          : "");
      // Only mentioned once a ward list with history has been loaded
      const freshHx = fresh(s, s.hxWards);
      const hxLists = [
        ...new Set(
          codes.map((c) => freshHx.get(c)).filter((h) => h !== undefined),
        ),
      ];
      const hxNote =
        (!s.hxWards.size
          ? ""
          : hxLists.length
            ? `; past medical history from ${hxLists.map((h) => `ward list with history run ${fmtDateTime(h.reportDate)} ("${esc(h.file)}")`).join(", ")}`
            : "; no ward list with history loaded for this ward") +
        (staleHx.length
          ? ` <span class="err">(ward list with history for ${esc(staleHx.join(", "))} ignored: not run within 1 hr of the ward list)</span>`
          : "");
      const boarderKey = findsBoarders(s, w)
        ? " Medical boarder = consultant mnemonic (in brackets) not on the Surgeon mnemonics list."
        : "";
      const hxKey = s.hxWards.size
        ? " CRITICAL MEDS also include critical medicines named in a Hx patient's past medical history (exact names and aliases only)." +
          " HIGH-RISK CONDITIONS = conditions from the high-risk conditions list found in a Hx patient's past medical history (? = only found allowing for a misspelling; hover to check)."
        : "";
      return `<details class="detail-ward" data-ward="${esc(w.code)}"${opts.openWards.has(w.code) ? " open" : ""}>
        <summary><h3>${esc(d ? d.display : w.code)}${d && d.specialty ? " &ndash; " + esc(d.specialty) : ""} &ndash; ${shown.length === w.patients.length ? "" : `${shown.length} of `}${w.patients.length} patients
          <button class="btn small no-print" data-print="${esc(w.code)}">Print</button></h3></summary>
        <div class="det-meta">Ward list run ${fmtDateTime(w.reportDate)} ("${esc(w.file)}"); ${rvNote}${hxNote}.${partsNote} * = status not recognised, counted as Hx. Hrs = hours since admission (Hx patients only). Unrev. items = unreviewed items matched by ${named ? "hospital number" : "bed"}, with those &gt;${cutoffText("unrev", cut.unrev)} old in brackets. CRITICAL MEDS = medicines from the critical medicines list found in a Hx patient's unreviewed items.${hxKey}${boarderKey}</div>
        <table class="det">
          <colgroup><col style="width:${named || !shown.some((p) => bords.has(p)) ? 44 : 190}px">${named ? '<col style="width:190px">' : ""}<col style="width:62px"><col style="width:44px"><col style="width:50px"><col style="width:62px"><col style="width:40px"><col><col style="width:66px"></colgroup>
          <thead><tr><th>Bed</th>${named ? "<th>Patient</th>" : ""}<th>Admitted</th><th>Hrs</th><th>Status</th><th>Last r/v</th><th>Days ago</th><th>Comments</th><th>Unrev. items (&gt;${cutoffText("unrev", cut.unrev)})</th></tr></thead>
          <tbody>${rows}</tbody></table>${unmatchedNote}</details>`;
    })
    .join("");
}
