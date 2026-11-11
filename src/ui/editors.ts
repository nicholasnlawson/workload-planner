// =====================================================================
// WARD DIRECTORY AND LIST EDITORS (THE PAGES)
// =====================================================================
// Powers the "Ward directory", "Critical medicines", "High-risk
// conditions" and "Surgeon mnemonics" pages.
// - Each editor works on a temporary copy ("drafts") of the list so
//   staff can add, edit, reorder, or delete rows freely without
//   affecting the planner until they click "Save".
// - If there are unsaved changes, a yellow dot appears on the page tab
//   and the browser warns before closing the window.
// - Save checks the draft first (see validateDraft) and highlights any
//   problem rows in red, then the host saves the list.
import {
  applySort,
  clean,
  draftOf,
  ED,
  esc,
  LIST_KINDS,
  loadList,
  validateDraft,
  type DraftRow,
  type ListException,
  type ListKind,
  type State,
} from "../core";
import type { MsgClass, PlannerHost } from "./host";

export interface EditorDeps {
  root: HTMLElement;
  $: <T extends HTMLElement = HTMLElement>(id: string) => T;
  state: State;
  host: PlannerHost;
  render(): void;
  askConfirm(text: string): Promise<boolean>;
}

export function setupEditors(d: EditorDeps) {
  const { root, $, state, host } = d;
  const drafts: Record<ListKind, DraftRow[]> = {
    dir: [],
    crit: [],
    cond: [],
    surg: [],
  };
  const dirty: Record<ListKind, boolean> = {
    dir: false,
    crit: false,
    cond: false,
    surg: false,
  };
  // Column sort chosen by clicking a heading on the Surgeon mnemonics
  // page ({ f, desc }); the display order only, not saved
  const edSort: Partial<Record<ListKind, { f: string; desc: boolean } | null>> =
    { surg: null };

  // Text box that wraps onto more lines as the text grows (see .grow)
  const growBox = (attrs: string, val: unknown, label: string) =>
    `<div class="grow" data-val="${esc(val)}"><textarea rows="1" ${attrs} aria-label="${label}">${esc(val)}</textarea></div>`;
  // Exceptions cell: one rule drop-down and value box per exception
  const exceptionCell = (
    r: DraftRow,
    rules: NonNullable<(typeof ED)[ListKind]["rules"]>,
  ) =>
    `<td class="exc">${(r.exceptions || [])
      .map(
        (x, j) =>
          `<div class="xrow"><select data-x="${j}" data-xf="rule" aria-label="Exception rule">${Object.entries(
            rules,
          )
            .map(
              ([k, v]) =>
                `<option value="${k}"${k === x.rule ? " selected" : ""}>${v.label}</option>`,
            )
            .join("")}</select>${growBox(
            `data-x="${j}" data-xf="value" placeholder="${esc(rules[x.rule].placeholder)}"`,
            x.value,
            "Exception value",
          )}<button type="button" class="icon del" data-act="xdel" data-x="${j}" title="Remove this exception">&times;</button></div>`,
      )
      .join(
        "",
      )}<button type="button" class="link" data-act="xadd">+ Add exception</button></td>`;

  function edSetDirty(kind: ListKind, on: boolean) {
    dirty[kind] = on;
    (
      root.querySelector(
        `header nav button[data-page="${ED[kind].page}"]`,
      ) as HTMLElement
    ).classList.toggle("unsaved", on);
    if (on) edMsg(kind, "Unsaved changes.", "warn");
  }

  function edMsg(kind: ListKind, text: string, cls: MsgClass = "") {
    const m = $(kind + "Msg");
    m.className = "ed-msg " + cls;
    m.textContent = text;
  }

  function edReset(kind: ListKind) {
    drafts[kind] = draftOf(state, kind);
    applySort(drafts[kind], edSort[kind] ?? null);
    edSetDirty(kind, false);
    $(kind + "Errs").innerHTML = "";
    edRender(kind);
  }

  function edRender(kind: ListKind, bad = new Set<number>()) {
    const { fields, ordered, label, rules, sortable } = ED[kind];
    const lists = ED[kind].lists || {};
    const rows = drafts[kind];
    const last = rows.length - 1;
    const s = edSort[kind];
    const th = (f: string, l: string) =>
      sortable
        ? `<th class="c-${f} sortable" data-sort="${f}" title="Click to sort by ${l.toLowerCase()}">${l}<span class="arrow">${s && s.f === f ? (s.desc ? "&#9660;" : "&#9650;") : "&#8597;"}</span></th>`
        : `<th class="c-${f}">${l}</th>`;
    $(kind + "Edit").innerHTML =
      `<thead><tr><th></th>${fields.map(([f, l]) => th(f, l)).join("")}${rules ? '<th class="c-exc">Exceptions (not flagged when&hellip;)</th>' : ""}<th></th></tr></thead><tbody>` +
      rows
        .map(
          (r, i) =>
            `<tr data-i="${i}" class="${bad.has(i) ? "bad" : r._new ? "new" : ""}"><td class="n">${i + 1}</td>${fields
              .map(([f, l, wrap]) =>
                wrap === "check"
                  ? `<td class="chk"><input type="checkbox" data-f="${f}"${r[f] === true ? " checked" : ""} aria-label="${l}"></td>`
                  : wrap
                    ? `<td>${growBox(`data-f="${f}"`, r[f], l)}</td>`
                    : `<td><input data-f="${f}" value="${esc(r[f])}" aria-label="${l}"${lists[f] ? ` list="${lists[f]}"` : ""}></td>`,
              )
              .join(
                "",
              )}${rules ? exceptionCell(r, rules) : ""}<td class="act">${
              ordered
                ? `<button type="button" class="icon" data-act="up" title="Move up"${i ? "" : " disabled"}>&uarr;</button><button type="button" class="icon" data-act="down" title="Move down"${i < last ? "" : " disabled"}>&darr;</button>`
                : ""
            }<button type="button" class="icon del" data-act="del" title="Delete this ${label}">&times;</button></td></tr>`,
        )
        .join("") +
      "</tbody>";
    edSuggestions(kind);
    if (kind !== "dir") listFilter(kind);
  }

  // Box suggestions (e.g. directorate, Part of, surgeon specialty): the
  // values already in use
  const edSuggestions = (kind: ListKind) =>
    Object.entries(ED[kind].lists || {}).forEach(
      ([f, id]) =>
        ($(id).innerHTML = [
          ...new Set(drafts[kind].map((r) => clean(r[f])).filter(Boolean)),
        ]
          .sort()
          .map((v) => `<option value="${esc(v)}">`)
          .join("")),
    );

  // Critical medicines / high-risk conditions / surgeon mnemonics
  // search: hide rows whose text (name, aliases, exception values,
  // specialty, mnemonic) doesn't match (and, if ticked, those without
  // exceptions)
  function listFilter(kind: ListKind) {
    const q = $<HTMLInputElement>(ED[kind].search as string)
      .value.trim()
      .toLowerCase();
    const onlyExc =
      ED[kind].onlyExc && $<HTMLInputElement>(ED[kind].onlyExc).checked;
    $(kind + "Edit")
      .querySelectorAll<HTMLTableRowElement>("tbody tr")
      .forEach((tr) => {
        const r = drafts[kind][Number(tr.dataset.i)];
        const x = r.exceptions || [];
        tr.hidden =
          !r._new &&
          ((!!onlyExc && !x.length) ||
            (!!q &&
              ![...ED[kind].fields.map(([f]) => r[f]), ...x.map((e) => e.value)]
                .join(" ")
                .toLowerCase()
                .includes(q)));
      });
  }

  async function edSave(kind: ListKind) {
    const { items, errors, bad } = validateDraft(
      kind,
      drafts[kind],
      drafts.dir,
    );
    $(kind + "Errs").innerHTML = errors.length
      ? `<ul class="err">${errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`
      : "";
    if (errors.length) {
      edRender(kind, bad);
      edMsg(kind, "Not saved: fix the rows in red first.", "err");
      return;
    }
    const r = await host.saveList(kind, items);
    if (!r.ok) {
      edMsg(kind, r.text, "err");
      return;
    }
    loadList(state, kind, items, r.label);
    edReset(kind);
    d.render();
    edMsg(kind, r.text, r.cls);
  }

  // Connects typing, button clicks (Add, Delete, Move up/down, Add/Remove
  // exception, Save, Discard, Change folder), and search filtering inside
  // the editor tables.
  for (const kind of LIST_KINDS) {
    const table = $(kind + "Edit");
    table.addEventListener("input", (e) => {
      const t = e.target as HTMLInputElement;
      const tr = t.closest<HTMLElement>("tr[data-i]");
      const { f, x, xf } = t.dataset;
      if (!tr || !(f || xf)) return;
      const r = drafts[kind][Number(tr.dataset.i)];
      // Pasted line breaks become commas
      if (/\n/.test(t.value))
        t.value = t.value.replace(/\s*\n\s*/g, ", ").replace(/^, |, $/g, "");
      if (f) r[f] = t.type === "checkbox" ? t.checked : t.value;
      else {
        const ex = (r.exceptions as ListException[])[Number(x)];
        ex[xf as keyof ListException] = t.value;
        if (xf === "rule")
          (
            (t.parentNode as HTMLElement).querySelector(
              '[data-xf="value"]',
            ) as HTMLTextAreaElement
          ).placeholder = (
            ED[kind].rules as NonNullable<(typeof ED)[ListKind]["rules"]>
          )[t.value].placeholder;
      }
      const parent = t.parentNode as HTMLElement;
      if (parent.classList.contains("grow")) parent.dataset.val = t.value;
      if (!dirty[kind]) edSetDirty(kind, true);
    });
    // The wrapping boxes hold one line of text: Enter doesn't add a new line
    table.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.target as HTMLElement).tagName === "TEXTAREA")
        e.preventDefault();
    });
    table.addEventListener("change", (e) => {
      const f = (e.target as HTMLElement).dataset.f;
      if (f && (ED[kind].lists || {})[f]) edSuggestions(kind);
    });
    table.addEventListener("click", async (e) => {
      const target = e.target as HTMLElement;
      const h = target.closest<HTMLElement>("th[data-sort]");
      if (h) {
        const cur = edSort[kind];
        edSort[kind] = {
          f: h.dataset.sort as string,
          desc: !!cur && cur.f === h.dataset.sort && !cur.desc,
        };
        applySort(drafts[kind], edSort[kind] ?? null);
        edRender(kind);
        return;
      }
      const b = target.closest<HTMLElement>("button[data-act]");
      if (!b) return;
      const i = Number((b.closest("tr") as HTMLElement).dataset.i);
      const rows = drafts[kind];
      const r = rows[i];
      if (b.dataset.act === "xadd" || b.dataset.act === "xdel") {
        if (b.dataset.act === "xadd")
          (r.exceptions ||= []).push({
            rule: Object.keys(ED[kind].rules as object)[0],
            value: "",
          });
        else (r.exceptions as unknown[]).splice(Number(b.dataset.x), 1);
        edSetDirty(kind, true);
        edRender(kind);
        const tr = table.querySelector(`tr[data-i="${i}"]`) as HTMLElement;
        (
          (b.dataset.act === "xadd"
            ? [...tr.querySelectorAll(".xrow select")].pop()
            : tr.querySelector('[data-act="xadd"]')) as HTMLElement
        ).focus();
        return;
      }
      if (b.dataset.act === "del") {
        const name = kind === "dir" ? r.ward : r.name;
        if (
          clean(name) &&
          !(await d.askConfirm(
            `Delete ${clean(name)}? (Not saved until you click Save.)`,
          ))
        )
          return;
        rows.splice(i, 1);
      } else {
        const j = b.dataset.act === "up" ? i - 1 : i + 1;
        [rows[i], rows[j]] = [rows[j], rows[i]];
      }
      edSetDirty(kind, true);
      edRender(kind);
      const moved = table.querySelector<HTMLElement>(
        `tr[data-i="${b.dataset.act === "del" ? Math.min(i, rows.length - 1) : b.dataset.act === "up" ? i - 1 : i + 1}"] button[data-act="${b.dataset.act}"]:not(:disabled)`,
      );
      if (moved) moved.focus();
    });
  }
  root.querySelectorAll<HTMLElement>("[data-ed-add]").forEach((b) =>
    b.addEventListener("click", () => {
      const kind = b.dataset.edAdd as ListKind;
      const row: DraftRow = Object.fromEntries(
        ED[kind].fields.map(([f]) => [f, ""]),
      );
      row._new = true;
      // New wards go at the end (order matters); new medicines and
      // conditions at the top (the list is sorted when saved)
      if (kind === "dir") drafts.dir.push(row);
      else drafts[kind].unshift(row);
      edSetDirty(kind, true);
      edRender(kind);
      const tr = $(kind + "Edit").querySelector(
        `tr[data-i="${kind === "dir" ? drafts.dir.length - 1 : 0}"]`,
      ) as HTMLElement;
      tr.scrollIntoView({ block: "nearest" });
      (tr.querySelector("input, textarea") as HTMLElement).focus();
    }),
  );
  root.querySelectorAll<HTMLElement>("[data-ed-folder]").forEach((b) => {
    const choose = host.chooseFolder;
    b.hidden = !choose;
    b.addEventListener("click", async () => {
      const kind = b.dataset.edFolder as ListKind;
      const r = choose && (await choose());
      if (r) edMsg(kind, r.text, r.ok ? "ok" : "err");
    });
  });
  root
    .querySelectorAll<HTMLElement>("[data-ed-save]")
    .forEach((b) =>
      b.addEventListener("click", () => edSave(b.dataset.edSave as ListKind)),
    );
  root.querySelectorAll<HTMLElement>("[data-ed-discard]").forEach((b) =>
    b.addEventListener("click", async () => {
      const kind = b.dataset.edDiscard as ListKind;
      if (dirty[kind] && !(await d.askConfirm("Discard all unsaved changes?")))
        return;
      edReset(kind);
      edMsg(kind, "Changes discarded.");
    }),
  );
  for (const kind of ["crit", "cond", "surg"] as ListKind[]) {
    $(ED[kind].search as string).addEventListener("input", () =>
      listFilter(kind),
    );
    const onlyExc = ED[kind].onlyExc;
    if (onlyExc) $(onlyExc).addEventListener("change", () => listFilter(kind));
  }

  return { dirty, edReset, edMsg };
}
