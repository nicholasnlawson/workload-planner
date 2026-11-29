# Workload Planner – Power App setup

The Power App version of the Workload Planner is built the same way as the GNCR
Processor Power App: the same planner as `Workload Planner.html` (built from the
shared code in `src/`) runs inside a **code component** (PCF control), packaged
as a solution and placed on a canvas app.
The page looks and works the same as the HTML version, with these differences:

| HTML version | Power App version |
| --- | --- |
| Lists saved as `ward_directory.js`, `critical_meds.js`, `high_risk_conditions.js`, `surgeon_mnemonics.js`, `directorate_settings.js` in the shared folder | Lists saved in the **WorkloadConfig** SharePoint list. Until a list is first saved from the app, the built-in copy (taken from the .js files) is used |
| Reports loaded only on your own PC | Uploaded reports are saved in the **WorkloadReports** SharePoint list so **everyone who opens the app sees them**. They are **permanently deleted 12 hours after upload** (not sent to the recycle bin) |
| **Clear reports** clears your screen only | **Clear reports (for everyone)** permanently deletes the shared reports straight away |
| `ward_codes.docx` rewritten on save | Not written – use **Copy ward codes for reports** |
| Typed-in boxes (pharmacists, comments, boarders) | Unchanged – still kept on your screen only |

Only standard connectors are used (SharePoint, and optionally Power Automate with
SharePoint), and the control declares no external services, so a standard
Microsoft 365 Power Apps licence is enough.

> **Information governance.** Reports are pseudonymised before they are saved:
> patients' names, hospital numbers, birthdates, ages, sex and the lines printed
> under each patient (community pharmacy etc.) are overwritten with `~`, as is
> the EMR user in each page header. Patients are identified by ward and bed
> (cross-reference with the EMR). The saved reports still hold bed numbers,
> consultants, admission dates, medicines, pharmacist status comments and past
> medical history, and free-text comments or history may still mention
> identifying details, so treat them as patient data. Create the lists in
> the Teams channel's own SharePoint site so only team members can see them, and
> confirm with your IG lead / DPIA process that storing them there for 12 hours
> is acceptable. Reports are deleted permanently, bypassing the recycle bin
> (see step 4). Ask your Microsoft 365 admin to confirm that no Purview
> retention policy or hold covers the site, because one would keep copies of
> deleted items regardless.

## Folder layout

```
src/                           the planner, shared with the browser version
  core/                          reading reports, counting, building the tables
  ui/                            the page and its buttons
  hosts/pcf/                     Power App parts: SharePoint round trip, lists
  styles/planner.css             styles, scoped to .wp-root
data/                          the lists; the app's built-in copies are made from these
lib/                           PDF.js 3.11.174 (bundled into the control)
pcf/
  WorkloadPlannerPCF/          code component (TypeScript)
    WorkloadPlanner/
      ControlManifest.Input.xml   properties of the control
      index.ts                    passes data between the app and the planner
      css/                        copy of src/styles/planner.css (made by the build)
    featureconfig.json, webpack.config.js   let PDF.js be bundled
  WorkloadPlannerSolution/     solution that packages the control for import
scripts/
  prepare-pcf.mjs              makes the built-in lists and stylesheet copy
  check-no-network.mjs         stops the build if the control could send data anywhere
```

## 1. Build the solution (developer PC)

Needs Node.js and the .NET SDK (as for the GNCR Processor).

```bash
cd pcf/WorkloadPlannerPCF
npm ci
npm run build                       # quick check (development build)
cd ../WorkloadPlannerSolution
dotnet build -c Release             # makes bin/Release/WorkloadPlannerSolution.zip
```

(From the project root, `npm run build:pcf` does the quick check too.)

When releasing a change, increase `version` in `ControlManifest.Input.xml`
(e.g. 0.0.1 → 0.0.2) and `<Version>` in `src/Other/Solution.xml`, or Power Apps
won't pick up the new control.

Every build first runs `scripts/check-no-network.mjs` (also on its own with
`npm run check:network`). The build scripts run it before anything else, and
`webpack.config.js` runs it again whenever the control is bundled, so it also
runs for `dotnet build` and when `pcf-scripts` is run directly. It checks every
file the control is built from, following the imports from `index.ts` into
`src/core`, `src/ui` and `src/hosts/pcf`. The build stops if the control's code:

- uses anything that can send or load data over the network (`fetch`,
  `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `postMessage`, `window.open`,
  `eval`, dynamic imports, images or other elements with a web address, CSS
  `url()` / `@import`, any `http(s)://` address),
- uses the Power Apps platform's own APIs (anything on `context` other than
  `context.parameters`, such as `context.webAPI` or `context.navigation`),
- keeps data on the computer (browser storage other than the column choices,
  or saving files),
- reaches browser features in ways the check can't read (globals by a
  computed name, `globalThis`, `Function()`, code held as text),
- imports any module other than its own files and PDF.js, or reaches code
  outside those folders (such as the browser version's file saving),
- uses a PDF.js file other than the pinned, checked 3.11.174 copy,
- has a changed `webpack.config.js` or `featureconfig.json` (pinned by hash),
  a Babel configuration file, or a `"browser"` section in a `package.json`, or
- has anything in the manifest beyond the expected elements: it must declare
  `external-service-usage enabled="false"`, ask for no platform features
  (`feature-usage`), list no external domain or extra resource, and have
  exactly its five properties, `saveRequest` being the only output.

The check works by reading the text, so it also counts some harmless text
(for example a comment with "from" directly before a quote, or the word
"context"); reword such text rather than loosening the check.

The only data path out of the control is then its `saveRequest` output, which
the app writes to SharePoint. The check stops changes being built by mistake.
The runtime enforcement is the environment settings in step 7.

## 2. Create the SharePoint lists

In the Teams channel's SharePoint site (Teams → channel → **Files** → **Open in
SharePoint** → **New** → **List** → **Blank list**), create two lists. For every
**Chunk** column choose **Multiple lines of text**, **Plain text**, with
**Append changes to existing text** switched off.

**WorkloadReports**

| Column | Type | Holds |
| --- | --- | --- |
| Title (existing) | Single line of text | Report key |
| FileName | Single line of text | Original file name |
| Kind | Single line of text | `ward`, `review` or `reviewText` |
| Seq | Number (0 decimal places) | Chunk number, from 0 |
| Parts | Number (0 decimal places) | Number of chunks for the report |
| Chunk | Multiple lines of text (plain) | Up to 30,000 characters of the report |
| UploadedBy | Single line of text | Name of the person who uploaded it |

The upload time is the list's built-in **Created** column.

In **WorkloadReports** → **Settings** (cog) → **List settings** →
**Advanced settings**, set **Allow items from this list to appear in search
results** to **No**. Otherwise SharePoint search indexes the report text.

**WorkloadConfig**

| Column | Type | Holds |
| --- | --- | --- |
| Title (existing) | Single line of text | `dir`, `crit`, `cond`, `surg` or `dset` (directorate settings) |
| Seq | Number (0 decimal places) | Chunk number, from 0 |
| Parts | Number (0 decimal places) | Number of chunks |
| Chunk | Multiple lines of text (plain) | Up to 30,000 characters of the list (JSON) |
| SavedBy | Single line of text | Name of the person who saved it |

## 3. Import the code component

1. An admin must allow code components once per environment: Power Platform
   admin centre → Environments → *your environment* → **Settings** →
   **Product** → **Features** → turn on **Allow publishing of canvas apps with
   code components** (already on if the GNCR Processor works there).
2. make.powerapps.com → *same environment* → **Solutions** → **Import solution**
   → choose `WorkloadPlannerSolution.zip` → **Import**.

## 4. Create the flows that permanently delete reports

The app's own deletions (Power Fx `Remove` / `RemoveIf`) and Power Automate's
**Delete item** action send items to the site recycle bin, where SharePoint
keeps them for up to 93 days. A SharePoint REST `DELETE` request removes them
permanently, skipping both the site and the site collection recycle bins. Both
flows below use only REST `DELETE` requests, so the app never deletes reports
itself. Only standard connectors are used.

Both flows only ever read the items' ID numbers, never the report text, so no
patient data is kept in the flows' run history.

**Flow 1 – WPExpireReports** (deletes each report 12 hours after upload, even
when nobody opens the app)

1. make.powerautomate.com → *same environment* → **Create** → **Scheduled
   cloud flow**. Name `WPExpireReports`, repeat every **15 minutes**.
2. **SharePoint – Send an HTTP request to SharePoint**, renamed
   `Get report IDs`:
   - Site Address: the team's site
   - Method: `GET`
   - Uri:
     `_api/web/lists/getbytitle('WorkloadReports')/items?$select=Id&$top=5000&$filter=Created lt datetime'@{formatDateTime(addHours(utcNow(), -12), 'yyyy-MM-ddTHH:mm:ssZ')}'`
   - Headers: `Accept` = `application/json;odata=nometadata`
3. **Apply to each** (**For each** in the new designer), input
   `@{body('Get_report_IDs')?['value']}`, containing **SharePoint – Send an
   HTTP request to SharePoint**:
   - Site Address: the team's site
   - Method: `DELETE`
   - Uri: `_api/web/lists/getbytitle('WorkloadReports')/items(@{items('Apply_to_each')?['Id']})`
     (`items('For_each')` in the new designer)
   - Headers: `IF-MATCH` = `*`
4. **Save**.

**Flow 2 – WPDeleteReports** (the planner's **Clear reports (for everyone)**
button)

1. **Create** → **Instant cloud flow** → trigger **When Power Apps calls a flow
   (V2)**, no inputs. Name `WPDeleteReports`.
2. **Initialize variable**:
   - Name: `Failures`
   - Type: `Array`
   - Value: `[]`
3. **SharePoint – Send an HTTP request to SharePoint**, renamed `Get report IDs`
   (same as Flow 1, but without the `$filter` so it gets every report):
   - Site Address: the team's site
   - Method: `GET`
   - Uri: `_api/web/lists/getbytitle('WorkloadReports')/items?$select=Id&$top=5000`
   - Headers: `Accept` = `application/json;odata=nometadata`
4. **Apply to each** (**For each** in the new designer), input
   `@{body('Get_report_IDs')?['value']}`:
   - **SharePoint – Send an HTTP request to SharePoint**:
     - Site Address: the team's site
     - Method: `DELETE`
     - Uri: `_api/web/lists/getbytitle('WorkloadReports')/items(@{items('Apply_to_each')?['Id']})`
       (`items('For_each')` in the new designer)
     - Headers: `IF-MATCH` = `*`
   - **Condition** — click `...` → **Configure run after** → tick **has failed**
     only (this ignores `404` errors if an item was already deleted by
     `WPExpireReports` or another user):
     - `Status code` (from the `DELETE` action) **is not equal to** `404`
     - **If yes**: **Append to array variable** → Name: `Failures`, Value:
       `Status code` (from the `DELETE` action)
5. After the loop, add **Condition 1** — click `...` → **Configure run after** →
   tick both **is successful** and **has failed**:
   - `@{length(variables('Failures'))}` **is greater than** `0`
   - **If yes**: **Terminate** → Status: `Failed`, Message:
     `One or more reports failed to delete`
6. After `Condition 1`: **Respond to a Power App or flow**, with a **Number**
   output `DELETED` = `@{length(body('Get_report_IDs')?['value'])}`. This makes
   the app wait until the deletion has finished. If any non-404 deletion fails,
   the flow terminates as failed and the app shows an error.
7. **Save**.

If you've already tested the app with the old formulas, empty the site's
recycle bin once, including the **Second-stage recycle bin** (site recycle bin
→ link at the bottom of the page), to remove reports deleted before this change.

The lists in **WorkloadConfig** (ward directory, medicines, conditions,
mnemonics, directorate settings) contain no patient data. They are still replaced with `RemoveIf`,
so old versions go to the recycle bin and can be restored.

## 5. Build the canvas app

1. **Create** → **Blank app** → **Blank canvas app**, format **Tablet**.
   Name it e.g. *Pharmacy Workload Planner*.
2. **Settings** → **Display**: turn **off** *Scale to fit* and *Lock aspect
   ratio*. **Settings** → **General** → **Data row limit**: `2000`.
3. **Data** → **Add data** → **SharePoint** → the team's site → tick
   **WorkloadReports** and **WorkloadConfig**.
4. **Insert** → **Get more components** → **Code** → tick **WorkloadPlanner**
   → **Import**. Then from **Insert** → **Code components** add it to the
   screen and rename it `wpPlanner`.
5. Add a **Button** named `btnLoad` (set **Visible** to `false`) and a
   **Timer** named `tmrRefresh` (**Visible** `false`).
6. Left-hand bar → **Power Automate** → **Add flow** → **WPDeleteReports**
   (from step 4).
7. Set the formulas below (copy and paste them into the formula bar).

**Screen1.OnVisible**

```
Select(btnLoad)
```

**btnLoad.OnSelect** – loads the shared data, leaving out reports more than 12
hours old (WPExpireReports deletes those)

```
ClearCollect(
    colReports,
    ForAll(
        Filter(WorkloadReports, Created >= DateAdd(Now(), -12, TimeUnit.Hours)),
        {
            ReportKey: Title,
            FileName: FileName,
            Kind: Kind,
            Seq: Seq,
            Parts: Parts,
            Chunk: Chunk,
            UploadedBy: UploadedBy,
            UploadedAt: Created
        }
    )
);
ClearCollect(
    colConfig,
    ForAll(
        WorkloadConfig,
        {Kind: Title, Seq: Seq, Parts: Parts, Chunk: Chunk, SavedBy: SavedBy, SavedAt: Created}
    )
);
Set(varReportsJson, JSON(colReports));
Set(varConfigJson, JSON(colConfig))
```

**tmrRefresh** – picks up colleagues' uploads every 5 minutes

| Property | Value |
| --- | --- |
| Duration | `300000` |
| Repeat | `true` |
| AutoStart | `true` |
| OnTimerEnd | `Select(btnLoad)` |

**wpPlanner** properties

| Property | Value |
| --- | --- |
| X / Y | `0` / `0` |
| Width / Height | `Parent.Width` / `Parent.Height` |
| reportsData | `varReportsJson` |
| configData | `varConfigJson` |
| userName | `User().FullName` |
| saveStatus | `varSaveStatus` |

**wpPlanner.OnChange** – saves what the planner asks for, then reloads

```
If(
    !IsBlank(Self.saveRequest),
    With(
        {req: ParseJSON(Self.saveRequest)},
        Switch(
            Text(req.op),
            "addReports",
            IfError(
                ForAll(
                    Table(req.rows),
                    Patch(
                        WorkloadReports,
                        Defaults(WorkloadReports),
                        {
                            Title: Text(ThisRecord.Value.ReportKey),
                            FileName: Text(ThisRecord.Value.FileName),
                            Kind: Text(ThisRecord.Value.Kind),
                            Seq: Value(ThisRecord.Value.Seq),
                            Parts: Value(ThisRecord.Value.Parts),
                            Chunk: Text(ThisRecord.Value.Chunk),
                            UploadedBy: User().FullName
                        }
                    )
                );
                Set(varSaveStatus, "Reports saved for everyone at " & Text(Now(), "hh:mm:ss") & ". They are permanently deleted 12 hours after upload."),
                Set(varSaveStatus, "Error saving reports: " & FirstError.Message)
            ),
            "clearReports",
            IfError(
                WPDeleteReports.Run();
                Set(varSaveStatus, "Reports permanently deleted for everyone at " & Text(Now(), "hh:mm:ss") & "."),
                Set(varSaveStatus, "Error clearing reports: " & FirstError.Message)
            ),
            "saveConfig",
            IfError(
                RemoveIf(WorkloadConfig, Title = Text(req.kind));
                ForAll(
                    Table(req.rows),
                    Patch(
                        WorkloadConfig,
                        Defaults(WorkloadConfig),
                        {
                            Title: Text(ThisRecord.Value.Kind),
                            Seq: Value(ThisRecord.Value.Seq),
                            Parts: Value(ThisRecord.Value.Parts),
                            Chunk: Text(ThisRecord.Value.Chunk),
                            SavedBy: User().FullName
                        }
                    )
                );
                Set(varSaveStatus, "Saved for everyone at " & Text(Now(), "hh:mm:ss") & "."),
                Set(varSaveStatus, "Error saving: " & FirstError.Message)
            ),
            "refresh",
            Set(varSaveStatus, "Refreshed at " & Text(Now(), "hh:mm:ss") & ".")
        )
    );
    Select(btnLoad)
)
```

Messages that start with "Error" are shown in red in the planner.

8. **Save** and **Publish**. **Share** the app with the team's Microsoft 365
   group (the same people who can see the channel's SharePoint site). When
   prompted, share the WPDeleteReports flow's SharePoint connection as well, or
   have each user sign in to it.

## 6. Add the app to the Teams channel

In the channel, click **+** (Add a tab) → **Power Apps** → choose *Pharmacy
Workload Planner* → **Save**. The Excel workload tracker already in the channel
is unaffected – paste the copied table into it as before.

## 7. Block external connections in the environment (admin)

The build check (step 1) stops the control being *built* with network access.
These environment settings make the platform itself block anything else. They
need a Power Platform admin and apply to every app in the environment, so
agree them with the admin first.

1. **Content security policy** – stops the browser connecting anywhere other
   than Microsoft's own Power Platform services. Power Platform admin centre →
   Environments → *your environment* → **Settings** → **Product** →
   **Privacy + Security** → **Content security policy** → **Canvas**. Leave
   **connect-src** (and the other directives) at their defaults, i.e. don't
   add any sources. Turn on **Enable reporting**, check the app still works,
   then turn on **Enforce content security policy**. The code component runs
   inside the app's page, so its requests are blocked as well.
   (CSP needs a Dataverse environment, which code components need anyway.)
2. **Data policy (DLP)** – stops the app or flows being given other connectors.
   Admin centre → **Policies** → **Data policies** → **New policy**, scoped to
   this environment: put **SharePoint** in **Business**, everything else
   (including **HTTP**, **HTTP with Microsoft Entra ID** and custom connectors)
   in **Blocked**, and set the default group for new connectors to
   **Blocked**. Microsoft's own non-blockable connectors, such as Dataverse and
   Approvals, stay available.

## Updating the lists or the code

- Lists: edit them on the app's Ward directory / Critical medicines / High-risk
  conditions / Surgeon mnemonics / Directorate settings pages and click **Save**
  (directorate settings are saved like the other lists, with Title `dset`; the
  formulas above need no change) – the change applies to
  everyone straight away (others see it on their next refresh).
- Code: change the shared code in `src/` (see README.md; it changes the browser
  version too), bump the versions (step 1), rebuild, re-import the
  solution, then in the canvas app accept the code component update and
  re-publish.
