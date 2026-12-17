# Moodle Buddy • Small things worth remembering

**Start with the two files that didn't download.** Then give students a way to leave a bookmark in a Book. Both solve a specific problem after the student closes a tab. Both can earn their place in the current popup without asking anyone to maintain a second dashboard.

[Try the four interactive sketches](concepts.html) in a browser. Each red button advances a fictional example. Reset replays it. The sketches don't connect to Moodle or save anything. [Read the evidence and limitations](evidence.md) for the version comparison.

These are product hypotheses based on source and synthetic student pages. We haven't measured how often students encounter each problem. The order below weighs the cost of a mistake, the evidence available to the extension and the extra work we would ask students to do.

| Order | Student's question | Place in Moodle Buddy | Main uncertainty |
| --- | --- | --- | --- |
| 1 | Which files didn't make it? | Existing download result, then the course card | Mapping each failure back to one safe retry |
| 2 | Where did I stop? | One action in a Book and one return link on the course | How many students regularly use Books? |
| 3 | Can I open this yet? | Watch in course details, then one update | Whether a scan sees the right section |
| 4 | Was that only a draft? | Optional inline hint beside Moodle's status | Distinguishing an actionable draft from a group or old attempt |

## 1 · Finish my download

A student downloads 48 resources before a train journey. Moodle asks for a fresh login partway through. The student closes the popup to sign in. Getting back to the two missing files should be easier than repeating the entire download.

**Design.** Keep the current success screen when everything worked. On partial failure, add “46 of 48 saved · Review 2”. Put the same line under that course when the popup reopens. Group by what the student can do next. Offer “Retry 1 file” for a clear match, “Show in course” for a changed or missing link and “Dismiss” for intentionally skipped items. A user cancellation stays dismissed. A login failure gets one sign-in instruction for the batch.

**First slice.** Support individually selected standard Moodle File activities on one course, whether launched from the course or dashboard. Keep existing failure explanations for folders, embedded files, external links and archives. A folder may expand into many downloads. Retrying the whole folder could duplicate the successful children.

- Carry the original course-module ID through resolution and browser completion. Keep a short-lived local list of failures keyed by account, course, batch and module. Preserve the requested naming options. Never match by filename. Two lecturers can both upload “Slides.pdf”.
- On retry, re-read the course in the current session. Resolve a fresh link for the same module. If the label or available revision evidence changed, ask the student to review it. Even an unchanged link can serve a replacement. Call it “Download current file” where the old version cannot be confirmed.
- Keep “seen” separate from “saved”. Clearing the update badge should leave the recovery list intact. Remove a failure after the downloader accepts completion. If interrupted before the outcome is known, show “Check browser downloads” and avoid an automatic retry.
- Offer clear-all and expire unresolved rows after a proposed seven days. No background retries. No retained signed download URLs or local filesystem paths.

**Release test.** Close the popup during a batch with two identical labels in different sections. Fail one, successfully save the other, sign back in and retry. Exactly one browser download should start. Repeat with a changed account, a removed module, an expired login and a replacement at the same link. None should silently download the wrong file.

## 2 · Keep my place

A student reaches chapter 7, checks a reference in chapter 2 and closes the laptop. The interesting distinction is between *last opened* and *where I want to continue*.

**Design.** In a Book, show “Keep my place”. Replace it with “Saved here · Remove” on that chapter. Elsewhere in the same Book, show “Return to chapter 7” and a smaller “Move bookmark here”. On the course card show the pinned Book only when it belongs to that course. Leave the normal Moodle link untouched. No automatic redirect, scroll tracking or reading history.

**First slice.** Accept an explicit current chapter ID on an ordinary Book view. Save one module ID and chapter ID per Book plus a short display label. Use the site base path, including any Moodle subdirectory. A generic Book URL without a confirmed chapter gets no save action. If Moodle rejects a stale bookmark, offer the Book's start and removal. Let Moodle handle normal view and completion events when the student follows the link.

**Release test.** Pin on one tab, browse another chapter in a second tab, restart and return. Test hidden chapters, a copied course with the same name, a subdirectory install and an account switch. Never send the student to an inferred chapter number.

## 3 · Watch for a link

A lab sign-up is visible but locked. The student keeps reopening the course to see whether it is available. A date reminder would miss conditions such as group membership or completion of another activity.

**Design.** In course details, put “Watch for a link” beside a visible restricted row. Explain when it checks. If background scanning is off, say “Checks when you open this section”. Show “Last checked Tuesday” and “Stop watching”. When a link appears, replace the ordinary new-item message for this module with “Studio sign-up now has a link”. One update, no extra badge count. Link to the course row. Seats and access remain unconfirmed.

| What a normal scan shows | Response |
| --- | --- |
| Same row, restriction and no activity link | Keep watching and refresh the check time |
| Same row with an ordinary activity link and no conflicting restriction | Show one update and retire the watch |
| Missing row, partial course, expired session or conflicting markup | Preserve the previous check time. Show no alert |
| Same name on a different module | Ignore it |

**First slice.** Support one standard activity type with a visible module ID and a confirmed course row. Read markup already loaded. Never probe a locked endpoint, parse restriction prose, guess a release time or enumerate hidden items. On paged courses ask the student to revisit the relevant section if normal scans cannot cover it.

**Release test.** Replay locked → absent → locked → linked → linked. Expect one update. Repeat across accounts, a login redirect, renamed modules and duplicate course-index links. Add a real capture of the same activity before and after the change before shipping.

## 4 · Check the final step

A student sees their filename and assumes the upload completed submission. A useful intervention has to appear while the page is still open. A popup that students must remember to check is a weak fit here.

**Design.** Test an opt-in, dismissible line just above Moodle's submission area. “Moodle shows a draft. Review the final step.” The only action scrolls to and focuses Moodle's own controls. No exit dialog, automatic submission, persistent status history, deadlines, receipt or green success badge. Remove the hint after a fresh view no longer supports it.

**Evidence threshold.** Require the current individual attempt, explicit draft status and the native enabled final action together. Suppress on group work, previous attempts, grader pages, ambiguous markup and closed submissions. Never use a filename, a completion tick or absence of a button as proof. If individual and team views cannot reliably be distinguished, keep this on the drawing board.

**Release test.** Capture draft, submitted, reopened, group-awaiting-others, closed and multiple-attempt pages in two languages. Include keyboard and screen-reader testing. A single misleading prompt in the negative cases blocks release.

## Eight smaller experiments

| Student friction | Smallest useful interaction | Where it can go wrong |
| --- | --- | --- |
| “I downloaded this yesterday. Where did it go?” | Add “Show in folder” for a successful Buddy download while its browser record still exists. | Test browser support. Drop the action if the record is gone. Never scan unrelated downloads. |
| “Which course gave me this PDF?” | Pair the last batch's saved basenames with “Back to course section”. Let students search those names locally. | Show both matches for duplicates. Never guess from a path. |
| “I have six files called slides.pdf.” | Before starting a batch, preview collisions using the existing naming rules. Offer a one-batch section prefix with a live example. | Browsers may still rename files on disk. Promise only a preview of requested names. |
| “I already saw these updates. I still need one later.” | Add “Keep for later” on a single update. Keep it through “Mark as seen” and allow removal. | Keep pins independent of Moodle completion and the red count. |
| “The lecturer moved the lab link.” | On the next full scan show “Moved from Week 3 to Week 5” for a pinned, stable module ID. | Never compare partial pages or infer moves from titles. |
| “I need this one forum thread after class.” | Pin a discussion link independently of Moodle read state and subscriptions. | Store only a verified discussion destination. Exclude message text and action URLs. |
| “I only care about my lab section.” | Offer a section-only update filter with a visible “Show all” count. | Scope by section identity where available. Never silently mark excluded updates seen. |
| “Did Buddy really check this course?” | Put the last successful check beside each course and distinguish “Sign in to refresh” from “No changes found”. | A scan attempt, a timeout and an empty authenticated result are different outcomes. |

**A cheap alternative if Books are rare.** Build the filename collision preview second. It needs no long-lived student history and extends controls that already exist. Test a batch with the same filenames in two weeks, including names that become identical after sanitisation.

## How to decide after a morning of testing

Ask five students with different course layouts to use a seeded Moodle account. First let them solve a task in today's product, then try the sketch with different filenames or chapters. Alternate which version they try first across students. Record task outcomes and misunderstandings, without collecting course data.

1. Recover a partial batch after closing the popup. Count duplicate downloads and missed files.
2. Save a stopping point, look back two chapters and return tomorrow. Ask where the ordinary Book link should go.
3. Watch a sign-up, then show a scan missing the section. Ask whether a place is guaranteed and when it was last checked.
4. Compare a submitted file called “essay-draft.pdf” with a genuine draft. Ask what Moodle still requires and who makes the final submission.

Advance recovery if students can recover the right file without repeating successes. If they misread the watch as a reservation or Buddy as proof of submission, revise the wording or drop that feature. Ask how often they actually encounter Books before prioritising bookmarks. Five sessions can expose misunderstandings. They cannot establish adoption rates.

**Shared boundary.** Use explicit actions, local storage scoped to installation and authenticated user, clear controls and minimal retention. Hide saved data if identity is uncertain. Exclude private sessions from persistence. Keep labels, IDs, paths and statuses out of analytics and logs. No new permissions proposed. No AI, course-body analysis, submissions, grade processing or extra polling.
